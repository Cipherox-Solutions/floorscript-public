import { hangsOnWall } from './model.ts';
import type { Block, Building, Diagnostic, Finish, Floor, FloorplanDocument, Gate, Item, Measure, Opening, Point, Rotation, Side, SiteItem, SizeSpec, Space, PinnedPosition } from './model.ts';
import { insetPolygon, outsideRects, pointInPolygon } from './geometry.ts';
import { hasSlope } from './roof.ts';
import { blocksDoor, checkClearances, doorZone, type TightZone } from './clearance.ts';
import { checkAdjacency } from './adjacency.ts';
import { checkOverlaps, clashOf, slideClear } from './clash.ts';
import { OVERLAP } from './rules.ts';
import { checkStructure, type StructureIssue } from './structure.ts';
import { nearestPoint } from './buckets.ts';
import { ESCALATOR_MIN_WIDTH, MAX_RISER, MIN_SPIRAL_DIAMETER, MIN_WIDTH, RAMP_MAX_SLOPE, RAMP_MIN_WIDTH, headroomUnder, highPartUnder, stairPlan, steepestSlope, type StairPlan } from './stairs.ts';
import { clamp, formatDimension, nearlyEqual, type DocUnits } from './units.ts';
import { BURIED_FEATURES, ITEM_HOSTS } from './catalog.ts';
import { cutsFor, type Cut } from './cuts.ts';

export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
type Exterior = Readonly<Record<Side, boolean>>;

export interface PlacedSpace extends Rect {
  readonly space: Space;
  readonly exterior: Exterior;
  /** What it was placed in, the floor or its group: `at` and percentages are relative to this. */
  readonly area: Rect;
  /** Sides against an outline wall (shape plot): that wall stands outside the room. */
  readonly wallOutside?: Exterior;
  /** Inside the walls. */
  readonly clear: Rect;
  /** What this storey's ceiling over it is, when it is not the slab or roof: a grating, glass or open sky. */
  readonly cover: 'grill' | 'glass' | 'none' | null;
  /** A room built under a stair: that stair's index. It shares the stair's floor area. */
  readonly beneath?: number;
}

/** The sides a room under a stair shares with the stair's own walls. */
export function sharedSides(under: Rect, stair: Rect): ReadonlySet<Side> {
  const same = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;
  return new Set(([['n', same(under.y, stair.y)], ['s', same(under.y + under.height, stair.y + stair.height)], ['w', same(under.x, stair.x)], ['e', same(under.x + under.width, stair.x + stair.width)]] as const).flatMap(([side, shared]) => (shared ? [side] : [])));
}

/** The rooms that make up the floor plate: not those built under a stair inside another. */
export const standsAlone = (placed: PlacedSpace): boolean => placed.beneath === undefined;

/** What is left of a floor after its spaces: drawn as open areas. */
export interface OpenArea extends Rect { readonly exterior: Exterior }

/** The band a wall occupies on one side of a rectangle; exterior walls sit inside the footprint, partitions straddle the line. */
export interface WallBand {
  readonly side: Side;
  readonly horizontal: boolean;
  readonly line: number;
  readonly near: number;
  readonly far: number;
  readonly exterior: boolean;
  /** +1 when the room lies at larger coordinates than the wall. */
  readonly inward: 1 | -1;
  readonly start: number;
  readonly end: number;
  readonly innerFace: number;
  readonly outerFace: number;
  readonly rail: boolean;
}

/** One straight wall: the pieces that stand after doors, windows and openings are cut out. */
export interface WallRun {
  readonly horizontal: boolean;
  readonly near: number;
  readonly far: number;
  readonly exterior: boolean;
  readonly rail: boolean;
  readonly pieces: readonly (readonly [number, number])[];
}

/** A low wall: from start to end along its line, height high, with nothing, bars or glass above. */
export interface HalfRun {
  readonly horizontal: boolean;
  readonly near: number;
  readonly far: number;
  readonly exterior: boolean;
  readonly start: number;
  readonly end: number;
  readonly height: number;
  readonly above: 'grill' | 'glass' | null;
  readonly line: number;
}

export interface PlacedOpening {
  readonly opening: Opening;
  readonly spaceIndex: number;
  readonly band: WallBand;
  readonly start: number;
  readonly end: number;
  readonly at: number;
  readonly width: number;
  readonly clearStart: number;
  readonly clearLength: number;
}

export interface PlacedItem {
  readonly item: Item;
  readonly spaceIndex: number;
  /** Bounding box in floor coordinates. */
  readonly rect: Rect;
  readonly rotation: Rotation;
  /** Its own width and depth (before turning), with fill resolved. */
  readonly width: number;
  readonly depth: number;
  /** Where doors and windows interrupt a cabinet. */
  readonly cuts: readonly Cut[];
  /** The height it stands at when something holds it up (a microwave on a counter), else null. */
  readonly stands: number | null;
}

export interface PlacedSiteItem {
  readonly item: SiteItem;
  readonly rect: Rect;
  /** The plot, or the feature it stands on: `at` is measured in it. */
  readonly area: Rect;
  /** Its cars, plot coordinates. */
  readonly items: readonly PlacedItem[];
  /** Index (in the site list) of the feature it stands on; null on the plot itself. */
  readonly parent: number | null;
}

/** A flooring zone inside a room, floor coordinates. */
export interface PlacedZone extends Rect { readonly material: Finish; readonly line: number; readonly spaceIndex: number }

/** A finish on the inside face of one wall, from start to end along it. */
export interface PlacedWallFinish {
  readonly material: Finish;
  readonly line: number;
  readonly spaceIndex: number;
  readonly band: WallBand;
  readonly start: number;
  readonly end: number;
  /** null: the full wall height. */
  readonly height: number | null;
  readonly color: string | null;
  readonly slats: boolean;
}

/** A group as placed; it draws no walls. */
export interface PlacedGroup { readonly block: Block; readonly rect: Rect; readonly area: Rect }

export interface FloorLayout {
  readonly floor: Floor;
  readonly spaces: readonly PlacedSpace[];
  /** Outer groups before the ones inside them. */
  readonly groups: readonly PlacedGroup[];
  readonly openAreas: readonly OpenArea[];
  readonly walls: readonly WallRun[];
  readonly halfWalls: readonly HalfRun[];
  readonly openings: readonly PlacedOpening[];
  readonly items: readonly PlacedItem[];
  /** Floor that should be free around something and is not. */
  readonly tight: readonly TightZone[];
  readonly flooring: readonly PlacedZone[];
  readonly wallFinishes: readonly PlacedWallFinish[];
  /** Outside faces: feature cladding on the facade. */
  readonly facades: readonly PlacedWallFinish[];
  /** Walls of the rooms under stairs: drawn in plan; in 3D they follow the slope. */
  readonly underWalls: readonly WallRun[];
  /** enclosure: the walled part under an enclosed stair. */
  readonly stairs: readonly { readonly spaceIndex: number; readonly plan: StairPlan; readonly enclosure: Rect | null }[];
  /** Structure check findings, floor coordinates. */
  readonly issues: readonly StructureIssue[];
  /** Column centres in floor coordinates. */
  readonly columns: readonly Point[];
  /** Each column's size, in the order of `columns`. */
  readonly columnSizes: readonly number[];
  /** The regular grid's named lines, floor coordinates; null without one. */
  readonly gridLines: GridLines | null;
  /** The walls along a floor that follows the plot: outer and inner outline, and the angled stretches. */
  readonly outline: FloorOutline | null;
}

export interface FloorOutline {
  readonly outer: readonly Point[];
  readonly inner: readonly Point[];
  /** Outline walls that are not straight up-down or across: drawn as slabs from the outer to the inner edge. */
  readonly angled: readonly { readonly from: Point; readonly to: Point; readonly innerFrom: Point; readonly innerTo: Point }[];
}

/** A column standing in the open: outside the ground floor, carrying a floor above (or a pergola). Plot coordinates. */
export interface Post {
  readonly building: number;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  /** Index of the floor whose underside it reaches; -1: one storey, nothing on it. */
  readonly carries: number;
  readonly line: number;
}

/** A beam between two columns, plot coordinates. */
export interface PlacedBeam { readonly building: number; readonly from: Point; readonly to: Point; readonly line: number }
/** Rule-of-thumb weight a column holds: the floor and roof area nearer to it than to any other column. */
export interface ColumnLoad { readonly building: number; readonly at: Point; readonly name: string | null; readonly size: number; readonly area: number; readonly tonnes: number; readonly line: number }

export interface DocumentLayout {
  readonly beams: readonly PlacedBeam[];
  readonly loads: readonly ColumnLoad[];
  readonly floors: readonly FloorLayout[];
  readonly posts: readonly Post[];
  /** Plot coordinates. */
  readonly site: readonly PlacedSiteItem[];
  /** Boundary wall pieces and gates, plot coordinates. */
  readonly boundary: Boundary | null;
}

export interface PlacedGate { readonly gate: Gate; readonly from: Point; readonly to: Point; readonly inward: Point }
export interface BoundaryPiece {
  readonly from: Point;
  readonly to: Point;
  /** Points into the plot. */
  readonly inward: Point;
  /** The plot side the edge faces. */
  readonly side: Side;
  readonly material: Finish;
  readonly color: string | null;
  /** Height of a fence on top, if any. */
  readonly fence: { readonly height: number; readonly color: string | null } | null;
}
export interface Boundary {
  readonly line: number;
  readonly height: number;
  readonly thickness: number;
  /** Straight wall pieces along the plot edges, gaps left for gates. */
  readonly pieces: readonly BoundaryPiece[];
  readonly gates: readonly PlacedGate[];
  /** Lamps on top of the wall: where, and the way into the plot. */
  readonly lamps: readonly { readonly at: Point; readonly inward: Point; readonly line: number }[];
  /** Slopes outside the wall: from the edge `from`–`to`, `reach` outward, falling `drop`. */
  readonly aprons: readonly { readonly from: Point; readonly to: Point; readonly outward: Point; readonly reach: number; readonly drop: number; readonly line: number }[];
}

const SIDE_LIST: readonly Side[] = ['n', 's', 'e', 'w'];
const SIDE_NAME: Readonly<Record<Side, string>> = { n: 'north', s: 'south', e: 'east', w: 'west' };
export const sideName = (side: Side): string => SIDE_NAME[side];
const EPS = 1e-4;
const RAILING = 0.25;
/** An outline edge this close to level or plumb counts as straight (plot outlines close with float error). */
const STRAIGHT = 1e-3;
const SITS_ON_OTHERS: ReadonlySet<string> = new Set(['tree', 'shrub', 'hedge', 'pot', 'umbrella', 'shade', 'pergola', ...BURIED_FEATURES]);

// ------------------------------------------------------------------ free space

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width - EPS && b.x < a.x + a.width - EPS && a.y < b.y + b.height - EPS && b.y < a.y + a.height - EPS;
const contains = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x - EPS && inner.y >= outer.y - EPS && inner.x + inner.width <= outer.x + outer.width + EPS && inner.y + inner.height <= outer.y + outer.height + EPS;
export const readingOrder = (a: Rect, b: Rect): number => (Math.abs(a.y - b.y) > EPS ? a.y - b.y : a.x - b.x);

/** Maximal free rectangles after taking `used` out of each (the MaxRects split). */
function subtractRect(free: readonly Rect[], used: Rect): Rect[] {
  const pieces: Rect[] = [];
  for (const f of free) {
    if (!overlaps(f, used)) { pieces.push(f); continue; }
    if (used.x > f.x + EPS) pieces.push({ x: f.x, y: f.y, width: used.x - f.x, height: f.height });
    if (used.x + used.width < f.x + f.width - EPS) pieces.push({ x: used.x + used.width, y: f.y, width: f.x + f.width - used.x - used.width, height: f.height });
    if (used.y > f.y + EPS) pieces.push({ x: f.x, y: f.y, width: f.width, height: used.y - f.y });
    if (used.y + used.height < f.y + f.height - EPS) pieces.push({ x: f.x, y: used.y + used.height, width: f.width, height: f.y + f.height - used.y - used.height });
  }
  const usable = pieces.filter(r => r.width > 0.05 && r.height > 0.05);
  return usable.filter((r, i) => !usable.some((other, j) => j !== i && contains(other, r) && (!contains(r, other) || j < i)));
}
const freeRects = (bounds: Rect, used: readonly Rect[]): Rect[] => used.reduce<Rect[]>((free, rect) => subtractRect(free, rect), [bounds]);

/** The free area split for display: largest rectangle first (wider on ties), then the rest the same way. */
export function openAreasOf(bounds: Rect, used: readonly Rect[]): Rect[] {
  let free = freeRects(bounds, used);
  const areas: Rect[] = [];
  for (let guard = 0; free.length && guard < 500; guard++) {
    const best = [...free].sort((a, b) => (Math.abs(b.width * b.height - a.width * a.height) > 1e-6 ? b.width * b.height - a.width * a.height : b.width - a.width || readingOrder(a, b)))[0];
    if (!best) break;
    areas.push(best);
    free = subtractRect(free, best);
  }
  return areas.sort(readingOrder);
}

