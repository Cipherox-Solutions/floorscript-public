import type { Point, Side } from './model.ts';
import type { Rect } from './layout.ts';

export type StairType = 'straight' | 'l' | 'u' | 'spiral' | 'escalator' | 'ramp';
/** What the steps are made of. */
export const STAIR_MATERIALS = ['wood', 'iron', 'concrete', 'stone', 'marble', 'glass'] as const;
export type StairMaterial = (typeof STAIR_MATERIALS)[number];
export const STAIR_TYPES: readonly StairType[] = ['straight', 'l', 'u', 'spiral', 'escalator', 'ramp'];
/** Who a ramp is for: it sets the steepest slope allowed. */
export const RAMP_USERS = ['people', 'cars'] as const;
export type RampUsers = (typeof RAMP_USERS)[number];

/** Escalators (KONE / TK Elevator planning guides): 30° incline, 400 mm steps, 2–4 level steps plus the landing plate at each end, 600–1000 mm steps ≈ 4–5½ ft overall. */
export const ESCALATOR_INCLINE = Math.PI / 6;
export const ESCALATOR_STEP = 0.4 / 0.3048;
export const ESCALATOR_FLAT = 8;
export const ESCALATOR_MIN_WIDTH = 4;
/** Depth of the truss under the steps (about 1 m). */
export const ESCALATOR_TRUSS = 3.5;

/**
 * Ramps. People (ADA): at most 1:12, a 5ft level landing at each end and after every 30″ of rise, at least 3ft wide.
 * Cars (IStructE car-park guide): at most 1:6, one lane at least 10ft wide; steeper than 1:8, an 8ft transition at
 * half the slope at each end keeps bumpers off the floor.
 */
export const RAMP_MAX_SLOPE: Readonly<Record<RampUsers, number>> = { people: 1 / 12, cars: 1 / 6 };
export const RAMP_MIN_WIDTH: Readonly<Record<RampUsers, number>> = { people: 3, cars: 10 };
export const RAMP_LEVEL = 5;
export const RAMP_PEOPLE_RISE = 2.5;
export const RAMP_CAR_GENTLE = 1 / 8;
export const RAMP_TRANSITION = 8;

/** Rules of thumb (IRC-style): risers at most 7¾″, treads at least 10″, flights at least 3′ wide, spirals at least 5′ across. */
export const MAX_RISER = 7.75 / 12;
export const MIN_TREAD = 10 / 12;
export const MIN_WIDTH = 3;
export const MIN_SPIRAL_DIAMETER = 5;

export interface Tread {
  /** Floor coordinates: four corners, or a wedge (three points) on a spiral. */
  readonly outline: readonly Point[];
  /** 1-based step number: its top is index × riser height. */
  readonly index: number;
}

/** How a stair is laid out beyond its type. */
export interface StairOptions {
  /** An L stair turns near the top (end) or right at the start. */
  readonly turn: 'start' | 'end';
  /** Which way it turns going up. */
  readonly hand: 'left' | 'right';
  /** Rest landings part way up a straight flight. */
  readonly landings: number;
  /** Ends of a straight stair that turn 90° on wedge steps. */
  readonly curve: 'start' | 'end' | 'both' | null;
  /** Wedge steps in each quarter turn: 2 splits the corner on its diagonal into two triangles. */
  readonly winders: 2 | 3 | 4;
  /** Who a ramp is for. */
  readonly users: RampUsers;
}
export const DEFAULT_STAIR_OPTIONS: StairOptions = { turn: 'end', hand: 'right', landings: 0, curve: null, winders: 3, users: 'people' };

/** A sloped stretch of a ramp: outline[0..1] is its low edge at h0, outline[2..3] its high edge at h1. */
export interface Incline { readonly outline: readonly Point[]; readonly h0: number; readonly h1: number; readonly run: number }

/** One long side of a flight: where a balustrade can stand, with the step heights at its ends. */
export interface FlightEdge { readonly from: Point; readonly to: Point; readonly h0: number; readonly h1: number }

