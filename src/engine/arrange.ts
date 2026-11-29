/**
 * Arranging several things at once, like a design tool or a flexbox: align edges or centres, spread them with
 * equal gaps, space them evenly in their container, pack them in a row or column, or centre the group.
 */
import type { Point } from './model.ts';
import type { Rect } from './layout.ts';

export const ARRANGE_OPS = ['left', 'centerX', 'right', 'top', 'centerY', 'bottom', 'distributeX', 'distributeY', 'evenX', 'evenY', 'centerInX', 'centerInY', 'rowX', 'columnY'] as const;
export type ArrangeOp = (typeof ARRANGE_OPS)[number];

/** Where each rect's top-left corner goes, in the order given. `container` is the floor or the room. */
export function arrange(rects: readonly Rect[], op: ArrangeOp, container: Rect): Point[] {
  const across = op === 'left' || op === 'centerX' || op === 'right' || op.endsWith('X');
  const start = (rect: Rect): number => (across ? rect.x : rect.y);
  const size = (rect: Rect): number => (across ? rect.width : rect.height);
  const low = Math.min(...rects.map(start)), high = Math.max(...rects.map(rect => start(rect) + size(rect)));
  const total = rects.reduce((sum, rect) => sum + size(rect), 0);
  const areaStart = across ? container.x : container.y, areaSize = across ? container.width : container.height;
  const along = rects.map(start);
  /** Places them one after another in their current order, from `from`, `gap` apart. */
  const sequence = (from: number, gap: number): void => {
    let cursor = from;
    for (const index of rects.map((_, i) => i).sort((a, b) => start(rects[a] as Rect) - start(rects[b] as Rect))) {
      along[index] = cursor;
      cursor += size(rects[index] as Rect) + gap;
    }
  };
  if (op === 'left' || op === 'top') rects.forEach((_, i) => { along[i] = low; });
  else if (op === 'right' || op === 'bottom') rects.forEach((rect, i) => { along[i] = high - size(rect); });
  else if (op === 'centerX' || op === 'centerY') rects.forEach((rect, i) => { along[i] = (low + high - size(rect)) / 2; });
  // Equal gaps between neighbours, the two outermost staying where they are.
  else if (op === 'distributeX' || op === 'distributeY') { if (rects.length > 2) sequence(low, (high - low - total) / (rects.length - 1)); }
  // The same gap before, between and after, across the whole container (flexbox space-evenly).
  else if (op === 'evenX' || op === 'evenY') { const gap = (areaSize - total) / (rects.length + 1); sequence(areaStart + gap, gap); }
  // The group as it is, moved to the middle of the container (flexbox center).
  else if (op === 'centerInX' || op === 'centerInY') { const shift = areaStart + (areaSize - (high - low)) / 2 - low; rects.forEach((rect, i) => { along[i] = start(rect) + shift; }); }
  else sequence(low, 0);
  return rects.map((rect, i): Point => (across ? [along[i] ?? rect.x, rect.y] : [rect.x, along[i] ?? rect.y]));
}
