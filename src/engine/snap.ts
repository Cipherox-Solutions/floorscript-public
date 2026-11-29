/**
 * Snapping while a room is resized or drawn: to a size another room already has, or in line with another wall.
 * All in feet, floor coordinates; axis 'x' is across (widths), 'y' down (depths).
 */
import { standsAlone } from './layout.ts';
import type { FloorLayout } from './layout.ts';
import { formatDimension, nearlyEqual, type DocUnits } from './units.ts';

export type Axis = 'x' | 'y';

/** Where a dragged wall may settle, and why. */
export interface Snap { readonly position: number; readonly label: string }

/** A room's size along one axis, to match. */
export interface SizeMatch { readonly size: number; readonly label: string }

/** The sizes rooms already have, those measured the same way first; `except` are statement lines to leave out. */
export function roomSizes(floors: readonly FloorLayout[], axis: Axis, units: DocUnits, except: ReadonlySet<number> = new Set()): SizeMatch[] {
  const rooms = floors.flatMap(layout => layout.spaces.filter(standsAlone)).filter(placed => placed.space.kind !== 'void' && !except.has(placed.space.line) && placed.width > 0 && placed.height > 0);
  const of = (along: Axis): SizeMatch[] => rooms.map(placed => {
    const size = along === 'x' ? placed.width : placed.height;
    return { size, label: `${placed.space.label} ${along === 'x' ? 'width' : 'depth'} ${formatDimension(size, units)}` };
  });
  return [...of(axis), ...of(axis === 'x' ? 'y' : 'x')];
}

/** Positions of the walls on a floor along an axis, leaving out the one being moved. */
export function wallPositions(layout: FloorLayout, axis: Axis, moving: number | null = null): Snap[] {
  const extent = axis === 'x' ? layout.floor.width : layout.floor.depth;
  const lines: Snap[] = [{ position: 0, label: 'the outside wall' }, { position: extent, label: 'the outside wall' }];
  for (const placed of layout.spaces) {
    if (placed.space.outside || !standsAlone(placed)) continue;
    const [from, to] = axis === 'x' ? [placed.x, placed.x + placed.width] : [placed.y, placed.y + placed.height];
    lines.push({ position: from, label: `in line with ${placed.space.label}` }, { position: to, label: `in line with ${placed.space.label}` });
  }
  return lines.filter(line => moving === null || !nearlyEqual(line.position, moving));
}

/** The candidate closest to where the drag is, within `tolerance`; the first listed wins a tie. */
export function nearestSnap(position: number, candidates: readonly Snap[], tolerance: number): Snap | null {
  let best: Snap | null = null;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate.position - position);
    if (distance <= tolerance && (!best || distance < Math.abs(best.position - position) - 1e-6)) best = candidate;
  }
  return best;
}

/** Positions that make the stretch from `anchor` the same size as another room, going either way from it. */
export const sizedFrom = (anchor: number, direction: 1 | -1, sizes: readonly SizeMatch[]): Snap[] =>
  sizes.map(match => ({ position: anchor + direction * match.size, label: `same as ${match.label}` }));

/**
 * Where a dragged wall settles: making a room beside it the size of another room, or meeting another wall line.
 * Matching a size wins over a line at the same distance.
 */
export function snapWall(layout: FloorLayout, floors: readonly FloorLayout[], axis: Axis, line: number, target: number, units: DocUnits, tolerance: number): Snap | null {
  const extent = (placed: FloorLayout['spaces'][number]): [number, number] => (axis === 'x' ? [placed.x, placed.x + placed.width] : [placed.y, placed.y + placed.height]);
  const beside = layout.spaces.filter(placed => !placed.space.outside && standsAlone(placed) && extent(placed).some(edge => nearlyEqual(edge, line)));
  const sizes = roomSizes(floors, axis, units, new Set(beside.map(placed => placed.space.line)));
  const candidates = beside.flatMap(placed => {
    const [from, to] = extent(placed);
    // The room before the wall grows from its near edge; the one after it, back from its far edge.
    return nearlyEqual(to, line) ? sizedFrom(from, 1, sizes) : sizedFrom(to, -1, sizes);
  });
  return nearestSnap(target, [...candidates, ...wallPositions(layout, axis, line)], tolerance);
}