type Fitted = { readonly fits: true; readonly rect: Rect } | { readonly fits: false };

/**
 * A sized thing goes to the first spot (top to bottom, left to right) where it fits;
 * a fill side takes the whole of the first open area it fits in.
 */
function fit(width: SizeSpec | null, depth: SizeSpec | null, bounds: Rect, used: readonly Rect[], fillTakesLargest = false): Fitted {
  const fixedWidth = width?.kind === 'fixed' ? width.value : null, fixedDepth = depth?.kind === 'fixed' ? depth.value : null;
  const fitsIn = (r: Rect): boolean => (fixedWidth === null || fixedWidth <= r.width + EPS) && (fixedDepth === null || fixedDepth <= r.height + EPS);
  const areas = openAreasOf(bounds, used);
  // On a floor, fill takes the first open area in reading order; on the plot, the largest (not a setback strip).
  if (fillTakesLargest) areas.sort((a, b) => b.width * b.height - a.width * a.height);
  const candidates = fixedWidth !== null && fixedDepth !== null ? freeRects(bounds, used).sort(readingOrder) : areas;
  const spot = candidates.find(fitsIn);
  return spot ? { fits: true, rect: { x: spot.x, y: spot.y, width: fixedWidth ?? spot.width, height: fixedDepth ?? spot.height } } : { fits: false };
}

/** A percentage as a length of `total`, in whole inches like a written length (33.33% three times still fits). */
const sized = (size: SizeSpec | null, total: number): SizeSpec | null =>
  (size?.kind === 'percent' ? { kind: 'fixed', value: Math.floor(total * size.value / 100 * 12 + 0.05) / 12, unit: 'ft', tokens: [] } : size);

/** Where something pinned with `at` stands in `area`, measuring from the corner it names. */
function pinnedRect(at: PinnedPosition, width: SizeSpec | null, depth: SizeSpec | null, area: Rect): Rect {
  const across = width?.kind === 'fixed' ? width.value : area.width - at.x, down = depth?.kind === 'fixed' ? depth.value : area.height - at.y;
  return {
    x: at.from === 'ne' || at.from === 'se' ? area.x + area.width - at.x - across : area.x + at.x,
    y: at.from === 'sw' || at.from === 'se' ? area.y + area.height - at.y - down : area.y + at.y,
    width: across, height: down,
  };
}

const sizeText = (size: SizeSpec | null, units: DocUnits): string => (size?.kind === 'fixed' ? formatDimension(size.value, units) : 'fill');

/** A block's size along one axis: as written, else the sum (along its flow) or largest (across it) of its members. */
function blockSize(block: Block, axis: 'width' | 'depth'): SizeSpec | null {
  const written = axis === 'width' ? block.width : block.depth;
  if (written) return written;
  if (!block.flow) return null;
  const sizes = block.members.filter(member => member.type === 'block' || !member.outside).map(member => (member.type === 'block' ? blockSize(member, axis) : axis === 'width' ? member.width : member.depth));
  const values = sizes.flatMap(size => (size?.kind === 'fixed' ? [size.value] : []));
  if (!values.length || values.length < sizes.length) return null;
  const along = (block.flow === 'across') === (axis === 'width');
  return { kind: 'fixed', value: along ? values.reduce((sum, value) => sum + value, 0) : Math.max(...values), unit: 'ft', tokens: [] };
}

// ------------------------------------------------------------------ walls

function exteriorOf(rect: Rect, floor: Floor): Exterior {
  return {
    n: nearlyEqual(rect.y, 0), s: nearlyEqual(rect.y + rect.height, floor.depth),
    w: nearlyEqual(rect.x, 0), e: nearlyEqual(rect.x + rect.width, floor.width),
  };
}

function bandOf(rect: Rect, exterior: Exterior, side: Side, floor: Floor, railing: boolean, outside?: Exterior): WallBand {
  const isExterior = exterior[side];
  if (outside?.[side]) {
    // An outline wall: it stands outside the room's side, the full exterior thickness.
    const horizontal = side === 'n' || side === 's', inward: 1 | -1 = side === 'n' || side === 'w' ? 1 : -1, t = floor.exteriorWall;
    const line = side === 'n' ? rect.y : side === 's' ? rect.y + rect.height : side === 'w' ? rect.x : rect.x + rect.width;
    const near = inward > 0 ? line - t : line, far = inward > 0 ? line : line + t;
    return { side, horizontal, line, near, far, exterior: true, inward, rail: false, start: horizontal ? rect.x : rect.y, end: horizontal ? rect.x + rect.width : rect.y + rect.height, innerFace: line, outerFace: line - inward * t };
  }
  const rail = isExterior && railing;
  const thickness = isExterior ? (rail ? RAILING : floor.exteriorWalls[side]) : floor.partition;
  const horizontal = side === 'n' || side === 's';
  const line = side === 'n' ? rect.y : side === 's' ? rect.y + rect.height : side === 'w' ? rect.x : rect.x + rect.width;
  const inward: 1 | -1 = side === 'n' || side === 'w' ? 1 : -1;
  const near = isExterior ? Math.min(line, line + inward * thickness) : line - thickness / 2;
  const far = isExterior ? Math.max(line, line + inward * thickness) : line + thickness / 2;
  return {
    side, horizontal, line, near, far, exterior: isExterior, inward, rail,
    start: horizontal ? rect.x : rect.y, end: horizontal ? rect.x + rect.width : rect.y + rect.height,
    innerFace: inward > 0 ? far : near, outerFace: inward > 0 ? near : far,
  };
}

export function wallBand(placed: PlacedSpace, side: Side, floor: Floor): WallBand {
  return bandOf(placed, placed.exterior, side, floor, placed.space.kind === 'balcony', placed.wallOutside);
}

const FACING: Readonly<Record<Side, Side>> = { n: 's', s: 'n', e: 'w', w: 'e' };

/** A balcony hanging off one side of the floor: railings on its three free sides, the floor's own wall behind it. */
function placeOutside(space: Space, floor: Floor, side: Side, offset: number | null): PlacedSpace {
  const across = sized(space.width, floor.width), down = sized(space.depth, floor.depth);
  const width = across?.kind === 'fixed' ? across.value : 4, depth = down?.kind === 'fixed' ? down.value : 4;
  const horizontal = side === 'n' || side === 's';
  const along = offset ?? ((horizontal ? floor.width - width : floor.depth - depth) / 2);
  const rect: Rect = side === 'n' ? { x: along, y: -depth, width, height: depth } : side === 's' ? { x: along, y: floor.depth, width, height: depth }
    : side === 'w' ? { x: -width, y: along, width, height: depth } : { x: floor.width, y: along, width, height: depth };
  const back = FACING[side];
  const exterior: Exterior = { n: true, s: true, e: true, w: true };
  const wallOutside: Exterior = { n: back === 'n', s: back === 's', e: back === 'e', w: back === 'w' };
  const inset = (each: Side): number => (each === back ? 0 : RAILING);
  return { ...rect, space, area: { x: 0, y: 0, width: floor.width, height: floor.depth }, exterior, wallOutside, cover: null, clear: { x: rect.x + inset('w'), y: rect.y + inset('n'), width: rect.width - inset('w') - inset('e'), height: rect.height - inset('n') - inset('s') } };
}

/**
 * Where a porch's posts stand: along its open edge (away from the building, or an outside side of the floor),
 * half a foot in, at each end and about every 10ft.
 */
export function porchPosts(placed: PlacedSpace): Point[] {
  const far: Side | undefined = placed.space.outside?.side ?? (['s', 'n', 'e', 'w'] as const).find(side => placed.exterior[side]);
  if (!placed.space.posts || !far) return [];
  const horizontal = far === 'n' || far === 's';
  const line = far === 'n' ? placed.y + 0.5 : far === 's' ? placed.y + placed.height - 0.5 : far === 'w' ? placed.x + 0.5 : placed.x + placed.width - 0.5;
  const from = (horizontal ? placed.x : placed.y) + 0.5, to = (horizontal ? placed.x + placed.width : placed.y + placed.height) - 0.5;
  const count = Math.max(1, Math.round((to - from) / 10));
  return Array.from({ length: count + 1 }, (_, i): Point => {
    const along = from + (to - from) * i / count;
    return horizontal ? [along, line] : [line, along];
  });
}

/** The floor's footprint and everything hanging off it. */
export function footprintRects(layout: { readonly floor: Floor; readonly spaces: readonly PlacedSpace[] }): Rect[] {
  const floor = layout.floor;
  return [{ x: floor.at.x, y: floor.at.y, width: floor.width, height: floor.depth },
    ...layout.spaces.filter(placed => placed.space.outside).map(placed => ({ x: floor.at.x + placed.x, y: floor.at.y + placed.y, width: placed.width, height: placed.height }))];
}

function placeSpace(space: Space, rect: Rect, floor: Floor, inner: readonly Point[] | null, area: Rect): PlacedSpace {
  if (inner) {
    // Against the outline: just outside the side is outside the inner outline all along it.
    const outsideAt = (side: Side): boolean => [0.15, 0.5, 0.85].every(t => {
      const x = side === 'w' ? rect.x - 0.1 : side === 'e' ? rect.x + rect.width + 0.1 : rect.x + rect.width * t;
      const y = side === 'n' ? rect.y - 0.1 : side === 's' ? rect.y + rect.height + 0.1 : rect.y + rect.height * t;
      return !pointInPolygon(x, y, inner);
    });
    const wallOutside: Exterior = { n: outsideAt('n'), s: outsideAt('s'), e: outsideAt('e'), w: outsideAt('w') };
    const inset = (side: Side): number => (wallOutside[side] ? 0 : floor.partition / 2);
    return { ...rect, space, area, exterior: wallOutside, wallOutside, cover: null, clear: { x: rect.x + inset('w'), y: rect.y + inset('n'), width: rect.width - inset('w') - inset('e'), height: rect.height - inset('n') - inset('s') } };
  }
  const exterior = exteriorOf(rect, floor);
  const inset = (side: Side): number => (exterior[side] ? (space.kind === 'balcony' ? RAILING : floor.exteriorWalls[side]) : floor.partition / 2);
  return { ...rect, space, area, exterior, cover: null, clear: { x: rect.x + inset('w'), y: rect.y + inset('n'), width: rect.width - inset('w') - inset('e'), height: rect.height - inset('n') - inset('s') } };
}

