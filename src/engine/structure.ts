import { standsAlone, wallBand, type FloorLayout, type Rect } from './layout.ts';
import { Buckets, pointsWithin } from './buckets.ts';
import type { Diagnostic, FloorplanDocument, Point, Side } from './model.ts';
import { formatDimension, type DocUnits } from './units.ts';

/**
 * Rules of thumb, not engineering: they point at places an engineer should look.
 * - span: a slab between supports (walls, columns) longer than about 16ft;
 * - unsupported: an upper-floor wall with no wall under it;
 * - overhang: an upper floor reaching past the one below.
 */
export type IssueKind = 'span' | 'unsupported' | 'overhang';
export interface StructureIssue { readonly kind: IssueKind; readonly line: number; readonly rect: Rect }

export const DEFAULT_MAX_SPAN = 16;
const SIDES: readonly Side[] = ['n', 's', 'e', 'w'];

/** Longest stretch between supports in each direction: the room's edges and the columns inside it. */
function effectiveSpan(rect: Rect, columns: readonly Point[]): number {
  const inside = columns.filter(([x, y]) => x > rect.x + 0.5 && x < rect.x + rect.width - 0.5 && y > rect.y + 0.5 && y < rect.y + rect.height - 0.5);
  const longestGap = (from: number, to: number, cuts: readonly number[]): number => {
    const stops = [from, ...cuts.filter(c => c > from && c < to).sort((a, b) => a - b), to];
    return Math.max(...stops.slice(1).map((stop, i) => stop - (stops[i] ?? from)));
  };
  const gapX = longestGap(rect.x, rect.x + rect.width, inside.map(([x]) => x));
  const gapY = longestGap(rect.y, rect.y + rect.height, inside.map(([, y]) => y));
  // A slab carries load the short way: the span that matters is the smaller of the two.
  return Math.min(gapX, gapY);
}