export interface StairPlan {
  readonly type: StairType;
  readonly risers: number;
  readonly riserHeight: number;
  readonly treadDepth: number;
  readonly treads: readonly Tread[];
  readonly landings: readonly { readonly outline: readonly Point[]; readonly height: number }[];
  /** The walking line, start to top, for the arrow. */
  readonly path: readonly Point[];
  readonly spiral: { readonly cx: number; readonly cy: number; readonly radius: number } | null;
  /** Run the treads need, and the run the shape gives them. */
  readonly needed: number;
  readonly available: number;
  /** The narrowest flight. */
  readonly width: number;
  /** Both long sides of every flight. */
  readonly edges: readonly FlightEdge[];
  /** A ramp's sloped stretches, bottom first; a stair has none. */
  readonly inclines: readonly Incline[];
}

/** Steepest rise per foot of run over a ramp's inclines; 0 for a stair. */
export const steepestSlope = (plan: StairPlan): number => Math.max(0, ...plan.inclines.map(incline => (incline.h1 - incline.h0) / Math.max(1e-6, incline.run)));

/**
 * The stair in its own frame: u across (from the left hand going up), v along the climb.
 * `toFloor` turns that frame into floor coordinates for the direction of travel.
 */
function frame(clear: Rect, up: Side): { across: number; along: number; toFloor: (u: number, v: number) => Point } {
  const { x, y, width, height } = clear;
  switch (up) {
    case 'n': return { across: width, along: height, toFloor: (u, v) => [x + u, y + height - v] };
    case 's': return { across: width, along: height, toFloor: (u, v) => [x + width - u, y + v] };
    case 'e': return { across: height, along: width, toFloor: (u, v) => [x + v, y + u] };
    case 'w': return { across: height, along: width, toFloor: (u, v) => [x + width - v, y + height - u] };
  }
}

/** Thickness of a flight below its steps: what headroom under a stair loses. */
export const SOFFIT = 0.6;

const boundsOf = (outline: readonly Point[]): Rect => {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
};

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** An incline in strips about a foot long, each at the height of its low end. */
const inclineStrips = (incline: Incline): { bounds: Rect; top: number }[] => {
  const [p0, p1, p2, p3] = incline.outline;
  if (!p0 || !p1 || !p2 || !p3) return [];
  const count = Math.max(1, Math.ceil(incline.run));
  return Array.from({ length: count }, (_, i) => ({
    bounds: boundsOf([lerp(p0, p3, i / count), lerp(p1, p2, i / count), lerp(p1, p2, (i + 1) / count), lerp(p0, p3, (i + 1) / count)]),
    top: incline.h0 + (incline.h1 - incline.h0) * i / count,
  }));
};

/** Every step, landing and stretch of ramp with the height of its top. */
export const stairSurfaces = (plan: StairPlan): { bounds: Rect; top: number }[] => [
  ...plan.treads.map(tread => ({ bounds: boundsOf(tread.outline), top: tread.index * plan.riserHeight })),
  ...plan.landings.map(landing => ({ bounds: boundsOf(landing.outline), top: landing.height })),
  ...plan.inclines.flatMap(inclineStrips),
];

/** Clear height under the stair over an area: the lowest underside above it (Infinity where no step is above). */
export function headroomUnder(plan: StairPlan, area: Rect): number {
  const over = stairSurfaces(plan).filter(({ bounds }) => bounds.x < area.x + area.width - 0.05 && area.x < bounds.x + bounds.width - 0.05 && bounds.y < area.y + area.height - 0.05 && area.y < bounds.y + bounds.height - 0.05);
  return over.length ? Math.max(0, Math.min(...over.map(({ top }) => top - SOFFIT))) : Infinity;
}

/** The part under the stair with at least `height` of headroom, as one rectangle; null when there is none. */
export function highPartUnder(plan: StairPlan, height: number): Rect | null {
  const high = stairSurfaces(plan).filter(({ top }) => top - SOFFIT >= height).map(({ bounds }) => bounds);
  if (!high.length) return null;
  const x = Math.min(...high.map(b => b.x)), y = Math.min(...high.map(b => b.y));
  return { x, y, width: Math.max(...high.map(b => b.x + b.width)) - x, height: Math.max(...high.map(b => b.y + b.height)) - y };
}