/** Every room side is a wall; open areas only contribute the outer walls. Doors, windows and openings cut it. */
function wallRuns(floor: Floor, spaces: readonly PlacedSpace[], openAreas: readonly OpenArea[], openings: readonly PlacedOpening[], outline: FloorOutline | null, diagnostics: Diagnostic[]): { walls: WallRun[]; halfWalls: HalfRun[] } {
  const runs = new Map<string, { horizontal: boolean; near: number; far: number; exterior: boolean; rail: boolean; pieces: [number, number][] }>();
  const keyOf = (band: WallBand): string => `${band.horizontal}|${band.near.toFixed(3)}|${band.far.toFixed(3)}|${band.rail}`;
  const add = (band: WallBand): void => {
    const key = keyOf(band);
    let run = runs.get(key);
    if (!run) { run = { horizontal: band.horizontal, near: band.near, far: band.far, exterior: band.exterior, rail: band.rail, pieces: [] }; runs.set(key, run); }
    run.pieces.push([band.start, band.end]);
  };
  for (const placed of spaces) for (const side of SIDE_LIST) if (!placed.wallOutside?.[side]) add(wallBand(placed, side, floor));
  for (const area of openAreas) for (const side of SIDE_LIST) if (area.exterior[side]) add(bandOf(area, area.exterior, side, floor, false));
  // The outline's straight stretches are runs like any wall, so the doors and windows of rooms against them cut them.
  if (outline) outline.outer.forEach((from, i) => {
    const to = outline.outer[(i + 1) % outline.outer.length] ?? from, innerFrom = outline.inner[i] ?? from;
    const horizontal = Math.abs(to[1] - from[1]) < STRAIGHT, vertical = Math.abs(to[0] - from[0]) < STRAIGHT;
    if (!horizontal && !vertical) return;
    const outerLine = horizontal ? from[1] : from[0], innerLine = horizontal ? innerFrom[1] : innerFrom[0];
    const key = `${horizontal}|${Math.min(outerLine, innerLine).toFixed(3)}|${Math.max(outerLine, innerLine).toFixed(3)}|false`;
    let run = runs.get(key);
    if (!run) { run = { horizontal, near: Math.min(outerLine, innerLine), far: Math.max(outerLine, innerLine), exterior: true, rail: false, pieces: [] }; runs.set(key, run); }
    run.pieces.push(horizontal ? [Math.min(from[0], to[0]), Math.max(from[0], to[0])] : [Math.min(from[1], to[1]), Math.max(from[1], to[1])]);
  });
  for (const run of runs.values()) run.pieces = union(run.pieces);
  // Walls a room insists on: an `open` from the room next door does not take them away.
  const solid = new Map<string, [number, number][]>();
  // A stretch counts from the room's inside corner, like a door; a whole side runs end to end.
  const stretch = (placed: PlacedSpace, wall: { readonly side: Side; readonly width: Measure | null; readonly at: Measure }): { band: WallBand; interval: [number, number] } => {
    const band = wallBand(placed, wall.side, floor);
    const start = band.horizontal ? placed.clear.x : placed.clear.y, length = band.horizontal ? placed.clear.width : placed.clear.height;
    const at = resolve(wall.at, length), width = wall.width ? resolve(wall.width, length, at) : null;
    return { band, interval: width === null && !at ? [band.start, band.end] : [start + at, start + Math.min(length, at + (width ?? length - at))] };
  };
  const keep = (key: string, interval: [number, number]): void => { solid.set(key, [...(solid.get(key) ?? []), interval]); };
  for (const placed of spaces) for (const wall of placed.space.solidWalls) { const { band, interval } = stretch(placed, wall); keep(keyOf(band), interval); }
  const cut = (pieces: [number, number][], start: number, end: number): [number, number][] => pieces.flatMap(([a, b]): [number, number][] => {
    if (end <= a || start >= b) return [[a, b]];
    return [...(start > a ? [[a, start] as [number, number]] : []), ...(end < b ? [[end, b] as [number, number]] : [])];
  });
  for (const opening of openings) {
    const key = keyOf(opening.band), run = runs.get(key);
    if (!run) continue;
    // An open side keeps any stretch a room insists on; doors, windows and glass cut as usual.
    let gaps: [number, number][] = [[opening.start, opening.end]];
    if (opening.opening.type === 'open') for (const [a, b] of solid.get(key) ?? []) gaps = cut(gaps, a, b);
    for (const [a, b] of gaps) run.pieces = cut(run.pieces, a, b);
  }
  // Half walls replace the full wall over their stretch; doors, windows and glass in it still cut them.
  const halfWalls: HalfRun[] = [];
  for (const placed of spaces) for (const half of placed.space.halfWalls) {
    const { band, interval } = stretch(placed, half);
    if (half.height >= floor.storeyHeight) diagnostics.push({ severity: 'warn', line: half.line, message: `This half wall is as tall as the storey (${floor.storeyHeight}ft); use  wall ${half.side}  for a full one.` });
    const run = runs.get(keyOf(band));
    if (run) run.pieces = cut(run.pieces, interval[0], interval[1]);
    let pieces: [number, number][] = [interval];
    for (const opening of openings) {
      if (opening.opening.type === 'open' || keyOf(opening.band) !== keyOf(band)) continue;
      pieces = cut(pieces, opening.start, opening.end);
    }
    for (const [start, end] of pieces) halfWalls.push({ horizontal: band.horizontal, near: band.near, far: band.far, exterior: band.exterior, start, end, height: half.height, above: half.above, line: half.line });
  }
  return { walls: [...runs.values()], halfWalls };
}
function union(intervals: readonly [number, number][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [a, b] of [...intervals].sort((p, q) => p[0] - q[0])) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b); else merged.push([a, b]);
  }
  return merged;
}

// ------------------------------------------------------------------ openings and items

/** The door head that fits below a stair's steps. */
const UNDER_DOOR_HEAD = 6.5;

