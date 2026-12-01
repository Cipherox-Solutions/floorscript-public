/**
 * Spacing tips: whether the free space an item needs (to pull a chair, walk round) is there, as `info`; and
 * the door rule (`DOOR_ZONE`, `rules.ts`): nothing stands in a door's swing, a `warn`. `clear LENGTH` on an
 * item overrides its numbers.
 */
import type { Diagnostic, Side } from './model.ts';
import type { PlacedItem, PlacedOpening, PlacedSpace, Rect } from './layout.ts';
import { formatDimension, type DocUnits } from './units.ts';
import { standingRects } from './cuts.ts';
import { baseHeight, takesRoom } from './clash.ts';
import { DOOR_ZONE } from './rules.ts';

/** A strip of floor that should be free and is not, floor coordinates. */
export interface TightZone extends Rect { readonly line: number }

const SIDES: readonly Side[] = ['n', 'e', 's', 'w'];
const SIDE_WORD: Readonly<Record<Side, string>> = { n: 'north', e: 'east', s: 'south', w: 'west' };

/** Items that belong at one another: a chair at its table is not in the way. */
const COMPANIONS: Readonly<Record<string, readonly string[]>> = {
  table: ['chair', 'stool', 'bench'], desk: ['chair', 'officechair', 'stool'], dressingtable: ['stool', 'chair'], island: ['stool', 'chair'], barcounter: ['stool', 'chair'], wetbar: ['stool'],
  sofa: ['coffeetable', 'sidetable', 'ottoman', 'floorlamp', 'beanbag'], coffeetable: ['sofa', 'armchair', 'recliner', 'ottoman'], bed: ['nightstand', 'bench', 'floorlamp'], piano: ['stool', 'bench', 'chair'], crib: [],
};
/** Kitchen and laundry runs: two of them meeting in a corner do not block each other. */
const RUN = new Set(['counter', 'sink', 'stove', 'dishwasher', 'fridge', 'oven', 'pantry', 'washer', 'dryer', 'laundrysink', 'freezer', 'winecooler', 'barcounter', 'wetbar']);
/** Lie flat or hang high: nothing walks into them. */
const flat = (placed: PlacedItem): boolean => !takesRoom(placed) || baseHeight(placed) > DOOR_ZONE.above;

/** How deep the floor inside a door must stay free: its leaf's swing, and room to stand unless it is a reach-in closet. */
export function doorZoneDepth(opening: PlacedOpening, room: PlacedSpace): number {
  const swing = opening.opening.swing === 'in' ? opening.width * DOOR_ZONE.swing[opening.opening.style] : 0;
  const behind = opening.band.horizontal ? room.clear.height : room.clear.width;
  return behind < DOOR_ZONE.reachIn ? swing : Math.max(DOOR_ZONE.clear, swing);
}

/** The floor a door keeps free inside its room, floor coordinates; null when nothing needs to be. */
export function doorZone(opening: PlacedOpening, room: PlacedSpace): Rect | null {
  const band = opening.band, inner = band.innerFace, depth = doorZoneDepth(opening, room);
  if (depth <= 0) return null;
  return band.horizontal
    ? { x: opening.start, y: band.inward > 0 ? inner : inner - depth, width: opening.end - opening.start, height: depth }
    : { x: band.inward > 0 ? inner : inner - depth, y: opening.start, width: depth, height: opening.end - opening.start };
}

/** Whether a placed thing stands in a door's zone; a shower tray or a car behind its door is meant to be there. */
export const blocksDoor = (item: PlacedItem, zone: Rect): boolean =>
  !flat(item) && !(DOOR_ZONE.exempt as readonly string[]).includes(item.item.entry.keyword) && item.item.clearOverride !== 0 && standingRects(item).some(rect => overlap(zone, rect));

const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.width - 0.05 && b.x < a.x + a.width - 0.05 && a.y < b.y + b.height - 0.05 && b.y < a.y + a.height - 0.05;

/** The strip `depth` deep beyond one side of a rect. */
function strip(rect: Rect, side: Side, depth: number): Rect {
  if (side === 'n') return { x: rect.x, y: rect.y - depth, width: rect.width, height: depth };
  if (side === 's') return { x: rect.x, y: rect.y + rect.height, width: rect.width, height: depth };
  if (side === 'w') return { x: rect.x - depth, y: rect.y, width: depth, height: rect.height };
  return { x: rect.x + rect.width, y: rect.y, width: depth, height: rect.height };
}

/** How far it is from the item's side to `other`, measured straight out. */
function gapTo(rect: Rect, side: Side, other: Rect): number {
  if (side === 'n') return rect.y - (other.y + other.height);
  if (side === 's') return other.y - (rect.y + rect.height);
  if (side === 'w') return rect.x - (other.x + other.width);
  return other.x - (rect.x + rect.width);
}