/** A straight ramp up the frame: level ends, inclines and (for people) rest landings, each over the full width. */
function rampPlan(A: number, B: number, toFloor: (u: number, v: number) => Point, rise: number, users: RampUsers): StairPlan {
  const level = Math.min(RAMP_LEVEL, B / 6), middle = B - 2 * level;
  /** Stretches along the ramp, bottom to top: their length and the rise over them (0: level). */
  const stretches: { length: number; rise: number }[] = [];
  let needed: number;
  if (users === 'people') {
    const runs = Math.max(1, Math.ceil(rise / RAMP_PEOPLE_RISE - 1e-6)), rests = runs - 1;
    const rest = rests ? Math.min(RAMP_LEVEL, middle / (2 * rests)) : 0, run = (middle - rests * rest) / runs;
    for (let i = 0; i < runs; i++) {
      if (i) stretches.push({ length: rest, rise: 0 });
      stretches.push({ length: run, rise: rise / runs });
    }
    needed = rise / RAMP_MAX_SLOPE.people + (2 + rests) * RAMP_LEVEL;
  } else {
    // Steeper than 1:8, a transition at half the slope at each end: rise = slope × (middle − transition).
    const transition = rise / middle > RAMP_CAR_GENTLE && middle > 3 * RAMP_TRANSITION ? RAMP_TRANSITION : 0;
    const slope = rise / (middle - transition);
    if (transition) stretches.push({ length: transition, rise: slope * transition / 2 }, { length: middle - 2 * transition, rise: slope * (middle - 2 * transition) }, { length: transition, rise: slope * transition / 2 });
    else stretches.push({ length: middle, rise });
    needed = rise / RAMP_MAX_SLOPE.cars + RAMP_TRANSITION + 2 * RAMP_LEVEL;
  }
  const box = (v0: number, v1: number): Point[] => [toFloor(0, v0), toFloor(A, v0), toFloor(A, v1), toFloor(0, v1)];
  const landings: { outline: Point[]; height: number }[] = [], inclines: Incline[] = [], edges: FlightEdge[] = [];
  let v = 0, height = 0;
  for (const stretch of [{ length: level, rise: 0 }, ...stretches, { length: level, rise: 0 }]) {
    // Snapped, so the top landing meets the floor above exactly.
    const top = Math.abs(height + stretch.rise - rise) < 1e-6 ? rise : height + stretch.rise;
    if (stretch.rise) inclines.push({ outline: box(v, v + stretch.length), h0: height, h1: top, run: stretch.length });
    else landings.push({ outline: box(v, v + stretch.length), height });
    // The level end on the floor drops nowhere: no rail, so it can be entered from the side.
    if (top > 0) for (const u of [0, A]) edges.push({ from: toFloor(u, v), to: toFloor(u, v + stretch.length), h0: height, h1: top });
    v += stretch.length;
    height = top;
  }
  return {
    type: 'ramp', risers: 0, riserHeight: 0, treadDepth: 0, treads: [], landings, inclines, edges,
    path: [toFloor(A / 2, Math.min(0.4, B * 0.08)), toFloor(A / 2, B - Math.min(0.4, B * 0.08))], spiral: null, needed, available: B, width: A,
  };
}