/** The rooms written under stairs, each filling its stair's walled high part. D-0005 */
function roomsUnder(stairs: readonly { spaceIndex: number; plan: StairPlan; enclosure: Rect | null }[], spaces: readonly PlacedSpace[], floor: Floor): PlacedSpace[] {
  return stairs.flatMap(({ spaceIndex, enclosure }) => {
    const stair = spaces[spaceIndex], room = stair?.space.below;
    if (!stair || !room || !enclosure) return [];
    // Where the steps reach the stair's sides the room shares its walls, so its door goes through them.
    const reaches = (gap: number): boolean => Math.abs(gap) < 0.1;
    const x0 = reaches(enclosure.x - stair.clear.x) ? stair.x : enclosure.x, y0 = reaches(enclosure.y - stair.clear.y) ? stair.y : enclosure.y;
    const x1 = reaches(enclosure.x + enclosure.width - stair.clear.x - stair.clear.width) ? stair.x + stair.width : enclosure.x + enclosure.width;
    const y1 = reaches(enclosure.y + enclosure.height - stair.clear.y - stair.clear.height) ? stair.y + stair.height : enclosure.y + enclosure.height;
    return [{ ...placeSpace(room, { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, floor, null, stair.clear), beneath: spaceIndex }];
  });
}

function placeOpenings(spaces: readonly PlacedSpace[], floor: Floor, diagnostics: Diagnostic[], units: DocUnits): PlacedOpening[] {
  const dim = (feet: number): string => formatDimension(feet, units);
  const placed: PlacedOpening[] = [];
  spaces.forEach((space, spaceIndex) => {
    for (const opening of space.space.openings) {
      if (!opening.side) continue;
      const band = wallBand(space, opening.side, floor);
      const clearStart = band.horizontal ? space.clear.x : space.clear.y;
      const clearLength = band.horizontal ? space.clear.width : space.clear.height;
      const width = opening.width ?? clearLength;
      const at = opening.at ?? (clearLength - width) / 2;
      const where = `the ${sideName(opening.side)} wall of "${space.space.label}"`;
      if (width > clearLength + 0.01) { diagnostics.push({ severity: 'error', line: opening.line, message: `${opening.type} is ${dim(width)} but ${where} is ${dim(clearLength)} inside.` }); continue; }
      if (at < -0.01 || at + width > clearLength + 0.01) { diagnostics.push({ severity: 'error', line: opening.line, message: `${opening.type} runs past the end of ${where} (at ${dim(at)}, wall ${dim(clearLength)}).` }); continue; }
      if (opening.type === 'window' && !band.exterior) diagnostics.push({ severity: 'warn', line: opening.line, message: `Window on an interior wall of "${space.space.label}". Windows usually go on exterior walls.` });
      const fitted = space.beneath !== undefined && opening.type === 'door' && opening.height === null ? { ...opening, height: UNDER_DOOR_HEAD } : opening;
      placed.push({ opening: fitted, spaceIndex, band, start: clearStart + at, end: clearStart + at + width, at, width, clearStart, clearLength });
    }
  });
  return placed;
}

const ROTATION_FOR_SIDE: Readonly<Record<Side, Rotation>> = { n: 0, e: 90, s: 180, w: 270 };

/** Places one item inside a container (a room's clear area, or a driveway): against a side, at x y, or centred. */
/** The wall a point is closest to, and how far along it (from the wall's west or north end) the point is. */
export function nearestWall(clear: Rect, x: number, y: number): { side: Side; along: number } {
  const distances: [Side, number][] = [['n', y - clear.y], ['s', clear.y + clear.height - y], ['w', x - clear.x], ['e', clear.x + clear.width - x]];
  const side = distances.sort((a, b) => a[1] - b[1])[0]?.[0] ?? 'n';
  return { side, along: side === 'n' || side === 's' ? x - clear.x : y - clear.y };
}

/** A wall item written out in the room hangs on the wall nearest to where it was put. */
function onNearestWall(item: Item, clear: Rect): Item {
  if (item.placement.mode === 'against' || !hangsOnWall(item)) return item;
  const at = item.placement.mode === 'at' ? item.placement : null;
  const cx = at ? (at.from === 'ne' || at.from === 'se' ? clear.x + clear.width - at.x - item.width / 2 : clear.x + at.x + item.width / 2) : clear.x + clear.width / 2;
  const cy = at ? (at.from === 'sw' || at.from === 'se' ? clear.y + clear.height - at.y - item.depth / 2 : clear.y + at.y + item.depth / 2) : clear.y;
  const wall = nearestWall(clear, cx, cy);
  return { ...item, placement: { mode: 'against', side: wall.side, along: item.placement.mode === 'at' ? Math.max(0, wall.along - item.width / 2) : null } };
}

function placeItem(written: Item, clear: Rect, containerLabel: string, spaceIndex: number, diagnostics: Diagnostic[], units: DocUnits): PlacedItem {
  const item = onNearestWall(written, clear);
  const placement = item.placement;
  const rotation: Rotation = item.rotation ?? (placement.mode === 'against' ? ROTATION_FOR_SIDE[placement.side] : 0);
  const turned = rotation === 90 || rotation === 270;
  const alongWall = placement.mode === 'against' && (placement.side === 'n' || placement.side === 's') ? clear.width : placement.mode === 'against' ? clear.height : turned ? clear.height : clear.width;
  const ownWidth = item.fillWidth ? alongWall : item.width, ownDepth = item.depth;
  const width = turned ? ownDepth : ownWidth, height = turned ? ownWidth : ownDepth;
  let x = clear.x + (clear.width - width) / 2, y = clear.y + (clear.height - height) / 2;
  if (placement.mode === 'at') {
    x = placement.from === 'ne' || placement.from === 'se' ? clear.x + clear.width - placement.x - width : clear.x + placement.x;
    y = placement.from === 'sw' || placement.from === 'se' ? clear.y + clear.height - placement.y - height : clear.y + placement.y;
  }
  if (placement.mode === 'against') {
    const along = placement.along;
    const horizontal = placement.side === 'n' || placement.side === 's';
    if (item.entry.mount === 'wall') {
      // A wall device sits on the inner face; its rect is a small marker centred on the point.
      const offset = along ?? (horizontal ? clear.width : clear.height) / 2;
      const px = horizontal ? clear.x + offset : placement.side === 'w' ? clear.x : clear.x + clear.width;
      const py = horizontal ? (placement.side === 'n' ? clear.y : clear.y + clear.height) : clear.y + offset;
      return { item: written, spaceIndex, rect: { x: px - 0.25, y: py - 0.25, width: 0.5, height: 0.5 }, rotation: ROTATION_FOR_SIDE[placement.side], width: 0.5, depth: 0.25, cuts: [], stands: null };
    }
    // In a corner, the offset counts from that corner's end of the wall.
    const fromEnd = placement.end === 'e' || placement.end === 's';
    if (horizontal) {
      x = placement.end ? (fromEnd ? clear.x + clear.width - width - (along ?? 0) : clear.x + (along ?? 0)) : along === null ? x : clear.x + along;
      y = placement.side === 'n' ? clear.y + (placement.off ?? 0) : clear.y + clear.height - height - (placement.off ?? 0);
    } else {
      y = placement.end ? (fromEnd ? clear.y + clear.height - height - (along ?? 0) : clear.y + (along ?? 0)) : along === null ? y : clear.y + along;
      x = placement.side === 'w' ? clear.x + (placement.off ?? 0) : clear.x + clear.width - width - (placement.off ?? 0);
    }
  }
  const overX = Math.max(0, clear.x - x, x + width - (clear.x + clear.width));
  const overY = Math.max(0, clear.y - y, y + height - (clear.y + clear.height));
  // What belongs to a room or a driveway stays inside it; only something bigger than it can stick out.
  if (overX > 0.05 || overY > 0.05) {
    const over = formatDimension(Math.max(overX, overY), units);
    const fits = width <= clear.width + 0.05 && height <= clear.height + 0.05;
    diagnostics.push({ severity: 'warn', line: item.line, message: fits ? `${item.label} is written ${over} past the edge of "${containerLabel}"; it is kept inside.` : `${item.label} is bigger than "${containerLabel}": it sticks out by ${over}.` });
    if (fits) { x = clamp(x, clear.x, clear.x + clear.width - width); y = clamp(y, clear.y, clear.y + clear.height - height); }
  }
  return { item: written, spaceIndex, rect: { x, y, width, height }, rotation, width: ownWidth, depth: ownDepth, cuts: [], stands: null };
}

/**
 * Items against the same wall with align line up in the order written, like a row: each `gap` after the one
 * before it (the first one's gap from the corner). Their offsets become plain `along` values.
 */
function lineUp(space: PlacedSpace, items: readonly Item[]): Item[] {
  const lined = [...items];
  // A row written with `at` and `count`: the first copy stands at it, each next one `gap` after the one before.
  const copiesSeen = new Map<number, number>();
  items.forEach((item, index) => {
    if (item.count <= 1 || item.placement.mode !== 'against' || item.placement.along === null) return;
    const step = copiesSeen.get(item.line) ?? 0;
    copiesSeen.set(item.line, step + 1);
    if (step === 0) return;
    const probe = placeItem({ ...item, placement: { mode: 'against', side: item.placement.side, along: 0 } }, space.clear, '', 0, [], 'ft');
    const length = item.placement.side === 'n' || item.placement.side === 's' ? probe.rect.width : probe.rect.height;
    lined[index] = { ...item, placement: { ...item.placement, along: item.placement.along + step * (length + item.gap) } };
  });
  const groups = new Map<string, number[]>();
  items.forEach((item, index) => {
    if (!item.align || item.placement.mode !== 'against' || item.placement.along !== null || item.entry.mount !== 'floor') return;
    const key = `${item.placement.side}|${item.align}`;
    groups.set(key, [...(groups.get(key) ?? []), index]);
  });
  for (const [key, indexes] of groups) {
    const [side, align] = key.split('|') as [Side, 'start' | 'center' | 'end'];
    const horizontal = side === 'n' || side === 's', wall = horizontal ? space.clear.width : space.clear.height;
    // Its length along the wall, as placed (a turned item takes its depth along the wall).
    const lengthOf = (item: Item): number => {
      const probe = placeItem({ ...item, placement: { mode: 'against', side, along: 0 } }, space.clear, '', 0, [], 'ft');
      return horizontal ? probe.rect.width : probe.rect.height;
    };
    const lengths = indexes.map(index => lengthOf(items[index] as Item));
    const gaps = indexes.map((index, i) => (align === 'center' && i === 0 ? 0 : (items[index] as Item).gap));
    const total = lengths.reduce((sum, length) => sum + length, 0) + gaps.reduce((sum, gap) => sum + gap, 0);
    let cursor = align === 'center' ? (wall - total) / 2 : 0;
    indexes.forEach((index, i) => {
      const item = items[index] as Item, length = lengths[i] ?? 0;
      cursor += gaps[i] ?? 0;
      const along = align === 'end' ? wall - cursor - length : cursor;
      cursor += length;
      lined[index] = { ...item, placement: { mode: 'against', side, along } };
    });
  }
  return lined;
}

function placeItems(spaces: readonly PlacedSpace[], floor: Floor, openings: readonly PlacedOpening[], diagnostics: Diagnostic[], units: DocUnits): PlacedItem[] {
  return standOnTops(spaces.flatMap((space, spaceIndex) => {
    const placed = lineUp(space, space.space.items).map(item => {
      const standing = placeItem(item, space.clear, space.space.label, spaceIndex, diagnostics, units);
      const placed = { ...standing, cuts: cutsFor(standing, space, openings, side => wallBand(space, side, floor).line) };
      if (!item.outside || item.placement.mode !== 'against') return placed;
      // A facade light: on the outside face of that wall, not the inside.
      const band = wallBand(space, item.placement.side, floor);
      if (!band.exterior) { diagnostics.push({ severity: 'warn', line: item.line, message: `The ${sideName(item.placement.side)} wall of "${space.space.label}" is not an outside wall.` }); return placed; }
      const shift = band.outerFace - band.innerFace, rect = band.horizontal ? { ...placed.rect, y: placed.rect.y + shift } : { ...placed.rect, x: placed.rect.x + shift };
      return { ...placed, rect };
    });
    return settle(space, placed, space.space.items.map(slides), openings.filter(opening => opening.spaceIndex === spaceIndex), diagnostics, units);
  }));
}

/** Placed by its wall alone (`against`, `align`, `count`, no `at`): the layout may slide it along that wall. */
const slides = (item: Item): boolean =>
  item.placement.mode === 'against' && item.placement.along === null && !item.placement.end && item.entry.mount === 'floor' && !hangsOnWall(item)
  && !item.fillWidth && !item.setIn && !item.outside && !item.overlapOk && !(OVERLAP.runs as readonly string[]).includes(item.entry.keyword) && !ITEM_HOSTS.has(item.entry.keyword) && !SITS_ON_TOP.has(item.entry.keyword);

/**
 * In written order, a sliding item that would overlap another or stand in a door's zone moves along its wall to
 * the nearest free spot; with none, it stays and the checks warn. Pinned items never move.
 */
function settle(space: PlacedSpace, placed: readonly PlacedItem[], sliding: readonly boolean[], doors: readonly PlacedOpening[], diagnostics: Diagnostic[], units: DocUnits): PlacedItem[] {
  const zones = doors.filter(opening => opening.opening.type === 'door').flatMap(opening => doorZone(opening, space) ?? []);
  const settled = [...placed];
  settled.forEach((item, index) => {
    if (!sliding[index] || item.item.placement.mode !== 'against') return;
    const obstacles = settled.filter((other, at) => at !== index && (!sliding[at] || at < index));
    if (!obstacles.some(other => clashOf(item, other)) && !zones.some(zone => blocksDoor(item, zone))) return;
    const side = item.item.placement.side, moved = slideClear(item, side, space.clear, obstacles, zones, blocksDoor);
    if (!moved) return;
    settled[index] = moved;
    const by = Math.abs(moved.rect.x - item.rect.x) + Math.abs(moved.rect.y - item.rect.y);
    diagnostics.push({ severity: 'info', line: item.item.line, message: `"${item.item.label}" is moved ${formatDimension(Math.round(by * 12) / 12, units)} along the ${sideName(side)} wall of "${space.space.label}" to stand clear; write  at  to place it yourself.` });
  });
  return settled;
}

// ------------------------------------------------------------------ finishes

/** Small things that sit on a worktop or table where one is under them. */
export const SITS_ON_TOP: ReadonlySet<string> = new Set(['microwave']);
export const TOPS: ReadonlySet<string> = new Set(['counter', 'island', 'barcounter', 'wetbar', 'sideboard', 'table', 'desk']);

function standOnTops(items: readonly PlacedItem[]): PlacedItem[] {
  return items.map(placed => {
    if (!SITS_ON_TOP.has(placed.item.entry.keyword)) return placed;
    const area = placed.rect.width * placed.rect.height;
    const under = items.find(other => {
      if (other.spaceIndex !== placed.spaceIndex || !TOPS.has(other.item.entry.keyword)) return false;
      const width = Math.min(placed.rect.x + placed.rect.width, other.rect.x + other.rect.width) - Math.max(placed.rect.x, other.rect.x);
      const height = Math.min(placed.rect.y + placed.rect.height, other.rect.y + other.rect.height) - Math.max(placed.rect.y, other.rect.y);
      // Mostly on it, not merely touching.
      return width > 0 && height > 0 && width * height > area * 0.3;
    });
    return under ? { ...placed, stands: under.item.entry.height } : placed;
  });
}

const resolve = (measure: Measure, total: number, from = 0): number =>
  measure.kind === 'fixed' ? measure.value : measure.kind === 'percent' ? total * measure.value / 100 : total - from;

function placeFinishes(spaces: readonly PlacedSpace[], floor: Floor, diagnostics: Diagnostic[], units: DocUnits): { flooring: PlacedZone[]; wallFinishes: PlacedWallFinish[]; facades: PlacedWallFinish[] } {
  const dim = (feet: number): string => formatDimension(feet, units);
  const flooring: PlacedZone[] = [], wallFinishes: PlacedWallFinish[] = [], facades: PlacedWallFinish[] = [];
  spaces.forEach((placed, spaceIndex) => {
    const clear = placed.clear;
    for (const zone of placed.space.flooring) {
      const x = resolve(zone.x, clear.width), y = resolve(zone.y, clear.height);
      const width = resolve(zone.width, clear.width, x), height = resolve(zone.depth, clear.height, y);
      if (x + width > clear.width + 0.05 || y + height > clear.height + 0.05 || width <= 0 || height <= 0) {
        diagnostics.push({ severity: 'warn', line: zone.line, message: `This flooring runs outside "${placed.space.label}" (${dim(clear.width)} × ${dim(clear.height)} inside).` });
      }
      flooring.push({ material: zone.material, line: zone.line, spaceIndex, x: clear.x + x, y: clear.y + y, width: Math.min(width, clear.width - x), height: Math.min(height, clear.height - y) });
    }
    for (const finish of placed.space.wallFinishes) {
      const band = wallBand(placed, finish.side, floor);
      const clearStart = band.horizontal ? clear.x : clear.y, clearLength = band.horizontal ? clear.width : clear.height;
      const at = resolve(finish.at, clearLength), width = finish.width ? resolve(finish.width, clearLength, at) : clearLength - at;
      if (at + width > clearLength + 0.05 || width <= 0) {
        diagnostics.push({ severity: 'warn', line: finish.line, message: `This finish runs past the ${sideName(finish.side)} wall of "${placed.space.label}" (${dim(clearLength)} inside).` });
      }
      wallFinishes.push({ material: finish.material, line: finish.line, spaceIndex, band, start: clearStart + at, end: clearStart + Math.min(clearLength, at + width), height: finish.height, color: finish.color, slats: finish.slats });
    }
    for (const facade of placed.space.facades) {
      const band = wallBand(placed, facade.side, floor);
      if (!band.exterior || band.rail) { diagnostics.push({ severity: 'warn', line: facade.line, message: `The ${sideName(facade.side)} wall of "${placed.space.label}" is not an outside wall; a facade goes on one.` }); continue; }
      // Along the outside face, from the room's own corner (the wall's full length when no width is given).
      const start = band.start, length = band.end - band.start;
      const at = resolve(facade.at, length), width = facade.width ? resolve(facade.width, length, at) : length - at;
      if (at + width > length + 0.05) diagnostics.push({ severity: 'warn', line: facade.line, message: `This facade runs past the ${sideName(facade.side)} wall of "${placed.space.label}" (${dim(length)}).` });
      facades.push({ material: facade.material, line: facade.line, spaceIndex, band, start: start + at, end: start + Math.min(length, at + width), height: facade.height, color: facade.color, slats: facade.slats });
    }
  });
  return { flooring, wallFinishes, facades };
}

// ------------------------------------------------------------------ stairs

/** Head height some things need where they stand under a stair; others need their own height. */
const HEADROOM: Readonly<Record<string, number>> = { toilet: 5, bidet: 5, basin: 6, vanity: 6, shower: 6.5, washer: 4, sink: 6 };
/** An enclosed space under a stair starts where there is this much height (a toilet's). */
const ENCLOSE_FROM = 5;

/** What stands under a stair must fit below its underside. */
function checkUnderStairs(stairs: readonly { spaceIndex: number; plan: StairPlan }[], items: readonly PlacedItem[], spaces: readonly PlacedSpace[], diagnostics: Diagnostic[], units: DocUnits): void {
  const dim = (feet: number): string => formatDimension(Math.round(feet * 12) / 12, units);
  for (const { spaceIndex, plan } of stairs) for (const placed of items) {
    const keyword = placed.item.entry.keyword;
    if ((placed.spaceIndex !== spaceIndex && spaces[placed.spaceIndex]?.beneath !== spaceIndex) || keyword === 'stairshelves' || placed.item.entry.mount !== 'floor') continue;
    const need = HEADROOM[keyword] ?? (placed.item.entry.elevation ?? 0) + placed.item.entry.height, room = headroomUnder(plan, placed.rect);
    if (room < need - 0.05) diagnostics.push({ severity: 'warn', line: placed.item.line, message: `${placed.item.label} needs ${dim(need)} of height; under "${spaces[spaceIndex]?.space.label}" there is ${dim(room)}. Move it toward the high end of the stair.` });
  }
}

function planStairs(spaces: readonly PlacedSpace[], floor: Floor, diagnostics: Diagnostic[], units: DocUnits): { spaceIndex: number; plan: StairPlan; enclosure: Rect | null }[] {
  const dim = (feet: number): string => formatDimension(feet, units);
  const plans: { spaceIndex: number; plan: StairPlan; enclosure: Rect | null }[] = [];
  spaces.forEach((placed, spaceIndex) => {
    const space = placed.space;
    if (space.kind !== 'stair' || placed.clear.width <= 0 || placed.clear.height <= 0) return;
    const up = space.up ?? (placed.clear.height >= placed.clear.width ? 'n' : 'e');
    const plan = stairPlan(placed.clear, up, space.stairType, floor.storeyHeight, space.steps, space.stairOptions);
    const enclosure = space.under === 'enclosed' ? highPartUnder(plan, ENCLOSE_FROM) : null;
    if (space.under === 'enclosed' && !enclosure) diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" is too low to wall in anywhere: nothing under it has ${dim(ENCLOSE_FROM)} of height.` });
    plans.push({ spaceIndex, plan, enclosure });
    if (plan.type === 'escalator') {
      if (plan.width < ESCALATOR_MIN_WIDTH - 1e-6) diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" is ${dim(plan.width)} wide; an escalator with its balustrades needs at least ${dim(ESCALATOR_MIN_WIDTH)}.` });
      if (plan.needed > plan.available + 0.05) diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" climbs ${dim(floor.storeyHeight)}: at 30° with its level ends an escalator needs ${dim(plan.needed)} of length; it has ${dim(plan.available)}.` });
      return;
    }
    if (plan.type === 'ramp') {
      const users = space.stairOptions.users, ratio = (slope: number): string => `1:${(1 / slope).toFixed(1).replace(/\.0$/, '')}`;
      if (plan.width < RAMP_MIN_WIDTH[users] - 1e-6) diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" is ${dim(plan.width)} wide; a ramp for ${users} needs at least ${dim(RAMP_MIN_WIDTH[users])}.` });
      const slope = steepestSlope(plan);
      if (slope > RAMP_MAX_SLOPE[users] + 1e-6) diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" climbs ${dim(floor.storeyHeight)} at ${ratio(slope)}; a ramp for ${users} is at most ${ratio(RAMP_MAX_SLOPE[users])}, which with its level ends needs ${dim(plan.needed)} of length; it has ${dim(plan.available)}.` });
      return;
    }
    const climb = `climbs ${dim(floor.storeyHeight)} in ${plan.risers} risers of ${(plan.riserHeight * 12).toFixed(1)}″`;
    if (plan.riserHeight > MAX_RISER + 1e-6) diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" ${climb}: risers over 7¾″ are steep. Add steps.` });
    if (plan.type === 'spiral' && plan.width * 2 < MIN_SPIRAL_DIAMETER - 1e-6) {
      diagnostics.push({ severity: 'warn', line: space.line, message: `A spiral stair needs at least ${dim(MIN_SPIRAL_DIAMETER)} across; "${space.label}" has ${dim(plan.width * 2)}.` });
    } else if (plan.width < MIN_WIDTH - 1e-6) {
      diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" is ${dim(plan.width)} wide per flight; stairs need at least ${dim(MIN_WIDTH)}.` });
    }
    if (plan.needed > plan.available + 0.05) {
      const other = plan.type === 'straight' ? ' or use type l, u or spiral' : '';
      diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" ${climb}; its treads need ${dim(plan.needed)} of run but the ${plan.type} shape gives ${dim(plan.available)}. Make it longer${other}.` });
    }
  });
  return plans;
}

// ------------------------------------------------------------------ columns

/** A building column, plot coordinates: its size, the line that sets it, and its name (written, or its grid crossing). */
export interface BuildingColumn { readonly at: Point; readonly size: number; readonly line: number; readonly name: string | null }
/** Named grid lines: x positions of the numbered ones, y positions of the lettered ones. */
export interface GridLines { readonly x: readonly { readonly name: string; readonly at: number }[]; readonly y: readonly { readonly name: string; readonly at: number }[] }

/** Letters for grid lines, without I and O (they read as 1 and 0); past Z they double: AA, AB… */
const GRID_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const gridLetter = (index: number): string => index < GRID_LETTERS.length ? GRID_LETTERS[index] ?? '' : gridLetter(Math.floor(index / GRID_LETTERS.length) - 1) + (GRID_LETTERS[index % GRID_LETTERS.length] ?? '');

/**
 * A column at every crossing of a regular grid, evened out to end on the outside walls' centre line; crossings in a
 * stair or lift on any floor are left out. Lines are numbered west to east and lettered north to south: a crossing is B3.
 */
function regularGrid(floor: Floor, spacing: { readonly x: number; readonly y: number }, storeys: readonly FloorDraft[]): { kept: { at: Point; name: string }[]; left: { name: string; label: string }[]; lines: GridLines } {
  const inset = floor.exteriorWall / 2;
  const lineUp = (length: number, step: number): number[] => {
    const usable = length - 2 * inset, pieces = Math.max(1, Math.round(usable / step));
    return Array.from({ length: pieces + 1 }, (_, i) => inset + usable * i / pieces);
  };
  const lines: GridLines = { x: lineUp(floor.width, spacing.x).map((at, i) => ({ name: String(i + 1), at })), y: lineUp(floor.depth, spacing.y).map((at, i) => ({ name: gridLetter(i), at })) };
  const kept: { at: Point; name: string }[] = [], left: { name: string; label: string }[] = [];
  const outline = floor.outline ? insetPolygon(floor.outline, () => inset - 0.01) : null;
  for (const { name: number, at: x } of lines.x) for (const { name: letter, at: y } of lines.y) {
    if (outline && !pointInPolygon(x, y, outline)) continue;
    const px = x + floor.at.x, py = y + floor.at.y;
    const blocked = storeys.flatMap(draft => draft.spaces.map(placed => ({ placed, at: draft.floor.at }))).find(({ placed, at }) =>
      (placed.space.kind === 'stair' || placed.space.roomKind === 'lift') && px > placed.x + at.x && px < placed.x + at.x + placed.width && py > placed.y + at.y && py < placed.y + at.y + placed.height);
    if (blocked) left.push({ name: letter + number, label: blocked.placed.space.label });
    else kept.push({ at: [x, y], name: letter + number });
  }
  return { kept, left, lines };
}

/** Gives grid columns the sizes written for them by name; a later line wins. */
function resizeGridColumns(building: Building, columns: BuildingColumn[], grid: ReturnType<typeof regularGrid> | null, spacing: { readonly x: number; readonly y: number } | null, diagnostics: Diagnostic[], units: DocUnits): void {
  const dim = (feet: number): string => formatDimension(feet, units);
  for (const resize of building.resized) {
    if (!grid || !spacing) { diagnostics.push({ severity: 'error', line: resize.line, message: `"${resize.grid}" names a grid column, but "${building.label}" has no regular grid (columns 24in grid 30ft 25ft). Give the column x y.` }); continue; }
    const name = resize.grid.toUpperCase(), crossing = /^([A-Z]+)(\d+)$/.exec(name);
    const isLetter = (letter: string): boolean => grid.lines.y.some(line => line.name === letter), isNumber = (number: string): boolean => grid.lines.x.some(line => line.name === number);
    const matches = crossing ? (column: BuildingColumn): boolean => column.name === name
      : /^\d+$/.test(name) ? (column: BuildingColumn): boolean => column.name?.replace(/^[A-Z]+/, '') === name
      : (column: BuildingColumn): boolean => column.name?.replace(/\d+$/, '') === name;
    const known = crossing ? isLetter(crossing[1] ?? '') && isNumber(crossing[2] ?? '') : isLetter(name) || isNumber(name);
    if (!known) {
      diagnostics.push({ severity: 'error', line: resize.line, message: `No grid line or column "${resize.grid}" in "${building.label}": its lines run 1–${grid.lines.x.length} west to east and ${grid.lines.y[0]?.name ?? 'A'}–${grid.lines.y[grid.lines.y.length - 1]?.name ?? 'A'} north to south, crossings like B3.` });
      continue;
    }
    if (resize.size * 2 >= Math.min(spacing.x, spacing.y)) { diagnostics.push({ severity: 'error', line: resize.line, message: `A ${dim(resize.size)} column is too big for this grid: it needs a spacing wider than two columns.` }); continue; }
    let hits = 0;
    columns.forEach((column, index) => {
      if (!matches(column)) return;
      columns[index] = { ...column, size: resize.size, line: resize.line };
      hits++;
    });
    const left = grid.left.find(each => each.name === name);
    if (!hits) diagnostics.push({ severity: 'warn', line: resize.line, message: left ? `Grid column ${name} is left out where it falls in "${left.label}"; nothing to resize.` : `No grid column on ${name} is standing; nothing to resize.` });
  }
}

/** Columns at the floor corners and every wall junction, plus extra ones where a wall runs longer than the span; those step out of doors and windows. */
function gridColumns(floor: Floor, spaces: readonly PlacedSpace[], openings: readonly PlacedOpening[], size: number, span: number): Point[] {
  if (floor.outline) {
    // Along the outline wall's centre: its corners, then every span; plus the rooms' junctions.
    const centre = insetPolygon(floor.outline, () => floor.exteriorWall / 2);
    const points: Point[] = [];
    centre.forEach((from, i) => {
      const to = centre[(i + 1) % centre.length] ?? from, length = Math.hypot(to[0] - from[0], to[1] - from[1]), pieces = Math.max(1, Math.ceil(length / span));
      for (let j = 0; j < pieces; j++) points.push([from[0] + (to[0] - from[0]) * j / pieces, from[1] + (to[1] - from[1]) * j / pieces]);
    });
    const inner = gridColumns({ ...floor, outline: null }, spaces, openings, size, span).filter(([x, y]) => pointInPolygon(x, y, insetPolygon(floor.outline ?? [], () => floor.exteriorWall + 0.5)));
    return [...points, ...inner];
  }
  const points = new Map<string, Point>();
  const half = size / 2;
  const add = (x: number, y: number): void => { points.set(`${x.toFixed(3)},${y.toFixed(3)}`, [x, y]); };
  const outOfOpenings = (value: number, horizontal: boolean, line: number, low: number, high: number): number => {
    for (const opening of openings) {
      if (opening.opening.type === 'open' || opening.opening.type === 'glass' || opening.band.horizontal !== horizontal || !nearlyEqual(opening.band.line, line)) continue;
      if (value > opening.start - half && value < opening.end + half) {
        const before = opening.start - half - 0.1, after = opening.end + half + 0.1;
        return clamp(Math.abs(value - before) <= Math.abs(after - value) ? before : after, low, high);
      }
    }
    return value;
  };
  const rects: Rect[] = [{ x: 0, y: 0, width: floor.width, height: floor.depth }, ...spaces];
  for (const rect of rects) {
    add(rect.x, rect.y); add(rect.x + rect.width, rect.y); add(rect.x, rect.y + rect.height); add(rect.x + rect.width, rect.y + rect.height);
  }
  for (const rect of rects) {
    const edges: [number, number, number, number][] = [
      [rect.x, rect.y, rect.x + rect.width, rect.y], [rect.x, rect.y + rect.height, rect.x + rect.width, rect.y + rect.height],
      [rect.x, rect.y, rect.x, rect.y + rect.height], [rect.x + rect.width, rect.y, rect.x + rect.width, rect.y + rect.height],
    ];
    for (const [x0, y0, x1, y1] of edges) {
      const horizontal = nearlyEqual(y0, y1);
      const along = [...points.values()]
        .filter(([px, py]) => (horizontal ? nearlyEqual(py, y0) && px >= x0 - EPS && px <= x1 + EPS : nearlyEqual(px, x0) && py >= y0 - EPS && py <= y1 + EPS))
        .map(([px, py]) => (horizontal ? px : py))
        .sort((a, b) => a - b);
      for (let i = 1; i < along.length; i++) {
        const low = along[i - 1] ?? 0, high = along[i] ?? 0, gap = high - low;
        if (gap <= span + EPS) continue;
        const pieces = Math.ceil(gap / span);
        for (let j = 1; j < pieces; j++) {
          const value = outOfOpenings(low + gap * j / pieces, horizontal, horizontal ? y0 : x0, low + half, high - half);
          if (horizontal) add(value, y0); else add(x0, value);
        }
      }
    }
  }
  const inset = floor.exteriorWall / 2;
  return [...points.values()].map(([x, y]) => [
    nearlyEqual(x, 0) ? inset : nearlyEqual(x, floor.width) ? floor.width - inset : x,
    nearlyEqual(y, 0) ? inset : nearlyEqual(y, floor.depth) ? floor.depth - inset : y,
  ] as const);
}

// ------------------------------------------------------------------ floors

type FloorDraft = Omit<FloorLayout, 'columns' | 'columnSizes' | 'gridLines' | 'issues'>;

/** A room that rises into a floor above has no ceiling of its own; the void up there carries the cover. */
const coverOf = (space: Space, hasAbove: boolean): PlacedSpace['cover'] => (space.rises > 0 && hasAbove ? null : space.top ?? (space.openTop ? 'none' : null));

/** The part of a void that stays open: inside its ledges, which the floor around it reaches over. */
export function openingOf(placed: PlacedSpace): Rect {
  if (!placed.space.ledges.length) return placed;
  const reach = (side: Side): number => placed.space.ledges.filter(ledge => ledge.side === side).reduce((sum, ledge) => sum + ledge.width, 0);
  const { x, y, width, height } = placed.clear;
  return { x: x + reach('w'), y: y + reach('n'), width: Math.max(0, width - reach('w') - reach('e')), height: Math.max(0, height - reach('n') - reach('s')) };
}

/** The void a double-height room leaves on the floor above: pinned where the room is, in that floor's coordinates. */
function voidOver(placed: PlacedSpace, below: Floor, above: Floor): Space {
  const x = below.at.x + placed.x - above.at.x, y = below.at.y + placed.y - above.at.y;
  const token = { text: '', quoted: false, line: -1, start: 0, end: 0 };
  return {
    ...placed.space, roof: null, kind: 'void', label: placed.space.kind === 'void' ? placed.space.label : `Open to ${placed.space.label}`, rises: placed.space.rises - 1, openTop: false, halfWalls: [], raise: 0, floorLevel: 0, outside: null, covered: false, posts: null,
    width: { kind: 'fixed', value: placed.width, unit: 'ft', tokens: [] }, depth: { kind: 'fixed', value: placed.height, unit: 'ft', tokens: [] },
    at: { x, y, from: 'nw', xToken: token, yToken: token }, openings: [], items: [], solidWalls: [], facades: [], wallFinishes: [], flooring: [], finish: null, ceiling: null,
  };
}

function layoutFloor(floor: Floor, units: DocUnits, diagnostics: Diagnostic[], voids: readonly Space[], hasAbove: boolean): FloorDraft {
  const empty: FloorDraft = { floor, groups: [], spaces: [], openAreas: [], walls: [], halfWalls: [], tight: [], openings: [], items: [], flooring: [], wallFinishes: [], facades: [], stairs: [], underWalls: [], outline: null };
  if (!(floor.width > 0 && floor.depth > 0)) return empty;
  const bounds: Rect = { x: 0, y: 0, width: floor.width, height: floor.depth };
  const dim = (feet: number): string => formatDimension(feet, units);
  const spaces: PlacedSpace[] = [];
  // A floor that follows the plot: what lies outside its inner outline is taken before any room is placed.
  const inner = floor.outline ? insetPolygon(floor.outline, () => floor.exteriorWall) : null;
  const outside: Rect[] = inner ? outsideRects(inner, bounds) : [];
  const taken = (): Rect[] => [...outside, ...spaces];
  const hanging: PlacedSpace[] = [];
  const groups: PlacedGroup[] = [];
  const hang = (space: Space, side: Side, offset: number | null): void => {
    const placed = placeOutside(space, floor, side, offset);
    const horizontal = side === 'n' || side === 's';
    const start = horizontal ? placed.x : placed.y, end = start + (horizontal ? placed.width : placed.height), edge = horizontal ? floor.width : floor.depth;
    if (start < -EPS || end > edge + EPS) diagnostics.push({ severity: 'warn', line: space.line, message: `"${space.label}" runs past the corner of "${floor.label}" (its ${sideName(side)} side is ${dim(edge)}).` });
    const clash = hanging.find(other => overlaps(other, placed));
    if (clash) diagnostics.push({ severity: 'error', line: space.line, message: `"${space.label}" overlaps "${clash.space.label}".` });
    hanging.push(placed);
  };
  /** Where a room or block goes inside `area` (the floor, or a block), given what is already taken in it. */
  const spotFor = (member: Space | Block, width: SizeSpec | null, depth: SizeSpec | null, area: Rect, used: readonly Rect[], areaName: string): Rect | null => {
    if (member.at) {
      const rect = pinnedRect(member.at, width, depth, area);
      if (!contains(area, rect)) { diagnostics.push({ severity: 'error', line: member.line, message: `"${member.label}" at ${dim(member.at.x)}, ${dim(member.at.y)}${member.at.from === 'nw' ? '' : ` from ${member.at.from}`} runs outside "${areaName}" (${dim(area.width)} × ${dim(area.height)}).` }); return null; }
      const clash = spaces.find(other => overlaps(other, rect));
      if (clash) { diagnostics.push({ severity: 'error', line: member.line, message: `"${member.label}" overlaps "${clash.space.label}".` }); return null; }
      if (outside.some(other => overlaps(other, rect))) { diagnostics.push({ severity: 'error', line: member.line, message: `"${member.label}" crosses the outline of "${floor.label}".` }); return null; }
      return rect;
    }
    const result = fit(width, depth, area, used);
    if (result.fits) return result.rect;
    const largest = openAreasOf(area, used).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    diagnostics.push({ severity: 'error', line: member.line, message: `"${member.label}" (${sizeText(width, units)} × ${sizeText(depth, units)}) does not fit in what is left of "${areaName}"${largest ? `; the largest open area is ${dim(largest.width)} × ${dim(largest.height)}` : ''}.` });
    return null;
  };
  /** Places members inside area; `used` grows with what they take. */
  const placeAll = (members: readonly (Space | Block)[], area: Rect, used: Rect[], areaName: string): void => {
    for (const member of members) {
      if (member.type !== 'block' && member.outside) { hang(member, member.outside.side, member.outside.offset); continue; }
      const width = sized(member.type === 'block' ? blockSize(member, 'width') : member.width, area.width);
      const depth = sized(member.type === 'block' ? blockSize(member, 'depth') : member.depth, area.height);
      const rect = spotFor(member, width, depth, area, used, areaName);
      if (!rect) continue;
      used.push(rect);
      if (member.type === 'block') placeBlock(member, rect, area);
      else spaces.push(placeSpace(member, rect, floor, inner, area));
    }
  };
  const placeBlock = (block: Block, rect: Rect, area: Rect): void => {
    const name = block.label;
    groups.push({ block, rect, area });
    if (!block.flow) { placeAll(block.members, rect, [...outside, ...spaces].filter(other => overlaps(other, rect)), name); return; }
    const across = block.flow === 'across';
    const rooms = block.members.filter(member => !(member.type !== 'block' && member.outside));
    for (const member of block.members) if (member.type !== 'block' && member.outside) hang(member, member.outside.side, member.outside.offset);
    const lengthOf = (member: Space | Block): SizeSpec | null => sized(member.type === 'block' ? blockSize(member, across ? 'width' : 'depth') : across ? member.width : member.depth, across ? rect.width : rect.height);
    const crossOf = (member: Space | Block): SizeSpec | null => sized(member.type === 'block' ? blockSize(member, across ? 'depth' : 'width') : across ? member.depth : member.width, across ? rect.height : rect.width);
    const room = across ? rect.width : rect.height, crossRoom = across ? rect.height : rect.width;
    const fixed = rooms.reduce((sum, member) => { const length = lengthOf(member); return sum + (length?.kind === 'fixed' ? length.value : 0); }, 0);
    const fills = rooms.filter(member => lengthOf(member)?.kind !== 'fixed').length;
    const share = fills ? (room - fixed) / fills : 0;
    if (fixed > room + EPS || (fills && share < 1)) diagnostics.push({ severity: 'error', line: block.line, message: `The rooms of "${name}" need ${dim(fixed)} ${across ? 'side by side' : 'one under another'}; it is ${dim(room)}${fills ? `, leaving too little for the fill rooms` : ''}.` });
    let cursor = 0;
    for (const member of rooms) {
      const length = lengthOf(member), cross = crossOf(member);
      const along = length?.kind === 'fixed' ? length.value : Math.max(0, share), over = cross?.kind === 'fixed' ? cross.value : crossRoom;
      if (over > crossRoom + EPS) diagnostics.push({ severity: 'error', line: member.line, message: `"${member.label}" is ${dim(over)} ${across ? 'deep' : 'wide'}; "${name}" is ${dim(crossRoom)}.` });
      const each: Rect = across ? { x: rect.x + cursor, y: rect.y, width: along, height: over } : { x: rect.x, y: rect.y + cursor, width: over, height: along };
      cursor += along;
      if (!contains(rect, each)) continue;
      const clash = spaces.find(other => overlaps(other, each));
      if (clash) { diagnostics.push({ severity: 'error', line: member.line, message: `"${member.label}" overlaps "${clash.space.label}".` }); continue; }
      if (member.type === 'block') placeBlock(member, each, rect);
      else spaces.push(placeSpace(member, each, floor, inner, rect));
    }
  };
  // Voids over double-height rooms below go first, like any pinned space.
  placeAll(voids, bounds, [...outside], floor.label);
  placeAll(floor.order, bounds, taken(), floor.label);
  spaces.push(...hanging);
  spaces.forEach((placed, i) => { spaces[i] = { ...placed, cover: coverOf(placed.space, hasAbove) }; });
  for (const placed of spaces) {
    if (placed.cover && floor.roof && floor.roof.type !== 'flat' && !hasAbove) diagnostics.push({ severity: 'warn', line: placed.space.line, message: `"${placed.space.label}" is open above, but the roof over "${floor.label}" is pitched. Use a flat roof, or leave it closed.` });
    if (placed.space.ledges.length && placed.space.kind === 'void') {
      const opening = openingOf(placed);
      if (opening.width < 1 || opening.height < 1) diagnostics.push({ severity: 'error', line: placed.space.ledges[0]?.line ?? placed.space.line, message: `The ledges leave no opening over "${placed.space.label}".` });
    }
  }
  for (const placed of spaces) {
    if (placed.clear.width < 1 || placed.clear.height < 1) diagnostics.push({ severity: 'error', line: placed.space.line, message: `"${placed.space.label}" is too small (${dim(Math.max(0, placed.clear.width))} × ${dim(Math.max(0, placed.clear.height))} inside the walls).` });
  }
  const none: Exterior = { n: false, s: false, e: false, w: false };
  const openAreas = openAreasOf(bounds, [...outside, ...spaces.filter(placed => !placed.space.outside)]).map(area => ({ ...area, exterior: inner ? none : exteriorOf(area, floor) }));
  const stairs = planStairs(spaces, floor, diagnostics, units);
  // Rooms under stairs take doors and fixtures like any room, but are no part of the floor plate.
  const all = [...spaces, ...roomsUnder(stairs, spaces, floor)];
  const openings = placeOpenings(all, floor, diagnostics, units);
  if (!floor.outline) checkSlivers(floor, openAreas, openings, spaces, diagnostics, units);
  const outline: FloorOutline | null = floor.outline && inner ? {
    outer: floor.outline, inner,
    angled: floor.outline.flatMap((from, i) => {
      const to = floor.outline?.[(i + 1) % floor.outline.length] ?? from;
      if (Math.abs(to[0] - from[0]) < STRAIGHT || Math.abs(to[1] - from[1]) < STRAIGHT) return [];
      return [{ from, to, innerFrom: inner[i] ?? from, innerTo: inner[(i + 1) % inner.length] ?? to }];
    }),
  } : null;
  const items = placeItems(all, floor, openings, diagnostics, units);
  checkUnderStairs(stairs, items, all, diagnostics, units);
  checkOverlaps(items, units, diagnostics);
  checkAdjacency(all, openings, diagnostics);
  return { floor, groups, spaces: all, openAreas, openings, outline, ...wallRuns(floor, spaces, openAreas, openings, outline, diagnostics), items, tight: checkClearances(all, items, openings, units, diagnostics), ...placeFinishes(all, floor, diagnostics, units), stairs, underWalls: wallRuns(floor, all.slice(spaces.length), [], openings, null, diagnostics).walls };
}

/** A strip thinner than this along an outside wall is a sizing slip, not a space. */
const SLIVER = 1.5;

/**
 * Rooms that stop just short of the floor's edge leave a gap no one can use, and their doors and windows on
 * that side face it instead of outdoors (an entrance that opens into a 9in slot).
 */
function checkSlivers(floor: Floor, openAreas: readonly OpenArea[], openings: readonly PlacedOpening[], spaces: readonly PlacedSpace[], diagnostics: Diagnostic[], units: DocUnits): void {
  const dim = (feet: number): string => formatDimension(feet, units);
  for (const side of ['n', 's', 'e', 'w'] as const) {
    const across = side === 'n' || side === 's';
    const gaps = openAreas.filter(area => area.exterior[side] && (across ? area.height : area.width) < SLIVER && (across ? area.width : area.height) > 3);
    const gap = gaps[0];
    if (!gap) continue;
    const thick = across ? gap.height : gap.width, inner = side === 'n' || side === 'w' ? thick : (across ? floor.depth : floor.width) - thick;
    const facing = openings.filter(placed => placed.opening.type !== 'open' && placed.band.side === side && Math.abs(placed.band.line - inner) < 0.05);
    const fix = `Make "${floor.label}" ${dim((across ? floor.depth : floor.width) - thick)} ${across ? 'deep' : 'wide'}, or the rooms on that side ${dim(thick)} ${across ? 'deeper' : 'wider'}.`;
    const blocked = facing.find(placed => placed.opening.entrance) ?? facing[0];
    if (!blocked) { diagnostics.push({ severity: 'warn', line: floor.line, message: `A ${dim(thick)} gap is left between the rooms and the ${sideName(side)} outside wall. ${fix}` }); continue; }
    const what = blocked.opening.entrance ? 'The entrance' : `The ${blocked.opening.type}`;
    diagnostics.push({ severity: 'warn', line: blocked.opening.line, message: `${what} of "${spaces[blocked.spaceIndex]?.space.label}" opens into a ${dim(thick)} gap: the outside wall stands ${dim(thick)} further ${sideName(side)}. ${fix}` });
  }
}

export { pointInPolygon };
function onPolygonEdge(x: number, y: number, polygon: readonly Point[]): boolean {
  for (let i = 0; i < polygon.length; i++) {
    const [ax, ay] = polygon[i] ?? [0, 0], [bx, by] = polygon[(i + 1) % polygon.length] ?? [0, 0];
    const length = Math.hypot(bx - ax, by - ay);
    if (!length) continue;
    const distance = Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length;
    const t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (length * length);
    if (distance < 1e-3 && t >= -1e-6 && t <= 1 + 1e-6) return true;
  }
  return false;
}
const insidePlot = (rect: Rect, polygon: readonly Point[]): boolean =>
  [[rect.x, rect.y], [rect.x + rect.width, rect.y], [rect.x + rect.width, rect.y + rect.height], [rect.x, rect.y + rect.height]]
    .every(([cx = 0, cy = 0]) => pointInPolygon(cx, cy, polygon) || onPolygonEdge(cx, cy, polygon));

const inBand = (x: number, y: number, band: WallBand, tolerance: number): boolean => {
  const along = band.horizontal ? x : y, across = band.horizontal ? y : x;
  return along >= band.start - tolerance && along <= band.end + tolerance && across >= band.near - tolerance && across <= band.far + tolerance;
};

const OUTWARD: Readonly<Record<Side, Point>> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** The boundary wall along the plot outline, cut where the gates are. A gate's side picks the edge facing that way. */
function boundaryOf(document: FloorplanDocument, diagnostics: Diagnostic[], units: DocUnits): Boundary | null {
  const plot = document.plot, polygon = plot?.polygon;
  if (!plot?.boundary || !polygon || polygon.length < 3) return null;
  const edges = polygon.map((from, i) => {
    const to = polygon[(i + 1) % polygon.length] ?? from;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    // The outline runs clockwise on screen, so the outward normal is (dy, -dx).
    const outward: Point = [(to[1] - from[1]) / length, -(to[0] - from[0]) / length];
    return { from, to, length, outward, inward: [-outward[0], -outward[1]] as Point, cuts: [] as [number, number][] };
  });
  const gates: PlacedGate[] = [];
  const aprons: Boundary['aprons'][number][] = [];
  for (const gate of document.gates) {
    const direction = OUTWARD[gate.side];
    const edge = [...edges].sort((a, b) => (b.outward[0] * direction[0] + b.outward[1] * direction[1]) - (a.outward[0] * direction[0] + a.outward[1] * direction[1]))[0];
    if (!edge) continue;
    if (gate.width > edge.length - 0.5) { diagnostics.push({ severity: 'error', line: gate.line, message: `The gate is ${formatDimension(gate.width, units)} but the plot's ${sideName(gate.side)} side is ${formatDimension(edge.length, units)}.` }); continue; }
    const start = clamp(gate.at ?? (edge.length - gate.width) / 2, 0, edge.length - gate.width);
    const point = (t: number): Point => [edge.from[0] + (edge.to[0] - edge.from[0]) * t / edge.length, edge.from[1] + (edge.to[1] - edge.from[1]) * t / edge.length];
    edge.cuts.push([start, start + gate.width]);
    gates.push({ gate, from: point(start), to: point(start + gate.width), inward: edge.inward });
    if (gate.ramp) aprons.push({ from: point(start), to: point(start + gate.width), outward: edge.outward, reach: gate.ramp, drop: 0.75, line: gate.line });
  }
  const spec = plot.boundary;
  for (const gap of spec.gaps) {
    const direction = OUTWARD[gap.side];
    const edge = [...edges].sort((a, b) => (b.outward[0] * direction[0] + b.outward[1] * direction[1]) - (a.outward[0] * direction[0] + a.outward[1] * direction[1]))[0];
    if (!edge) continue;
    const width = gap.width ?? edge.length;
    if (width > edge.length + 0.01) diagnostics.push({ severity: 'warn', line: gap.line, message: `The opening is ${formatDimension(width, units)} but the plot's ${sideName(gap.side)} side is ${formatDimension(edge.length, units)}; the whole side is open.` });
    const start = clamp(gap.at ?? (edge.length - width) / 2, 0, Math.max(0, edge.length - width));
    edge.cuts.push([start, Math.min(edge.length, start + width)]);
  }
  const pieces: BoundaryPiece[] = [];
  const lamps: { at: Point; inward: Point; line: number }[] = [];
  for (const edge of edges) {
    const point = (t: number): Point => [edge.from[0] + (edge.to[0] - edge.from[0]) * t / edge.length, edge.from[1] + (edge.to[1] - edge.from[1]) * t / edge.length];
    // The side an edge faces: its outward normal's closest compass direction.
    const side: Side = Math.abs(edge.outward[0]) > Math.abs(edge.outward[1]) ? (edge.outward[0] > 0 ? 'e' : 'w') : (edge.outward[1] > 0 ? 's' : 'n');
    const apron = [...spec.aprons].reverse().find(each => each.side === side || each.side === 'all');
    if (apron) aprons.push({ from: edge.from, to: edge.to, outward: edge.outward, reach: apron.reach, drop: apron.drop, line: apron.line });
    const finish = [...spec.walls].reverse().find(wall => wall.side === side || wall.side === 'all');
    const fence = [...spec.fences].reverse().find(each => each.side === side || each.side === 'all');
    const piece = (from: number, to: number): BoundaryPiece => ({
      from: point(from), to: point(to), inward: edge.inward, side,
      material: finish?.material ?? spec.material, color: finish ? finish.color : spec.color, fence: fence ? { height: fence.height, color: fence.color } : null,
    });
    let cursor = 0;
    const standing: [number, number][] = [];
    for (const [a, b] of [...edge.cuts].sort((p, q) => p[0] - q[0])) {
      if (a > cursor) standing.push([cursor, a]);
      cursor = Math.max(cursor, b);
    }
    if (cursor < edge.length) standing.push([cursor, edge.length]);
    for (const [a, b] of standing) pieces.push(piece(a, b));
    // Lamps: evenly along each standing stretch, none closer to an end than half the spacing.
    const lamp = [...spec.lamps].reverse().find(each => each.side === side || each.side === 'all');
    if (lamp) for (const [a, b] of standing) {
      const count = Math.max(1, Math.round((b - a) / lamp.every));
      for (let i = 0; i < count; i++) lamps.push({ at: point(a + (b - a) * (i + 0.5) / count), inward: edge.inward, line: lamp.line });
    }
  }
  return { line: spec.line, height: spec.height, thickness: spec.thickness, pieces, gates, lamps, aprons };
}

function placeBeams(document: FloorplanDocument, diagnostics: Diagnostic[]): PlacedBeam[] {
  return document.buildings.flatMap((building, index) => building.beams.flatMap((beam): PlacedBeam[] => {
    const named = (name: string) => building.extraColumns.find(column => column.name?.toLowerCase() === name.toLowerCase());
    const from = named(beam.from), to = named(beam.to);
    const missing = !from ? beam.from : !to ? beam.to : null;
    if (missing || !from || !to) { diagnostics.push({ severity: 'error', line: beam.line, message: `No column named "${missing}" in "${building.label}". Name one:  column "${missing}" X Y` }); return []; }
    if (from === to) { diagnostics.push({ severity: 'error', line: beam.line, message: 'A beam runs between two different columns.' }); return []; }
    return [{ building: index, from: [from.x, from.y], to: [to.x, to.y], line: beam.line }];
  }));
}

/** Weights in kg, rules of thumb: a slab or roof per square foot, a wall per foot of a 10ft storey. */
const FLOOR_LOAD = 65, ROOF_LOAD = 50, OUTER_WALL = 350, PARTITION = 180;
/** Tonnes a square inch of reinforced-concrete column holds, as a rule of thumb. */
const COLUMN_STRENGTH = 0.6;

/**
 * What each column holds. Every square foot of the upper slabs and the roof goes to its nearest support; the
 * walls standing on upper slabs go to their nearest columns. In masonry and wood the outside walls are supports
 * too and take their own share; in a concrete or steel frame everything comes down the columns.
 */
function columnLoads(document: FloorplanDocument, floors: readonly FloorLayout[], columns: readonly (readonly BuildingColumn[])[], diagnostics: Diagnostic[]): ColumnLoad[] {
  return columns.flatMap((standing, building) => {
    if (standing.length < 3) return [];
    const points = standing.map(column => column.at);
    const spec = document.buildings[building];
    const own = floors.filter(layout => layout.floor.building === building && layout.floor.width > 0 && layout.floor.level >= 0);
    const top = Math.max(...own.map(layout => layout.floor.level));
    const area = points.map(() => 0), weight = points.map(() => 0);
    // Bearing walls: the outside walls of the ground floor, when the walls carry.
    const ground = own.find(layout => layout.floor.level === 0);
    const bearing = ground && (spec?.construction === 'masonry' || spec?.construction === 'wood') ? ground.floor : null;
    /** Squared distance from a point to the bearing walls. */
    const toWall = (x: number, y: number): number => {
      if (!bearing) return Infinity;
      const left = bearing.at.x, top = bearing.at.y, right = left + bearing.width, bottom = top + bearing.depth;
      const dx = Math.max(left - x, 0, x - right), dy = Math.max(top - y, 0, y - bottom);
      const inside = dx || dy ? 0 : Math.min(x - left, right - x, y - top, bottom - y);
      return dx * dx + dy * dy + inside * inside;
    };
    const nearest = nearestPoint(points, spec?.columns?.span ?? 16);
    /** Puts a weight on the support nearest to a point; a wall takes it without a column noticing. */
    const carry = (x: number, y: number, kilos: number, squareFeet: number): void => {
      const { index: best, squared: near } = nearest(x, y);
      if (toWall(x, y) < near) return;
      area[best] = (area[best] ?? 0) + squareFeet;
      weight[best] = (weight[best] ?? 0) + kilos;
    };
    for (const layout of own) {
      const floor = layout.floor;
      // The slab under this floor, and the roof over the top one, a patch at a time (2ft patches on big floors).
      const slab = (floor.level > 0 ? FLOOR_LOAD : 0) + (floor.level === top ? ROOF_LOAD : 0);
      const step = floor.width * floor.depth > 5000 ? 2 : 1;
      if (slab) for (let x = 0; x < floor.width; x += step) for (let y = 0; y < floor.depth; y += step) {
        const wide = Math.min(step, floor.width - x), deep = Math.min(step, floor.depth - y);
        carry(floor.at.x + x + wide / 2, floor.at.y + y + deep / 2, slab * wide * deep, wide * deep);
      }
      // Walls standing on this floor's slab (the ground floor's stand on the ground).
      if (floor.level > 0) for (const run of layout.walls) {
        if (run.rail) continue;
        const perFoot = (run.exterior ? OUTER_WALL : PARTITION) * floor.storeyHeight / 10, middle = (run.near + run.far) / 2;
        for (const [from, to] of run.pieces) for (let along = from + 0.5; along < to; along++) {
          carry(floor.at.x + (run.horizontal ? along : middle), floor.at.y + (run.horizontal ? middle : along), perFoot, 0);
        }
      }
    }
    return standing.map(({ at, size, line, name }, i): ColumnLoad => {
      const tonnes = (weight[i] ?? 0) / 1000, holds = (size * 12) ** 2 * COLUMN_STRENGTH;
      if (tonnes > holds) diagnostics.push({ severity: 'warn', line, message: `Column ${name ? `"${name}" ` : ''}carries about ${Math.round(tonnes)} t; a ${Math.round(size * 12)}in column holds about ${Math.round(holds)} t (rule of thumb). Add a column nearby or make it bigger.` });
      return { building, at, name, size, area: area[i] ?? 0, tonnes, line };
    });
  });
}

/** Lays out every floor; the column grid comes from the base floor and is checked on every other floor. Then the site. */
export function layoutDocument(document: FloorplanDocument, diagnostics: Diagnostic[]): DocumentLayout {
  const units = document.units, dim = (feet: number): string => formatDimension(feet, units);
  // Floors come lowest first in each building, so a double-height room is placed before the floor above it.
  const drafts: FloorDraft[] = [];
  for (const floor of document.floors) {
    const belowIndex = document.floors.findIndex(other => other.building === floor.building && other.level === floor.level - 1);
    const below = drafts[belowIndex];
    const voids = below ? below.spaces.filter(placed => placed.space.rises > 0).map(placed => voidOver(placed, below.floor, floor)) : [];
    drafts.push(layoutFloor(floor, units, diagnostics, voids, document.floors.some(other => other.building === floor.building && other.level === floor.level + 1)));
  }
  for (const [index, floor] of document.floors.entries()) {
    const hasAbove = document.floors.some(other => other.building === floor.building && other.level === floor.level + 1);
    for (const placed of drafts[index]?.spaces ?? []) {
      if (placed.space.rises && !placed.space.openTop && placed.space.kind !== 'void' && !hasAbove) diagnostics.push({ severity: 'warn', line: placed.space.line, message: `"${placed.space.label}" is double height, but "${floor.label}" has no floor above it.` });
    }
  }
  // Each building has its own column grid, placed from its base floor (the ground floor unless `base` says otherwise).
  const grids = document.buildings.map((building, buildingIndex) => {
    const own = document.floors.map((floor, index) => ({ floor, index })).filter(entry => entry.floor.building === buildingIndex);
    const grid = building.columns;
    const baseIndex = (grid?.baseFloorLabel ? own.find(entry => entry.floor.label === grid.baseFloorLabel) : own.find(entry => entry.floor.level === 0) ?? own[0])?.index ?? -1;
    const base = drafts[baseIndex];
    const columns: BuildingColumn[] = [];
    let lines: GridLines | null = null;
    if (grid?.grid && base && base.floor.width > 0) {
      const stays = own.map(entry => drafts[entry.index]).filter(draft => draft !== undefined);
      const regular = regularGrid(base.floor, grid.grid, stays);
      for (const { at: [x, y], name } of regular.kept) columns.push({ at: [x + base.floor.at.x, y + base.floor.at.y], size: grid.size, line: grid.line, name });
      const left = regular.left.map(each => each.label);
      if (left.length) diagnostics.push({ severity: 'info', line: grid.line, message: `${left.length} grid column${left.length > 1 ? 's are' : ' is'} left out where ${left.length > 1 ? 'they fall' : 'it falls'} in ${[...new Set(left)].map(name => `"${name}"`).join(', ')}.` });
      resizeGridColumns(building, columns, regular, grid.grid, diagnostics, units);
      lines = { x: regular.lines.x.map(line => ({ ...line, at: line.at + base.floor.at.x })), y: regular.lines.y.map(line => ({ ...line, at: line.at + base.floor.at.y })) };
    } else {
      if (grid && base && base.floor.width > 0) for (const [x, y] of gridColumns(base.floor, base.spaces.filter(placed => !placed.space.outside && standsAlone(placed)), base.openings, grid.size, grid.span)) columns.push({ at: [x + base.floor.at.x, y + base.floor.at.y], size: grid.size, line: grid.line, name: null });
      resizeGridColumns(building, columns, null, null, diagnostics, units);
    }
    // A written column stands in for a grid column at the same spot.
    const standing = columns.filter(({ at: [x, y] }) => !building.extraColumns.some(extra => Math.hypot(extra.x - x, extra.y - y) < 0.75));
    for (const extra of building.extraColumns) standing.push({ at: [extra.x, extra.y], size: extra.size ?? grid?.size ?? 1, line: extra.line, name: extra.name });
    return { grid, baseIndex, columns: standing, lines, baseLabel: base?.floor.label ?? 'the base floor' };
  });

  for (const floor of document.floors) for (const extra of floor.roof?.extras ?? []) {
    if (floor.roof && !hasSlope(floor.roof, { x: 0, y: 0, width: floor.width, height: floor.depth }, extra.side)) {
      diagnostics.push({ severity: 'warn', line: extra.line, message: `The ${sideName(extra.side)} side of the roof over "${floor.label}" is a ${floor.roof.type === 'gable' ? 'gable end' : 'high side'}, with no slope for a ${extra.kind === 'dormer' ? 'dormer' : 'cross gable'}. Use another side or turn the ridge.` });
    }
  }
  // A room's own roof is for a wing nothing stands on.
  drafts.forEach(draft => {
    const floor = draft.floor, above = drafts.find(other => other.floor.building === floor.building && other.floor.level === floor.level + 1);
    if (!above) return;
    const upper: Rect = { x: above.floor.at.x - floor.at.x, y: above.floor.at.y - floor.at.y, width: above.floor.width, height: above.floor.depth };
    for (const placed of draft.spaces) {
      if (placed.space.roof && overlaps(placed, upper)) diagnostics.push({ severity: 'warn', line: placed.space.roof.line, message: `"${placed.space.label}" has "${above.floor.label}" over it, so its own roof would go through that floor. Put the roof on a wing with nothing above.` });
    }
  });
  const polygon = document.plot?.polygon ?? null;
  const footprintOf = (floor: Floor): Rect => ({ x: floor.at.x, y: floor.at.y, width: floor.width, height: floor.depth });
  const footprints: Rect[] = drafts.filter(draft => draft.floor.width > 0 && draft.floor.depth > 0 && draft.floor.level === 0).flatMap(footprintRects);
  if (polygon) for (const floor of document.floors) {
    // A floor that follows the plot is checked by its outline, not its bounding box.
    const inside = floor.outline
      ? floor.outline.every(([x, y]) => pointInPolygon(x + floor.at.x, y + floor.at.y, polygon) || onPolygonEdge(x + floor.at.x, y + floor.at.y, polygon))
      : insidePlot(footprintOf(floor), polygon);
    if (floor.width > 0 && floor.depth > 0 && !inside) diagnostics.push({ severity: 'warn', line: floor.line, message: `Floor "${floor.label}" extends outside the plot.` });
  }
  // Buildings stay out of the setbacks (measured from the plot's bounding box).
  const plot = document.plot;
  if (plot?.polygon && (plot.setback.n || plot.setback.e || plot.setback.s || plot.setback.w)) {
    const xs = plot.polygon.map(p => p[0]), ys = plot.polygon.map(p => p[1]);
    const inner = { x0: Math.min(...xs) + plot.setback.w, y0: Math.min(...ys) + plot.setback.n, x1: Math.max(...xs) - plot.setback.e, y1: Math.max(...ys) - plot.setback.s };
    for (const floor of document.floors) {
      if (!(floor.width > 0) || floor.level < 0) continue;
      const into: string[] = [];
      if (floor.at.y < inner.y0 - EPS) into.push(`north by ${dim(inner.y0 - floor.at.y)}`);
      if (floor.at.x + floor.width > inner.x1 + EPS) into.push(`east by ${dim(floor.at.x + floor.width - inner.x1)}`);
      if (floor.at.y + floor.depth > inner.y1 + EPS) into.push(`south by ${dim(floor.at.y + floor.depth - inner.y1)}`);
      if (floor.at.x < inner.x0 - EPS) into.push(`west by ${dim(inner.x0 - floor.at.x)}`);
      if (into.length) diagnostics.push({ severity: 'warn', line: floor.line, message: `"${floor.label}" reaches into the setback: ${into.join(', ')}.` });
    }
  }
  // Buildings must not overlap at ground level.
  document.buildings.forEach((building, a) => document.buildings.forEach((other, b) => {
    if (b <= a) return;
    const mine = document.floors.filter(f => f.building === a && f.level >= 0 && f.width > 0).map(footprintOf), theirs = document.floors.filter(f => f.building === b && f.level >= 0 && f.width > 0).map(footprintOf);
    if (mine.some(r => theirs.some(t => overlaps(r, t)))) diagnostics.push({ severity: 'error', line: other.line, message: `"${other.label}" overlaps "${building.label}". Move one of them (at X Y).` });
  }));

  const floors = drafts.map((draft, floorIndex): FloorLayout => {
    const floor = draft.floor;
    const { grid, baseIndex, columns: plotColumns, lines, baseLabel } = grids[floor.building] ?? { grid: null, baseIndex: -1, columns: [], lines: null, baseLabel: '' };
    const here = plotColumns
      .map(column => ({ ...column, at: [column.at[0] - floor.at.x, column.at[1] - floor.at.y] as const }))
      .filter(({ at: [x, y] }) => x >= -EPS && y >= -EPS && x <= floor.width + EPS && y <= floor.depth + EPS);
    const columns = here.map(column => column.at);
    const strays: string[] = [];
    // On a regular grid columns stand in rooms by design.
    if (floorIndex !== baseIndex && !grid?.grid) for (const { at: [x, y], size } of here) {
      const inWall = draft.walls.some(run => run.pieces.some(([a, b]) => inBand(x, y, { horizontal: run.horizontal, near: run.near, far: run.far, start: a, end: b } as WallBand, size / 2)));
      if (inWall) continue;
      const room = draft.spaces.find(space => x > space.clear.x && x < space.clear.x + space.clear.width && y > space.clear.y && y < space.clear.y + space.clear.height);
      if (room) strays.push(`${dim(x)}, ${dim(y)} in "${room.space.label}"`);
    }
    if (strays.length) diagnostics.push({ severity: 'warn', line: floor.line, message: `${strays.length} building column${strays.length > 1 ? 's stand' : ' stands'} inside rooms on "${floor.label}" (${strays.slice(0, 2).join('; ')}${strays.length > 2 ? '; …' : ''}). Line its walls up with "${baseLabel}".` });
    if (grid) for (const opening of draft.openings) {
      // A glass-clad floor is a curtain wall: its mullions take the columns behind the glass.
      if (opening.opening.type === 'open' || opening.opening.type === 'glass' || (opening.opening.type === 'window' && floor.cladding === 'glass')) continue;
      const hit = here.some(({ at: [x, y], size }) => {
        const along = opening.band.horizontal ? x : y, across = opening.band.horizontal ? y : x;
        return along > opening.start - size / 2 + 1e-6 && along < opening.end + size / 2 - 1e-6 && across >= opening.band.near - size / 2 && across <= opening.band.far + size / 2;
      });
      if (hit) diagnostics.push({ severity: 'warn', line: opening.opening.line, message: `A building column lands in this ${opening.opening.type}. Move it (at …) or change the column span.` });
    }
    const gridLines = lines ? { x: lines.x.map(line => ({ ...line, at: line.at - floor.at.x })), y: lines.y.map(line => ({ ...line, at: line.at - floor.at.y })) } : null;
    return { ...draft, columns, columnSizes: here.map(column => column.size), gridLines, issues: [] };
  });

  // The site: features flow into the plot around the building.
  const site: PlacedSiteItem[] = [];
  const xs = polygon?.map(p => p[0]) ?? footprints.flatMap(r => [r.x, r.x + r.width]);
  const ys = polygon?.map(p => p[1]) ?? footprints.flatMap(r => [r.y, r.y + r.height]);
  const plotBounds: Rect = { x: Math.min(0, ...xs), y: Math.min(0, ...ys), width: Math.max(0, ...xs) - Math.min(0, ...xs), height: Math.max(0, ...ys) - Math.min(0, ...ys) };
  // Positions on the plot count from its own corners.
  const onPlot: Rect = { x: 0, y: 0, width: plotBounds.x + plotBounds.width, height: plotBounds.y + plotBounds.height };
  const taken: Rect[] = [...footprints];
  for (const item of [...document.site.filter(s => s.at), ...document.site.filter(s => !s.at)]) {
    let rect: Rect;
    if (item.at) {
      rect = pinnedRect(item.at, item.width, item.depth, onPlot);
      // Planting may stand on other site features (a tree on the lawn).
      const clash = SITS_ON_OTHERS.has(item.feature.keyword) ? undefined : taken.find(other => overlaps(other, rect));
      if (clash) diagnostics.push({ severity: 'warn', line: item.line, message: `${item.label} overlaps ${footprints.includes(clash) ? 'the building' : 'another site feature'}.` });
    } else {
      const result = fit(item.width, item.depth, plotBounds, taken, true);
      if (!result.fits) { diagnostics.push({ severity: 'error', line: item.line, message: `${item.label} (${sizeText(item.width, units)} × ${sizeText(item.depth, units)}) does not fit on the plot around the building.` }); continue; }
      rect = result.rect;
    }
    if (polygon && !insidePlot(rect, polygon)) diagnostics.push({ severity: 'warn', line: item.line, message: `${item.label} extends outside the plot.` });
    taken.push(rect);
    const parentIndex = site.length;
    site.push({ item, rect, area: onPlot, items: item.items.map(car => placeItem(car, rect, item.label, -1, diagnostics, units)), parent: null });
    // What stands on it: pinned from its corner, or the first free spot on it.
    const onIt: Rect[] = [];
    for (const child of [...item.children.filter(c => c.at), ...item.children.filter(c => !c.at)]) {
      let childRect: Rect;
      if (child.at) childRect = pinnedRect(child.at, child.width, child.depth, rect);
      else {
        const result = fit(child.width, child.depth, rect, onIt.filter(other => !SITS_ON_OTHERS.has(child.feature.keyword)));
        if (!result.fits) { diagnostics.push({ severity: 'error', line: child.line, message: `${child.label} (${sizeText(child.width, units)} × ${sizeText(child.depth, units)}) does not fit on ${item.label} (${dim(rect.width)} × ${dim(rect.height)}).` }); continue; }
        childRect = result.rect;
      }
      if (!contains(rect, childRect)) {
        const fits = childRect.width <= rect.width + 0.05 && childRect.height <= rect.height + 0.05;
        diagnostics.push({ severity: 'warn', line: child.line, message: fits ? `${child.label} is written past the edge of ${item.label}; it is kept on it.` : `${child.label} is bigger than ${item.label}.` });
        if (fits) childRect = { ...childRect, x: clamp(childRect.x, rect.x, rect.x + rect.width - childRect.width), y: clamp(childRect.y, rect.y, rect.y + rect.height - childRect.height) };
      }
      onIt.push(childRect);
      site.push({ item: child, rect: childRect, area: rect, items: [], parent: parentIndex });
    }
  }
  // Posts: building columns outside its ground floor, up to the underside of the lowest floor over them.
  const posts: Post[] = [];
  grids.forEach((entry, buildingIndex) => {
    const own = floors.map((layout, index) => ({ layout, index })).filter(({ layout }) => layout.floor.building === buildingIndex && layout.floor.width > 0);
    const covers = (layout: FloorLayout, x: number, y: number): boolean => footprintRects(layout).some(r => x > r.x + EPS && x < r.x + r.width - EPS && y > r.y + EPS && y < r.y + r.height - EPS);
    const ground = own.filter(({ layout }) => layout.floor.level === 0);
    for (const { at: [x, y], size, line } of entry.columns) {
      if (ground.some(({ layout }) => covers(layout, x, y))) continue;
      const over = own.filter(({ layout }) => layout.floor.level > 0 && covers(layout, x, y)).sort((a, b) => a.layout.floor.level - b.layout.floor.level)[0];
      posts.push({ building: buildingIndex, x, y, size, carries: over?.index ?? -1, line });
    }
  });
  const beams = placeBeams(document, diagnostics);
  const loads = columnLoads(document, floors, grids.map(entry => entry.columns), diagnostics);
  const issues = checkStructure(document, floors, diagnostics, units, grids.map(entry => entry.columns.map(column => column.at)), beams);
  return { beams, loads, floors: floors.map((layout, index) => ({ ...layout, issues: issues[index] ?? [] })), posts, site, boundary: boundaryOf(document, diagnostics, units) };
}