/** Distance from a point to a segment. */
function toSegment(x: number, y: number, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/**
 * Beams the columns can carry: between two columns in line (no further apart than 1.5 × the span),
 * and from a column outside the floor below straight back to that floor's edge. Plot coordinates.
 */
function beamsOf(columns: readonly Point[], below: Rect, maxSpan: number): [Point, Point][] {
  const beams: [Point, Point][] = [];
  columns.forEach((a, i) => columns.forEach((b, j) => {
    if (j <= i) return;
    const inLine = Math.abs(a[0] - b[0]) < 0.5 || Math.abs(a[1] - b[1]) < 0.5;
    if (inLine && Math.hypot(a[0] - b[0], a[1] - b[1]) <= maxSpan * 1.5) beams.push([a, b]);
  }));
  for (const [x, y] of columns) {
    const inX = x >= below.x - 0.01 && x <= below.x + below.width + 0.01, inY = y >= below.y - 0.01 && y <= below.y + below.height + 0.01;
    if (inX && y < below.y) beams.push([[x, y], [x, below.y]]);
    if (inX && y > below.y + below.height) beams.push([[x, y], [x, below.y + below.height]]);
    if (inY && x < below.x) beams.push([[x, y], [below.x, y]]);
    if (inY && x > below.x + below.width) beams.push([[x, y], [below.x + below.width, y]]);
  }
  return beams;
}

/** The furthest an engineered frame (cantilever on a floor) carries a floor past the one below. Rule of thumb. */
const CANTILEVER_REACH = 12;

export function checkStructure(document: FloorplanDocument, floors: readonly FloorLayout[], diagnostics: Diagnostic[], units: DocUnits, buildingColumns: readonly (readonly Point[])[] = [], written: readonly { readonly building: number; readonly from: Point; readonly to: Point }[] = []): StructureIssue[][] {
  const dim = (feet: number): string => formatDimension(feet, units);
  return floors.map(layout => {
    const issues: StructureIssue[] = [];
    const floor = layout.floor;
    if (!(floor.width > 0)) return issues;
    const building = document.buildings[floor.building];
    const maxSpan = building?.maxSpan ?? DEFAULT_MAX_SPAN;
    const columnsHint = building?.columns ? 'a column inside it (column X Y)' : 'columns (columns 12in span 15ft)';

    const posts = buildingColumns[floor.building] ?? [];
    for (const placed of layout.spaces.filter(standsAlone)) {
      if (placed.space.kind === 'void') continue;
      if (placed.space.outside) {
        // A balcony hanging off the floor is a cantilever: about 6ft is the most one carries without posts.
        const reach = placed.space.outside.side === 'n' || placed.space.outside.side === 's' ? placed.height : placed.width;
        const corners: Point[] = [[placed.x, placed.y], [placed.x + placed.width, placed.y], [placed.x, placed.y + placed.height], [placed.x + placed.width, placed.y + placed.height]];
        const held = corners.filter(([x, y]) => posts.some(([px, py]) => Math.hypot(px - floor.at.x - x, py - floor.at.y - y) < 2)).length >= 2;
        // On the ground floor it rests on the ground (a porch or deck), not on the floor's edge.
        if (reach > 6 && !held && floor.level > 0) {
          issues.push({ kind: 'overhang', line: placed.space.line, rect: placed });
          diagnostics.push({ severity: 'warn', line: placed.space.line, message: `Structure: "${placed.space.label}" cantilevers ${dim(reach)} off "${floor.label}"; about 6′ is usual without posts. Add columns under its outer corners (column X Y).` });
        }
        continue;
      }
      const span = effectiveSpan(placed, layout.columns);
      if (span > maxSpan + 0.01) {
        issues.push({ kind: 'span', line: placed.space.line, rect: placed.clear });
        diagnostics.push({ severity: 'warn', line: placed.space.line, message: `Structure: "${placed.space.label}" spans ${dim(span)} between supports; a typical slab spans about ${dim(maxSpan)} (rule of thumb). Add ${columnsHint}, a beam, or split the room.` });
      }
    }
    for (const area of layout.openAreas) {
      const span = effectiveSpan(area, layout.columns);
      if (span > maxSpan + 0.01) {
        issues.push({ kind: 'span', line: floor.line, rect: area });
        diagnostics.push({ severity: 'warn', line: floor.line, message: `Structure: an open area of "${floor.label}" (${dim(area.width)} × ${dim(area.height)}) spans ${dim(span)} between supports; about ${dim(maxSpan)} is typical. Add ${columnsHint} or a beam.` });
      }
    }

    // What carries this floor: the level under it in the same building.
    const below = floors.find(other => other.floor.building === floor.building && other.floor.level === floor.level - 1);
    if (!below || !(below.floor.width > 0)) return issues;
    const offsetX = floor.at.x - below.floor.at.x, offsetY = floor.at.y - below.floor.at.y;
    const belowRect: Rect = { x: below.floor.at.x, y: below.floor.at.y, width: below.floor.width, height: below.floor.depth };
    const beams = [...beamsOf(posts, belowRect, maxSpan), ...written.filter(beam => beam.building === floor.building).map((beam): [Point, Point] => [beam.from, beam.to])];
    // Supports below: every wall band of the floor under this one, in this floor's coordinates, plus its columns.
    const supportBands = new Buckets<ReturnType<typeof wallBand>>(8);
    for (const placed of below.spaces.filter(standsAlone)) for (const side of SIDES) {
      const band = wallBand(placed, side, below.floor);
      const [alongFrom, alongTo, acrossFrom, acrossTo] = [band.start - 0.1, band.end + 0.1, band.near - 0.5, band.far + 0.5];
      if (band.horizontal) supportBands.add(band, alongFrom, acrossFrom, alongTo, acrossTo);
      else supportBands.add(band, acrossFrom, alongFrom, acrossTo, alongTo);
    }
    const beamsNear = new Buckets<[Point, Point]>(8);
    for (const beam of beams) beamsNear.add(beam, Math.min(beam[0][0], beam[1][0]) - 1, Math.min(beam[0][1], beam[1][1]) - 1, Math.max(beam[0][0], beam[1][0]) + 1, Math.max(beam[0][1], beam[1][1]) + 1);
    const nearColumnBelow = pointsWithin(below.columns, 2), nearPost = pointsWithin(posts, 2);
    const supported = (x: number, y: number): boolean => {
      const bx = x + offsetX, by = y + offsetY, px = x + floor.at.x, py = y + floor.at.y;
      if (nearColumnBelow(bx, by)) return true;
      if (nearPost(px, py) || beamsNear.at(px, py).some(([a, b]) => toSegment(px, py, a, b) < 1)) return true;
      const beyond = Math.max(-bx, -by, bx - below.floor.width, by - below.floor.depth);
      if (beyond > 0.01) return floor.cantilever && beyond <= CANTILEVER_REACH;
      const onEdge = Math.abs(bx) < 0.8 || Math.abs(by) < 0.8 || Math.abs(bx - below.floor.width) < 0.8 || Math.abs(by - below.floor.depth) < 0.8;
      return onEdge || supportBands.at(bx, by).some(band => {
        const along = band.horizontal ? bx : by, across = band.horizontal ? by : bx;
        return along >= band.start - 0.1 && along <= band.end + 0.1 && across >= band.near - 0.5 && across <= band.far + 0.5;
      });
    };
    const reported = new Set<string>();
    // On a regular grid the frame carries the floors; walls are infill on the slab.
    for (const placed of building?.columns?.grid ? [] : layout.spaces.filter(standsAlone)) {
      if (placed.space.outside) continue;
      for (const side of SIDES) {
        const band = wallBand(placed, side, floor);
        if (band.rail) continue;
        const key = `${band.horizontal}|${band.line.toFixed(2)}|${band.start.toFixed(2)}`;
        if (reported.has(key)) continue;
        let run = 0, longest = 0, runStart = band.start, longestStart = band.start;
        for (let along = band.start + 0.5; along <= band.end - 0.5; along += 0.5) {
          const [x, y] = band.horizontal ? [along, band.line] : [band.line, along];
          if (supported(x, y)) { run = 0; continue; }
          if (run === 0) runStart = along;
          run += 0.5;
          if (run > longest) { longest = run; longestStart = runStart; }
        }
        if (longest < 3) continue;
        reported.add(key);
        const rect: Rect = band.horizontal
          ? { x: longestStart, y: band.near, width: longest, height: band.far - band.near }
          : { x: band.near, y: longestStart, width: band.far - band.near, height: longest };
        issues.push({ kind: 'unsupported', line: placed.space.line, rect });
        diagnostics.push({ severity: 'warn', line: placed.space.line, message: `Structure: the ${({ n: 'north', s: 'south', e: 'east', w: 'west' })[side]} wall of "${placed.space.label}" stands over nothing on "${below.floor.label}" for ${dim(longest)}. Put a wall, a beam or columns under it.` });
      }
    }
    const overhang = { w: below.floor.at.x - floor.at.x, n: below.floor.at.y - floor.at.y, e: floor.at.x + floor.width - (below.floor.at.x + below.floor.width), s: floor.at.y + floor.depth - (below.floor.at.y + below.floor.depth) };
    const sideNames: Record<string, string> = { n: 'north', s: 'south', e: 'east', w: 'west' };
    for (const [side, depth] of Object.entries(overhang)) {
      if (depth <= 2 || (floor.cantilever && depth <= CANTILEVER_REACH)) continue;
      const rect: Rect = side === 'w' ? { x: 0, y: 0, width: depth, height: floor.depth } : side === 'e' ? { x: floor.width - depth, y: 0, width: depth, height: floor.depth }
        : side === 'n' ? { x: 0, y: 0, width: floor.width, height: depth } : { x: 0, y: floor.depth - depth, width: floor.width, height: depth };
      // Columns under the outer edge carry it: one near each end, none further apart than the span.
      const horizontal = side === 'n' || side === 's';
      const edgeLine = side === 'n' ? floor.at.y : side === 's' ? floor.at.y + floor.depth : side === 'w' ? floor.at.x : floor.at.x + floor.width;
      const from = horizontal ? floor.at.x : floor.at.y, to = from + (horizontal ? floor.width : floor.depth);
      const under = posts.filter(([x, y]) => Math.abs((horizontal ? y : x) - edgeLine) < 3 && (horizontal ? x : y) > from - 1 && (horizontal ? x : y) < to + 1).map(([x, y]) => (horizontal ? x : y)).sort((a, b) => a - b);
      const stops = [from, ...under, to];
      const widest = Math.max(...stops.slice(1).map((stop, i) => stop - (stops[i] ?? from)));
      const ends = (under[0] ?? Infinity) - from < 3 && to - (under[under.length - 1] ?? -Infinity) < 3;
      if (under.length && ends && widest <= maxSpan + 0.01) continue;
      issues.push({ kind: 'overhang', line: floor.line, rect });
      const corner = (along: number): string => (horizontal ? `${dim(along)} ${dim(edgeLine)}` : `${dim(edgeLine)} ${dim(along)}`);
      diagnostics.push({ severity: 'warn', line: floor.line, message: under.length
        ? `Structure: the columns under the ${sideNames[side]} overhang of "${floor.label}" leave ${dim(widest)} unsupported${ends ? '' : ' or miss its corners'}; keep them within ${dim(maxSpan)}, one at each end.`
        : floor.cantilever ? `Structure: "${floor.label}" cantilevers ${dim(depth)} past "${below.floor.label}" on the ${sideNames[side]} side; about ${dim(CANTILEVER_REACH)} is the most a frame carries. Add columns under its edge (e.g.  column ${corner(from + 0.5)}  and  column ${corner(to - 0.5)}).`
        : `Structure: "${floor.label}" overhangs "${below.floor.label}" by ${dim(depth)} on the ${sideNames[side]} side. A cantilever over 2′ needs engineering (cantilever on the floor), or columns under its edge (e.g.  column ${corner(from + 0.5)}  and  column ${corner(to - 0.5)}).` });
    }
    return issues;
  });
}
