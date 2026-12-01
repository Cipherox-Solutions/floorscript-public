/**
 * Whether two placed things stand in the same place: footprints that cross at heights that cross. The
 * exemptions come from `OVERLAP` (`rules.ts`); the overlap check and the layout's nudge both ask here.
 */
import { ITEM_HOSTS, SET_IN_ITEMS } from './catalog.ts';
import { cabinetTop, standingRects } from './cuts.ts';
import type { PlacedItem, Rect } from './layout.ts';
import type { Diagnostic, Side } from './model.ts';
import { holds } from './parse.ts';
import { OVERLAP } from './rules.ts';
import { formatDimension, type DocUnits } from './units.ts';

/** Less than this either way is touching, not overlapping. */
const TOUCH = 0.05;

const has = (list: readonly string[], keyword: string): boolean => list.includes(keyword);

/** Height of its underside: what holds it up, its look's, or its kind's (as the 3D view draws it). */
export const baseHeight = (placed: PlacedItem): number =>
  placed.stands ?? (placed.item.style ? placed.item.entry.styles?.[placed.item.style]?.elevation : undefined) ?? placed.item.entry.elevation ?? 0;
const topHeight = (placed: PlacedItem): number => (placed.item.loft ? cabinetTop(placed) : baseHeight(placed) + placed.item.entry.height);

/** Stands on the floor of a room and takes room there: not a wall device, a ceiling light, a facade light or a rug. */
export const takesRoom = (placed: PlacedItem): boolean =>
  placed.item.entry.mount === 'floor' && !placed.item.outside && placed.item.entry.height > OVERLAP.flatHeight;

/** Where two rects cross, or null when they only touch or are apart. */
export function crossing(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x, height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > TOUCH && height > TOUCH ? { x, y, width, height } : null;
}

const area = (rect: Rect): number => rect.width * rect.height;
/** A rect's length along a run's wall: a hood deeper than the upper cabinets is still set into them. */
const alongRun = (run: PlacedItem, rect: Rect): number => (run.rotation % 180 === 0 ? rect.width : rect.height);

/** Pairs that share floor by design. */
function meantTogether(a: PlacedItem, b: PlacedItem, where: Rect): boolean {
  const ka = a.item.entry.keyword, kb = b.item.entry.keyword;
  // Set into a counter or cabinet, written under it or simply standing in its run.
  const setInto = (inner: PlacedItem, host: PlacedItem): boolean =>
    (inner.item.setIn && holds(host.item.statement, inner.item.statement))
    || (has(SET_IN_ITEMS, inner.item.entry.keyword) && ITEM_HOSTS.has(host.item.entry.keyword) && inner.rotation === host.rotation && alongRun(host, where) >= alongRun(host, inner.rect) * 0.9);
  if (setInto(a, b) || setInto(b, a)) return true;
  if ((has(OVERLAP.seats, ka) && has(OVERLAP.tops, kb)) || (has(OVERLAP.seats, kb) && has(OVERLAP.tops, ka))) return true;
  const hollow = (sofa: PlacedItem): boolean => sofa.item.entry.keyword === 'sofa' && [sofa.item.style, sofa.item.variant].some(look => !!look && has(OVERLAP.hollowSofas, look));
  if ((hollow(a) && has(OVERLAP.insideSofas, kb)) || (hollow(b) && has(OVERLAP.insideSofas, ka))) return true;
  // Two runs on walls that meet: only the corner square is shared.
  if (has(OVERLAP.runs, ka) && has(OVERLAP.runs, kb) && Math.abs(a.rotation - b.rotation) % 180 === 90) {
    const deepest = Math.max(a.depth, b.depth) + TOUCH;
    return where.width <= deepest && where.height <= deepest;
  }
  return false;
}

/** Where two placed things stand in each other's way, or null. */
export function clashOf(a: PlacedItem, b: PlacedItem): Rect | null {
  if (a === b || !takesRoom(a) || !takesRoom(b) || a.item.overlapOk || b.item.overlapOk) return null;
  if (!crossing(a.rect, b.rect)) return null;
  // One above the other: upper cabinets over a counter, a painting over a sofa.
  if (Math.min(topHeight(a), topHeight(b)) - Math.max(baseHeight(a), baseHeight(b)) <= TOUCH) return null;
  let worst: Rect | null = null;
  for (const one of standingRects(a)) for (const two of standingRects(b)) {
    const where = crossing(one, two);
    if (where && (!worst || area(where) > area(worst))) worst = where;
  }
  return worst && !meantTogether(a, b, worst) ? worst : null;
}

/** Warns, on the later of the two lines, for every pair of things on one floor that overlap. */
export function checkOverlaps(items: readonly PlacedItem[], units: DocUnits, diagnostics: Diagnostic[]): void {
  const dim = (feet: number): string => formatDimension(Math.round(feet * 12) / 12, units);
  const standing = items.filter(takesRoom);
  standing.forEach((a, i) => {
    for (const b of standing.slice(i + 1)) {
      const where = clashOf(a, b);
      if (!where) continue;
      const [first, later] = a.item.line <= b.item.line ? [a, b] : [b, a];
      const size = `${dim(where.width)} × ${dim(where.height)}`;
      const message = first.item.statement === later.item.statement
        ? `The ${later.item.count} copies of "${later.item.label}" overlap one another: fewer, a smaller gap, or a longer wall.`
        : `"${later.item.label}" overlaps "${first.item.label}" (${size}): move one, or write  ${OVERLAP.force}  under it if that is meant.`;
      diagnostics.push({ severity: 'warn', code: 'item-overlap', line: later.item.line, message });
    }
  });
}

/**
 * The nearest spot along `side`'s wall where `placed` stands clear of `obstacles` and the door zones, or null
 * when none does. Candidates are its own spot, the wall's ends and each obstacle's edges; ties go to the start.
 */
export function slideClear(placed: PlacedItem, side: Side, clear: Rect, obstacles: readonly PlacedItem[], zones: readonly Rect[], blocks: (item: PlacedItem, zone: Rect) => boolean): PlacedItem | null {
  const across = side === 'n' || side === 's';
  const start = (rect: Rect): number => (across ? rect.x : rect.y), length = across ? placed.rect.width : placed.rect.height;
  const low = across ? clear.x : clear.y, high = low + (across ? clear.width : clear.height) - length;
  const at = (value: number): PlacedItem => ({ ...placed, rect: across ? { ...placed.rect, x: value } : { ...placed.rect, y: value } });
  const free = (candidate: PlacedItem): boolean => !obstacles.some(other => clashOf(candidate, other)) && !zones.some(zone => blocks(candidate, zone));
  const edges = [...obstacles.map(other => other.rect), ...zones].flatMap(rect => [start(rect) - length, start(rect) + (across ? rect.width : rect.height)]);
  const here = start(placed.rect);
  const candidates = [here, low, high, ...edges].filter(value => value >= low - 1e-6 && value <= high + 1e-6)
    .sort((a, b) => Math.abs(a - here) - Math.abs(b - here) || a - b);
  for (const value of candidates) {
    const candidate = at(value);
    if (free(candidate)) return candidate;
  }
  return null;
}
