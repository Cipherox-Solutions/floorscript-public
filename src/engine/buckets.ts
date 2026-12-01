import type { Point } from './model.ts';

/**
 * A uniform grid over the plan that files each thing under every cell its box touches, so a point query reads
 * one cell instead of the whole list. The structure checks ask thousands of points against hundreds of columns,
 * beams and walls on a large building.
 */
export class Buckets<T> {
  private readonly cells = new Map<string, T[]>();
  private readonly cell: number;
  constructor(cell: number) {
    if (!(cell > 0)) throw new Error(`Buckets need a positive cell size, got ${cell}.`);
    this.cell = cell;
  }

  add(item: T, minX: number, minY: number, maxX: number, maxY: number): void {
    for (let i = Math.floor(minX / this.cell); i <= Math.floor(maxX / this.cell); i++) {
      for (let j = Math.floor(minY / this.cell); j <= Math.floor(maxY / this.cell); j++) {
        const key = `${i},${j}`, list = this.cells.get(key);
        if (list) list.push(item); else this.cells.set(key, [item]);
      }
    }
  }

  /** Everything whose box, as added, may hold this point. */
  at(x: number, y: number): readonly T[] {
    return this.cells.get(`${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`) ?? [];
  }
}

/** Points filed with a reach, to ask "is any of them within `reach` of here?". */
export function pointsWithin(points: readonly Point[], reach: number): (x: number, y: number) => boolean {
  const buckets = new Buckets<Point>(Math.max(reach * 2, 1));
  for (const point of points) buckets.add(point, point[0] - reach, point[1] - reach, point[0] + reach, point[1] + reach);
  return (x, y) => buckets.at(x, y).some(([px, py]) => Math.hypot(px - x, py - y) < reach);
}

/**
 * The index of the point nearest to (x, y), and its squared distance; the lowest index wins a tie, as a scan in
 * order would. Searches rings of cells outward and stops once no unread ring can hold anything nearer.
 */
export function nearestPoint(points: readonly Point[], cell: number): (x: number, y: number) => { readonly index: number; readonly squared: number } {
  if (!(cell > 0)) throw new Error(`nearestPoint needs a positive cell size, got ${cell}.`);
  const grid = new Map<string, number[]>();
  let minI = Infinity, maxI = -Infinity, minJ = Infinity, maxJ = -Infinity;
  points.forEach(([x, y], index) => {
    const i = Math.floor(x / cell), j = Math.floor(y / cell), key = `${i},${j}`;
    minI = Math.min(minI, i); maxI = Math.max(maxI, i); minJ = Math.min(minJ, j); maxJ = Math.max(maxJ, j);
    const list = grid.get(key);
    if (list) list.push(index); else grid.set(key, [index]);
  });
  return (x, y) => {
    const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
    const farthestRing = Math.max(ci - minI, maxI - ci, cj - minJ, maxJ - cj);
    let index = -1, squared = Infinity;
    for (let ring = 0; ring <= farthestRing; ring++) {
      for (let i = ci - ring; i <= ci + ring; i++) {
        for (let j = cj - ring; j <= cj + ring; j++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
          for (const candidate of grid.get(`${i},${j}`) ?? []) {
            const point = points[candidate];
            if (!point) continue;
            const d = (point[0] - x) ** 2 + (point[1] - y) ** 2;
            if (d < squared || (d === squared && candidate < index)) { squared = d; index = candidate; }
          }
        }
      }
      // Anything in ring + 1 or beyond is at least ring × cell away from (x, y).
      if (index >= 0 && Math.sqrt(squared) < ring * cell) break;
    }
    return { index, squared };
  };
}