export function stairPlan(clear: Rect, up: Side, type: StairType, storeyHeight: number, steps: number | null, options: StairOptions = DEFAULT_STAIR_OPTIONS): StairPlan {
  const { across: A, along: B, toFloor: rightHanded } = frame(clear, up);
  // A left-handed stair is the right-handed one mirrored across its width.
  const toFloor = options.hand === 'left' ? (u: number, v: number): Point => rightHanded(A - u, v) : rightHanded;
  const edges: FlightEdge[] = [];
  /** The two long sides of a flight running along v (u0..u1 across) or along u (v0..v1 across). */
  const flightEdges = (alongV: boolean, a0: number, a1: number, c0: number, c1: number, firstStep: number, lastStep: number, riser: number): void => {
    const h0 = (firstStep - 1) * riser, h1 = lastStep * riser;
    for (const c of [c0, c1]) edges.push(alongV ? { from: toFloor(c, a0), to: toFloor(c, a1), h0, h1 } : { from: toFloor(a0, c), to: toFloor(a1, c), h0, h1 });
  };
  const risers = steps ?? Math.max(2, Math.ceil(storeyHeight / MAX_RISER - 1e-6));
  const riserHeight = storeyHeight / risers;
  const treadCount = risers - 1;
  const box = (u0: number, v0: number, u1: number, v1: number): Point[] => [toFloor(u0, v0), toFloor(u1, v0), toFloor(u1, v1), toFloor(u0, v1)];
  const treads: Tread[] = [];
  const landings: { outline: Point[]; height: number }[] = [];
  /** n treads from (u0..u1) stepping along v from v0 by +depth or -depth, numbered from first. */
  const flightAlongV = (u0: number, u1: number, v0: number, length: number, n: number, first: number, direction: 1 | -1): void => {
    const depth = length / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const a = v0 + direction * i * depth, b = v0 + direction * (i + 1) * depth;
      treads.push({ outline: box(u0, Math.min(a, b), u1, Math.max(a, b)), index: first + i });
    }
  };

  if (type === 'escalator') {
    // The incline's length follows the climb; extra length is level floor at both ends, a short space squeezes it steeper.
    const incline = storeyHeight / Math.tan(ESCALATOR_INCLINE);
    const run = Math.max(0, Math.min(incline, B - 2 * Math.min(ESCALATOR_FLAT, B / 4))), flat = (B - run) / 2;
    const climbing = steps ?? Math.max(2, Math.round(incline / ESCALATOR_STEP));
    const rise = storeyHeight / climbing;
    landings.push({ outline: box(0, 0, A, flat), height: 0 });
    flightAlongV(0, A, flat, run, climbing - 1, 1, 1);
    landings.push({ outline: box(0, B - flat, A, B), height: storeyHeight });
    flightEdges(true, 0, flat, 0, A, 1, 0, rise);
    flightEdges(true, flat, B - flat, 0, A, 1, climbing, rise);
    flightEdges(true, B - flat, B, 0, A, climbing + 1, climbing, rise);
    return {
      type, risers: climbing, riserHeight: rise, treadDepth: run / Math.max(1, climbing - 1), treads, landings,
      path: [toFloor(A / 2, 0.4), toFloor(A / 2, B - 0.4)], spiral: null, needed: incline + 2 * ESCALATOR_FLAT, available: B, width: A, edges, inclines: [],
    };
  }

  if (type === 'ramp') return rampPlan(A, B, toFloor, storeyHeight, options.users);

  if (type === 'spiral') {
    const radius = Math.min(A, B) / 2, [cx, cy] = toFloor(A / 2, B / 2);
    const turn = Math.min(Math.PI / 6, (Math.PI * 11 / 6) / Math.max(1, treadCount));
    const start = Math.atan2(toFloor(A / 2, 0)[1] - cy, toFloor(A / 2, 0)[0] - cx);
    for (let i = 0; i < treadCount; i++) {
      const a0 = start + i * turn, a1 = start + (i + 1) * turn;
      treads.push({ outline: [[cx, cy], [cx + radius * Math.cos(a0), cy + radius * Math.sin(a0)], [cx + radius * Math.cos(a1), cy + radius * Math.sin(a1)]], index: i + 1 });
    }
    const walk = radius * 0.6;
    const path: Point[] = Array.from({ length: treadCount + 1 }, (_, i) => [cx + walk * Math.cos(start + i * turn), cy + walk * Math.sin(start + i * turn)] as const);
    // On a spiral the walking line, 2/3 out, needs the tread depth.
    const available = walk * turn * treadCount;
    return { type, risers, riserHeight, treadDepth: walk * turn, treads, landings, path, spiral: { cx, cy, radius }, needed: treadCount * MIN_TREAD, available, width: radius, edges, inclines: [] };
  }

  if (type === 'l' && options.turn === 'start') {
    // Turns at the bottom: a short flight across from the side, a landing in the corner, the long flight up.
    const width = Math.min(Math.max(MIN_WIDTH, Math.min(A, B) * 0.4), Math.min(A, B));
    const run1 = Math.max(0, A - width), run2 = Math.max(0, B - width);
    const n1 = Math.max(1, Math.round(treadCount * run1 / Math.max(1e-6, run1 + run2))), n2 = treadCount - n1;
    const depth1 = run1 / Math.max(1, n1);
    for (let i = 0; i < n1; i++) treads.push({ outline: box(A - (i + 1) * depth1, 0, A - i * depth1, width), index: i + 1 });
    landings.push({ outline: box(0, 0, width, width), height: (n1 + 1) * riserHeight });
    flightAlongV(0, width, width, run2, n2, n1 + 2, 1);
    flightEdges(false, A, width, 0, width, 1, n1, riserHeight);
    flightEdges(true, width, B, 0, width, n1 + 2, treadCount + 1, riserHeight);
    const path: Point[] = [toFloor(A - 0.3, width / 2), toFloor(width / 2, width / 2), toFloor(width / 2, B - 0.3)];
    return { type, risers, riserHeight, treadDepth: Math.min(depth1, run2 / Math.max(1, n2)), treads, landings, path, spiral: null, needed: (treadCount - 1) * MIN_TREAD, available: run1 + run2, width, edges, inclines: [] };
  }

  if (type === 'l') {
    const width = Math.min(Math.max(MIN_WIDTH, Math.min(A, B) * 0.4), Math.min(A, B));
    const run1 = Math.max(0, B - width), run2 = Math.max(0, A - width);
    const n1 = Math.max(1, Math.round(treadCount * run1 / Math.max(1e-6, run1 + run2))), n2 = treadCount - n1;
    flightAlongV(0, width, 0, run1, n1, 1, 1);
    landings.push({ outline: box(0, B - width, width, B), height: (n1 + 1) * riserHeight });
    const depth = run2 / Math.max(1, n2);
    for (let i = 0; i < n2; i++) treads.push({ outline: box(width + i * depth, B - width, width + (i + 1) * depth, B), index: n1 + 2 + i });
    const path: Point[] = [toFloor(width / 2, 0.3), toFloor(width / 2, B - width / 2), toFloor(A - 0.3, B - width / 2)];
    flightEdges(true, 0, run1, 0, width, 1, n1, riserHeight);
    flightEdges(false, width, A, B - width, B, n1 + 2, treadCount + 1, riserHeight);
    return { type, risers, riserHeight, treadDepth: Math.min(run1 / Math.max(1, n1), depth || Infinity), treads, landings, path, spiral: null, needed: (treadCount - 1) * MIN_TREAD, available: run1 + run2, width, edges, inclines: [] };
  }

  if (type === 'u') {
    const width = A / 2, landingDepth = Math.min(width, B / 2), run = Math.max(0, B - landingDepth);
    const n1 = Math.ceil(treadCount / 2), n2 = treadCount - n1;
    flightAlongV(0, width, 0, run, n1, 1, 1);
    landings.push({ outline: box(0, run, A, B), height: (n1 + 1) * riserHeight });
    flightAlongV(width, A, run, run, n2, n1 + 2, -1);
    const path: Point[] = [toFloor(width / 2, 0.3), toFloor(width / 2, run + landingDepth / 2), toFloor(A - width / 2, run + landingDepth / 2), toFloor(A - width / 2, 0.3)];
    flightEdges(true, 0, run, 0, width, 1, n1, riserHeight);
    flightEdges(true, run, 0, width, A, n1 + 2, treadCount + 1, riserHeight);
    return { type, risers, riserHeight, treadDepth: run / Math.max(1, n1), treads, landings, path, spiral: null, needed: (treadCount - 1) * MIN_TREAD, available: 2 * run, width, edges, inclines: [] };
  }

  if (options.curve) {
    // Curved ends: wedge steps fan out from the inner corner of a square as wide as the stair.
    const square = Math.min(A, B / 2), atStart = options.curve !== 'end', atEnd = options.curve !== 'start';
    const winders = options.winders;
    const curves = Number(atStart) + Number(atEnd), straight = Math.max(1, treadCount - curves * winders), run = Math.max(0, B - curves * square);
    const quarter = Math.PI / 2, corner = Math.atan2(A, square);
    /** The wedge between angles a and b round the pivot, out to the square's two far sides. */
    const wedge = (pivot: readonly [number, number], outer: (angle: number) => readonly [number, number], farCorner: readonly [number, number], a: number, b: number): Point[] =>
      [pivot, outer(a), ...(a < corner - 1e-6 && b > corner + 1e-6 ? [farCorner] : []), outer(b)].map(([u, v]) => toFloor(u, v));
    let step = 1;
    if (atStart) {
      // Entered from the side, turning into the climb: pivot where the entry side meets the flight.
      const outer = (angle: number): readonly [number, number] => (angle <= corner ? [A - square * Math.tan(angle), 0] : [0, square - A / Math.tan(angle)]);
      for (let i = 0; i < winders; i++) treads.push({ outline: wedge([A, square], outer, [0, 0], quarter * i / winders, quarter * (i + 1) / winders), index: step++ });
    }
    const from = atStart ? square : 0;
    flightAlongV(0, A, from, run, straight, step, 1);
    flightEdges(true, from, from + run, 0, A, step, step + straight - 1, riserHeight);
    step += straight;
    if (atEnd) {
      const low = B - square, turnCorner = Math.atan2(square, A);
      const outer = (angle: number): readonly [number, number] => (angle <= turnCorner ? [0, low + A * Math.tan(angle)] : [A - square / Math.tan(angle), B]);
      for (let i = 0; i < winders; i++) {
        const a = quarter * i / winders, b = quarter * (i + 1) / winders;
        treads.push({ outline: [[A, low] as const, outer(a), ...(a < turnCorner - 1e-6 && b > turnCorner + 1e-6 ? [[0, B] as const] : []), outer(b)].map(([u, v]) => toFloor(u, v)), index: step++ });
      }
    }
    const path: Point[] = [
      ...(atStart ? [toFloor(A - 0.3, square / 2), toFloor(A / 2 + square * 0.12, square * 0.68), toFloor(A / 2, square)] : [toFloor(A / 2, 0.3)]),
      ...(atEnd ? [toFloor(A / 2, B - square), toFloor(A / 2 + square * 0.12, B - square * 0.68), toFloor(A - 0.3, B - square / 2)] : [toFloor(A / 2, B - 0.3)]),
    ];
    return {
      type, risers, riserHeight, treadDepth: run / straight, treads, landings, path, spiral: null,
      needed: straight * MIN_TREAD + curves * Math.max(square, MIN_WIDTH), available: B, width: A, edges, inclines: [],
    };
  }

  // Straight, with rest landings part way up when asked: flights of equal steps between them.
  const rests = Math.max(0, Math.min(options.landings, Math.floor(treadCount / 3)));
  const landingDepth = rests ? Math.min(Math.max(A, MIN_WIDTH), 4) : 0;
  const flights = rests + 1, perFlight = Math.floor(treadCount / flights), extra = treadCount - perFlight * flights;
  const runEach = Math.max(0, B - rests * landingDepth) / flights;
  let v = 0, step = 1;
  for (let f = 0; f < flights; f++) {
    const n = perFlight + (f < extra ? 1 : 0), length = runEach * n / Math.max(1, treadCount / flights);
    flightAlongV(0, A, v, length, n, step, 1);
    flightEdges(true, v, v + length, 0, A, step, step + n - 1, riserHeight);
    v += length;
    step += n;
    if (f < rests) {
      landings.push({ outline: box(0, v, A, v + landingDepth), height: step * riserHeight });
      v += landingDepth;
      step += 1;
    }
  }
  return {
    type, risers, riserHeight, treadDepth: runEach / Math.max(1, perFlight), treads, landings,
    path: [toFloor(A / 2, Math.min(0.4, B * 0.08)), toFloor(A / 2, B - Math.min(0.4, B * 0.08))], spiral: null,
    needed: (treadCount - rests) * MIN_TREAD + rests * landingDepth, available: B, width: A, edges, inclines: [],
  };
}
