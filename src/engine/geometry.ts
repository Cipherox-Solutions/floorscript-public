import type { Point, Side } from './model.ts';

/**
 * Polygons here run clockwise on screen (x right, y down), as the plot outline does:
 * an edge's outward normal is (dy, -dx) and its inward normal (-dy, dx).
 */
export function inwardNormal(from: Point, to: Point): Point {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  return [-(to[1] - from[1]) / length, (to[0] - from[0]) / length];
}

/** The side of the plot an edge faces, by its outward normal. */
export function facing(from: Point, to: Point): Side {
  const [ix, iy] = inwardNormal(from, to), ox = -ix, oy = -iy;
  if (Math.abs(ox) > Math.abs(oy)) return ox > 0 ? 'e' : 'w';
  return oy < 0 ? 'n' : 's';
}

/** Moves every edge inward by its own distance and joins the moved edges where they meet. */
export function insetPolygon(polygon: readonly Point[], distance: (edgeIndex: number) => number): Point[] {
  const count = polygon.length;
  const lines = polygon.map((from, i) => {
    const to = polygon[(i + 1) % count] ?? from;
    const [nx, ny] = inwardNormal(from, to), d = distance(i);
    return { point: [from[0] + nx * d, from[1] + ny * d] as Point, direction: [to[0] - from[0], to[1] - from[1]] as Point };
  });
  return lines.map((current, i) => {
    const previous = lines[(i - 1 + count) % count] ?? current;
    const [px, py] = previous.point, [dx1, dy1] = previous.direction, [qx, qy] = current.point, [dx2, dy2] = current.direction;
    const cross = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(cross) < 1e-9) return current.point;
    const t = ((qx - px) * dy2 - (qy - py) * dx2) / cross;
    return [px + dx1 * t, py + dy1 * t] as Point;
  });
}

/** Where a horizontal line at y crosses the polygon, as inside intervals [x0, x1]. */
export function insideAt(polygon: readonly Point[], y: number): [number, number][] {
  const xs: number[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const [ax, ay] = polygon[i] ?? [0, 0], [bx, by] = polygon[(i + 1) % polygon.length] ?? [0, 0];
    if ((ay > y) !== (by > y)) xs.push(ax + (y - ay) * (bx - ax) / (by - ay));
  }
  xs.sort((a, b) => a - b);
  const intervals: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) intervals.push([xs[i] ?? 0, xs[i + 1] ?? 0]);
  return intervals;
}

function intersect(a: readonly [number, number][], b: readonly [number, number][]): [number, number][] {
  const result: [number, number][] = [];
  for (const [a0, a1] of a) for (const [b0, b1] of b) {
    const lo = Math.max(a0, b0), hi = Math.min(a1, b1);
    if (hi > lo + 1e-6) result.push([lo, hi]);
  }
  return result;
}

/**
 * The part of the bounding box outside the polygon, as rectangles: horizontal strips at every vertex height
 * and every `step` between, each keeping only what is inside the polygon along its whole height.
 */
export function outsideRects(polygon: readonly Point[], bounds: { x: number; y: number; width: number; height: number }, step = 0.5): { x: number; y: number; width: number; height: number }[] {
  const breaks = new Set<number>([bounds.y, bounds.y + bounds.height, ...polygon.map(p => p[1])]);
  for (let y = bounds.y; y < bounds.y + bounds.height; y += step) breaks.add(+y.toFixed(4));
  const ys = [...breaks].filter(y => y >= bounds.y - 1e-6 && y <= bounds.y + bounds.height + 1e-6).sort((a, b) => a - b);
  const strips: { y0: number; y1: number; outside: [number, number][] }[] = [];
  for (let i = 0; i + 1 < ys.length; i++) {
    const y0 = ys[i] ?? 0, y1 = ys[i + 1] ?? 0;
    if (y1 - y0 < 1e-4) continue;
    const inside = intersect(intersect(insideAt(polygon, y0 + 1e-4), insideAt(polygon, (y0 + y1) / 2)), insideAt(polygon, y1 - 1e-4));
    const outside: [number, number][] = [];
    let cursor = bounds.x;
    for (const [a, b] of inside) { if (a > cursor + 1e-4) outside.push([cursor, a]); cursor = Math.max(cursor, b); }
    if (cursor < bounds.x + bounds.width - 1e-4) outside.push([cursor, bounds.x + bounds.width]);
    strips.push({ y0, y1, outside });
  }
  // Join strips that are outside over the same x-range, so a staircase stays a handful of rectangles.
  const rects: { x: number; y: number; width: number; height: number }[] = [];
  const open = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const strip of strips) {
    const seen = new Set<string>();
    for (const [a, b] of strip.outside) {
      const key = `${a.toFixed(3)}|${b.toFixed(3)}`;
      seen.add(key);
      const running = open.get(key);
      if (running && Math.abs(running.y + running.height - strip.y0) < 1e-4) running.height = strip.y1 - running.y;
      else { const rect = { x: a, y: strip.y0, width: b - a, height: strip.y1 - strip.y0 }; open.set(key, rect); rects.push(rect); }
    }
    for (const key of [...open.keys()]) if (!seen.has(key)) open.delete(key);
  }
  return rects;
}

export function pointInPolygon(x: number, y: number, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i] ?? [0, 0], [xj, yj] = polygon[j] ?? [0, 0];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
