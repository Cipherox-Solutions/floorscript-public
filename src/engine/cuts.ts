/**
 * Doors and windows on a cabinet's back wall interrupt it: a full-width wardrobe leaves a gap for the door,
 * upper cabinets leave one for the window. Positions are along the item, left to right as you face it.
 */
import { CABINETS } from './catalog.ts';
import type { FloorLayout, PlacedItem, PlacedOpening, PlacedSpace, Rect } from './layout.ts';
import type { Rotation, Side } from './model.ts';

/** A stretch taken out of a cabinet, between two heights above the floor. */
export interface Cut { readonly from: number; readonly to: number; readonly bottom: number; readonly top: number }

const DOOR_HEAD = 7, WINDOW_SILL = 3, WINDOW_HEIGHT = 4, CLEARANCE = 0.15, TO_THE_CEILING = 100;
const BACK: Readonly<Record<Rotation, Side>> = { 0: 'n', 90: 'e', 180: 's', 270: 'w' };

/** How high a cabinet reaches: its own height, or the cupboards on top of it. */
export const cabinetTop = (placed: Pick<PlacedItem, 'item'>): number => {
  const { item } = placed, base = item.entry.elevation ?? 0;
  return item.loft ? base + Math.min(item.entry.height, DOOR_HEAD) + item.loft : base + item.entry.height;
};

/** The wall a placed item has its back to, or null when it stands out in the room. */
export function wallBehind(placed: PlacedItem, room: PlacedSpace): Side | null {
  const side = BACK[placed.rotation], { rect } = placed, clear = room.clear;
  const gap = side === 'n' ? rect.y - clear.y : side === 's' ? clear.y + clear.height - rect.y - rect.height : side === 'w' ? rect.x - clear.x : clear.x + clear.width - rect.x - rect.width;
  return Math.abs(gap) > 0.1 ? null : side;
}

/** The cuts doors and windows make in a placed cabinet; none unless it stands against that wall. */
export function cutsFor(placed: PlacedItem, room: PlacedSpace, openings: readonly PlacedOpening[], lineOf: (side: Side) => number): Cut[] {
  if (!CABINETS.has(placed.item.entry.keyword)) return [];
  const side = wallBehind(placed, room), { rect } = placed;
  if (!side) return [];
  const line = lineOf(side), across = side === 'n' || side === 's', base = placed.item.entry.elevation ?? 0, top = cabinetTop(placed);
  // Along the wall as written (west to east, north to south) runs right to left for the south and west walls.
  const mirrored = side === 's' || side === 'w', origin = across ? rect.x : rect.y, length = across ? rect.width : rect.height;
  return openings.flatMap(opening => {
    // A door of the room next door cuts the same wall.
    if (opening.band.horizontal !== across || Math.abs(opening.band.line - line) > 0.05) return [];
    const { type, sill, height } = opening.opening;
    const bottom = type === 'window' ? sill ?? WINDOW_SILL : 0;
    const head = type === 'window' ? bottom + (height ?? WINDOW_HEIGHT) : type === 'door' ? height ?? DOOR_HEAD : TO_THE_CEILING;
    if (head <= base + 0.05 || bottom >= top - 0.05) return [];
    const start = opening.start - origin - CLEARANCE, end = opening.end - origin + CLEARANCE;
    const from = Math.max(0, mirrored ? length - end : start), to = Math.min(placed.width, mirrored ? length - start : end);
    return to - from > 0.05 ? [{ from, to, bottom, top: head }] : [];
  }).sort((a, b) => a.from - b.from);
}

/** The stretches of a cabinet that stand on its own base: everything a door does not take. */
export function standingStretches(placed: Pick<PlacedItem, 'item' | 'width' | 'cuts'>): { from: number; to: number }[] {
  const base = placed.item.entry.elevation ?? 0, stretches: { from: number; to: number }[] = [];
  let from = 0;
  for (const cut of placed.cuts) {
    if (cut.bottom > base + 0.05) continue;
    if (cut.from - from > 0.05) stretches.push({ from, to: cut.from });
    from = Math.max(from, cut.to);
  }
  if (placed.width - from > 0.05) stretches.push({ from, to: placed.width });
  return stretches;
}

/** The floor those stretches cover, in floor coordinates. */
export function standingRects(placed: PlacedItem): Rect[] {
  if (!placed.cuts.length) return [placed.rect];
  const { rect, rotation } = placed;
  return standingStretches(placed).map(({ from, to }) => {
    const length = to - from;
    if (rotation === 0) return { x: rect.x + from, y: rect.y, width: length, height: rect.height };
    if (rotation === 180) return { x: rect.x + rect.width - to, y: rect.y, width: length, height: rect.height };
    if (rotation === 90) return { x: rect.x, y: rect.y + from, width: rect.width, height: length };
    return { x: rect.x, y: rect.y + rect.height - to, width: rect.width, height: length };
  });
}

/** Whether any cabinet on a floor is interrupted. */
export const hasCuts = (layout: FloorLayout): boolean => layout.items.some(placed => placed.cuts.length > 0);