/** Its own side (back, front…) as a side of the room, after its rotation (0 = back to the north, clockwise). */
const turned = (local: Side, rotation: number): Side => SIDES[(SIDES.indexOf(local) + rotation / 90) % 4] as Side;

interface Room { readonly placed: PlacedSpace; readonly openSides: ReadonlySet<Side> }

/** Free distance beyond a side, and what ends it. */
function freeBeyond(item: PlacedItem, side: Side, need: number, room: Room, others: readonly PlacedItem[]): { free: number; by: string } {
  const clear = room.placed.clear, rect = item.rect;
  let free = need, by = '';
  // The wall ends the room, unless that side is open into the next one.
  if (!room.openSides.has(side)) {
    const wall = side === 'n' ? rect.y - clear.y : side === 's' ? clear.y + clear.height - (rect.y + rect.height) : side === 'w' ? rect.x - clear.x : clear.x + clear.width - (rect.x + rect.width);
    if (wall < free) { free = wall; by = 'wall'; }
  }
  const zone = strip(rect, side, need), keyword = item.item.entry.keyword;
  for (const other of others) {
    const name = other.item.entry.keyword;
    if (other === item || flat(other) || overlap(rect, other.rect) || !overlap(zone, other.rect)) continue;
    if (COMPANIONS[keyword]?.includes(name)) continue;
    if (RUN.has(keyword) && RUN.has(name) && Math.abs(item.rotation - other.rotation) % 180 === 90) continue;
    const distance = gapTo(rect, side, other.rect);
    if (distance < free) { free = distance; by = other.item.label; }
  }
  return { free: Math.max(0, free), by };
}

export function checkClearances(spaces: readonly PlacedSpace[], items: readonly PlacedItem[], openings: readonly PlacedOpening[], units: DocUnits, diagnostics: Diagnostic[]): TightZone[] {
  const dim = (feet: number): string => formatDimension(Math.round(feet * 12) / 12, units);
  const tight: TightZone[] = [];
  const tip = (line: number, message: string): void => { diagnostics.push({ severity: 'info', line, message }); };
  spaces.forEach((placed, spaceIndex) => {
    const openSides = new Set(openings.filter(o => o.spaceIndex === spaceIndex && o.opening.type === 'open' && o.width >= o.clearLength * 0.6).map(o => o.band.side));
    const room: Room = { placed, openSides };
    const mine = items.filter(item => item.spaceIndex === spaceIndex);
    for (const item of mine) {
      const rule = item.item.clearance;
      if (!rule || flat(item)) continue;
      // The side whose back is on a wall is meant to be there.
      const against = item.item.placement.mode === 'against' ? item.item.placement.side : null;
      const check = (side: Side, need: number): { side: Side; free: number; by: string } | null => {
        if (side === against) return null;
        const { free, by } = freeBeyond(item, side, need, room, mine);
        return free < need - 0.05 ? { side, free, by } : null;
      };
      const short: { side: Side; free: number; by: string; need: number }[] = [];
      const want = (local: Side, need: number): void => { const found = check(turned(local, item.rotation), need); if (found) short.push({ ...found, need }); };
      if (rule.around) for (const local of SIDES) want(local, rule.around);
      if (rule.front) want('s', rule.front);
      if (rule.sides) { want('w', rule.sides); want('e', rule.sides); }
      if (rule.beside) {
        // One long side is enough to get in and out.
        const both = (['w', 'e'] as const).map(local => check(turned(local, item.rotation), rule.beside ?? 0));
        if (both[0] && both[1]) short.push({ ...(both[0].free >= both[1].free ? both[0] : both[1]), need: rule.beside });
      }
      if (!short.length) continue;
      for (const each of short) tight.push({ ...strip(item.rect, each.side, each.need), line: item.item.line });
      const where = short.map(each => `${dim(each.free)} on the ${SIDE_WORD[each.side]} side (${each.by})`).join(', ');
      tip(item.item.line, `Tight around "${item.item.label}": ${where}; allow ${dim(Math.max(...short.map(each => each.need)))} ${rule.why}.`);
    }
    // Nothing stands in a door's swing or just inside it.
    for (const opening of openings) {
      if (opening.spaceIndex !== spaceIndex || opening.opening.type !== 'door') continue;
      const zone = doorZone(opening, placed), depth = doorZoneDepth(opening, placed);
      if (!zone) continue;
      for (const item of mine) {
        if (!blocksDoor(item, zone)) continue;
        tight.push({ ...zone, line: item.item.line });
        diagnostics.push({ severity: 'warn', code: 'door-zone', line: item.item.line, message: `"${item.item.label}" stands in the way of the door on the ${SIDE_WORD[opening.band.side]} wall of "${placed.space.label}": keep ${dim(depth)} free inside it${depth > DOOR_ZONE.clear ? ' (the door swings that far)' : ''}.` });
      }
    }
  });
  return tight;
}
