/**
 * The 3D shapes of furniture and fixtures, as parts in the item's own frame: width along x, depth along z with
 * the back at z = 0, height up y. `scene.ts` turns each part into a mesh.
 */
import type { PlacedItem } from '../engine/layout.ts';

export interface Part {
  x0: number; z0: number; x1: number; z1: number; y0: number; y1: number; color: number; opacity?: number;
  /** An ellipse in plan instead of a rectangle (an upright cylinder). */
  round?: boolean;
  /** Rounded edges, by this radius. */
  soft?: number;
  /** A disc or wheel lying along that axis: facing the front (z) or the side (x). */
  disc?: 'x' | 'z';
  /** A hollow bowl, open at the top. */
  bowl?: boolean;
  /** An ellipsoid. */
  ball?: boolean;
}

export const COLORS = {
  ceramic: 0xf6f6f4, chrome: 0xc9ccd0, wood: 0xb58a5c, darkWood: 0x6e4f33, linen: 0xbcb2a3, fabric: 0xe8e4dd, white: 0xf2efe9,
  dark: 0x35383c, black: 0x1b1c1e, stone: 0xdcd6cc, mirror: 0xa9c4d2, leaf: 0x4f7d45, lightLeaf: 0x6d9a54, terracotta: 0xb5694a,
  water: 0x7fc4de, glow: 0xffe9b0, navy: 0x2f3646, steelDark: 0x6b6e73,
} as const;

type Extra = Partial<Omit<Part, 'x0' | 'z0' | 'x1' | 'z1' | 'y0' | 'y1' | 'color'>>;
const p = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number, extra: Extra = {}): Part => ({ x0, z0, x1, z1, y0, y1, color, ...extra });
const soft = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number, radius = 0.12): Part => p(x0, z0, x1, z1, y0, y1, color, { soft: radius });
/** An upright cylinder by its centre and radius. */
const post = (x: number, z: number, radius: number, y0: number, y1: number, color: number): Part => p(x - radius, z - radius, x + radius, z + radius, y0, y1, color, { round: true });
const corners = (x0: number, z0: number, x1: number, z1: number, size: number): readonly [number, number][] => [[x0, z0], [x1 - size, z0], [x0, z1 - size], [x1 - size, z1 - size]];
const legs = (w: number, d: number, top: number, color: number, size = 0.14, inset = 0.12): Part[] => corners(inset, inset, w - inset, d - inset, size).map(([x, z]) => p(x, z, x + size, z + size, 0, top, color, { soft: 0.04 }));
const count = (length: number, each: number): number => Math.max(1, Math.round(length / each));

/** A mixer tap standing at (x, z): a stem, and a spout reaching forward. */
const tap = (x: number, z: number, top: number): Part[] => [post(x, z, 0.06, top, top + 0.55, COLORS.chrome), soft(x - 0.045, z, x + 0.045, z + 0.45, top + 0.48, top + 0.57, COLORS.chrome, 0.04), p(x + 0.05, z - 0.03, x + 0.2, z + 0.03, top + 0.4, top + 0.46, COLORS.chrome)];

/** A basin bowl with its drain. */
const bowl = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): Part[] => [p(x0, z0, x1, z1, y0, y1, COLORS.ceramic, { bowl: true }), post((x0 + x1) / 2, (z0 + z1) / 2, 0.07, y0 + (y1 - y0) * 0.22, y0 + (y1 - y0) * 0.26, COLORS.chrome)];

type MirrorStyle = 'framed' | 'backlit' | 'round';
/** A mirror on the wall over a basin, from `low` up. */
function mirrorOver(x0: number, x1: number, low: number, style: MirrorStyle): Part[] {
  const high = low + 2.6, mid = (x0 + x1) / 2;
  if (style === 'round') {
    const size = Math.min(x1 - x0, 2.4);
    return [p(mid - size / 2, 0, mid + size / 2, 0.08, low, low + size, COLORS.dark, { disc: 'z' }), p(mid - size / 2 + 0.1, 0.06, mid + size / 2 - 0.1, 0.1, low + 0.1, low + size - 0.1, COLORS.mirror, { disc: 'z' })];
  }
  if (style === 'backlit') return [p(x0 + 0.05, 0, x1 - 0.05, 0.05, low - 0.08, high + 0.08, COLORS.glow), soft(x0 + 0.14, 0.05, x1 - 0.14, 0.14, low, high, COLORS.mirror, 0.03)];
  return [soft(x0, 0, x1, 0.1, low, high, COLORS.wood, 0.04), p(x0 + 0.12, 0.09, x1 - 0.12, 0.12, low + 0.12, high - 0.12, COLORS.mirror), soft(x0 - 0.02, 0, x1 + 0.02, 0.35, low - 0.32, low - 0.24, COLORS.wood, 0.03)];
}

function basin(style: string | null, w: number, d: number, h: number, setIn: boolean): Part[] {
  if (setIn) return [...bowl(w * 0.08, d * 0.22, w * 0.92, d * 0.95, h - 0.2, h + 0.06), ...tap(w / 2, d * 0.13, h)];
  const stand = style === 'wall' ? [soft(w * 0.28, 0, w * 0.72, d * 0.45, h - 1, h - 0.45, COLORS.ceramic, 0.18), post(w / 2, d * 0.25, 0.08, h - 1.7, h - 1, COLORS.chrome)]
    : style === 'counter' ? [soft(-0.05, 0, w + 0.05, d * 0.96, h - 0.75, h - 0.55, COLORS.wood, 0.04), p(0.08, 0, 0.16, d * 0.6, h - 1.4, h - 0.75, COLORS.dark), p(w - 0.16, 0, w - 0.08, d * 0.6, h - 1.4, h - 0.75, COLORS.dark)]
      : [p(w * 0.36, d * 0.12, w * 0.64, d * 0.55, 0, 0.25, COLORS.ceramic, { round: true }), p(w * 0.4, d * 0.18, w * 0.6, d * 0.48, 0.2, h - 0.55, COLORS.ceramic, { round: true })];
  // The deck behind the bowl holds the tap.
  const top = style === 'counter' ? [...bowl(w * 0.08, d * 0.2, w * 0.92, d * 0.98, h - 0.55, h)] : [soft(0, 0, w, d * 0.3, h - 0.3, h, COLORS.ceramic, 0.08), ...bowl(0, d * 0.18, w, d, h - 0.55, h)];
  return [...stand, ...top, ...tap(w / 2, d * 0.1, style === 'counter' ? h - 0.55 : h), ...(style === 'plain' ? [] : mirrorOver(w * 0.04, w * 0.96, h + 1, style === 'counter' ? 'round' : 'framed'))];
}

function vanity(style: string | null, w: number, d: number, h: number): Part[] {
  const floating = style === 'backlit', low = floating ? 0.9 : 0.3, top = h - 0.2, double = w >= 4.2;
  const parts: Part[] = [soft(0, 0, w, d - 0.08, low, top, COLORS.darkWood, 0.04), soft(-0.06, 0, w + 0.06, d + 0.04, top, h - 0.04, COLORS.stone, 0.04), p(-0.06, 0, w + 0.06, 0.08, h - 0.04, h + 0.3, COLORS.stone)];
  if (!floating) parts.push(p(0.1, 0, w - 0.1, d - 0.3, 0, low, COLORS.black));
  // Doors in pairs with a pull each, and a drawer between two basins.
  const doors = count(w, 1.4);
  for (let i = 0; i < doors; i++) {
    const a = i * w / doors, b = (i + 1) * w / doors, pull = i % 2 ? a + 0.16 : b - 0.16;
    parts.push(soft(a + 0.03, d - 0.08, b - 0.03, d, low + 0.04, top - 0.04, COLORS.darkWood, 0.02), soft(pull - 0.025, d, pull + 0.025, d + 0.08, (low + top) / 2 - 0.25, (low + top) / 2 + 0.25, COLORS.chrome, 0.02));
  }
  const basins = double ? [w * 0.25, w * 0.75] : [w / 2], span = Math.min(1.7, double ? w * 0.42 : w * 0.7);
  for (const at of basins) {
    parts.push(...bowl(at - span / 2, d * 0.22, at + span / 2, d * 0.94, h - 0.08, h + 0.36), ...tap(at, d * 0.12, h - 0.04));
    if (style !== 'plain') parts.push(...mirrorOver(at - Math.min(1.4, w / basins.length / 2 - 0.1), at + Math.min(1.4, w / basins.length / 2 - 0.1), h + 1, style === 'round' ? 'round' : floating ? 'backlit' : 'framed'));
  }
  return parts;
}

function toilet(w: number, d: number, h: number): Part[] {
  const tank = d * 0.27;
  return [soft(w * 0.06, 0, w * 0.94, tank, 1.35, h, COLORS.ceramic, 0.14), soft(w * 0.03, -0.01, w * 0.97, tank + 0.03, h, h + 0.12, COLORS.ceramic, 0.05),
    post(w / 2, tank / 2, 0.09, h + 0.11, h + 0.16, COLORS.chrome),
    soft(w * 0.28, tank * 0.5, w * 0.72, d * 0.62, 0, 0.9, COLORS.ceramic, 0.2), p(w * 0.06, tank * 0.85, w * 0.94, d, 0.6, 1.35, COLORS.ceramic, { bowl: true }),
    p(w * 0.05, tank * 0.85, w * 0.95, d + 0.01, 1.33, 1.42, COLORS.ceramic, { round: true }), p(w * 0.22, tank + 0.24, w * 0.78, d - 0.18, 1.42, 1.425, COLORS.stone, { round: true })];
}

function tub(variant: string | null, w: number, d: number, h: number): Part[] {
  const faucet = [post(w - 0.35, 0.2, 0.06, h - 0.1, h + 0.55, COLORS.chrome), soft(w - 0.75, 0.15, w - 0.3, 0.25, h + 0.45, h + 0.55, COLORS.chrome, 0.04)];
  if (variant === 'freestanding') return [p(0, 0, w, d, 0.25, h + 0.2, COLORS.ceramic, { bowl: true }), ...corners(w * 0.18, d * 0.2, w * 0.82, d * 0.8, 0.2).map(([x, z]) => soft(x, z, x + 0.2, z + 0.2, 0, 0.55, COLORS.chrome, 0.08)),
    post(w + 0.15, d / 2, 0.07, 0, h + 0.8, COLORS.chrome), soft(w - 0.45, d / 2 - 0.05, w + 0.2, d / 2 + 0.05, h + 0.72, h + 0.8, COLORS.chrome, 0.04)];
  const rim = 0.28;
  return [soft(0, 0, w, d, 0, 0.45, COLORS.ceramic, 0.06), soft(0, 0, w, rim, 0.3, h, COLORS.ceramic, 0.12), soft(0, d - rim, w, d, 0.3, h, COLORS.ceramic, 0.12),
    soft(0, 0, rim, d, 0.3, h, COLORS.ceramic, 0.12), soft(w - rim, 0, w, d, 0.3, h, COLORS.ceramic, 0.12), p(rim, rim, w - rim, d - rim, 0.45, h * 0.62, COLORS.water, { opacity: 0.35 }),
    post(rim + 0.35, d / 2, 0.09, 0.45, 0.47, COLORS.chrome), ...faucet];
}

function shower(w: number, d: number): Part[] {
  const glass = { opacity: 0.25 };
  return [soft(0, 0, w, d, 0, 0.18, COLORS.ceramic, 0.05), post(w / 2, d / 2, 0.14, 0.18, 0.19, COLORS.chrome),
    // Rain head on its riser, the mixer, and a shelf.
    post(w / 2, 0.08, 0.035, 3, 6.9, COLORS.chrome), soft(w / 2 - 0.03, 0.08, w / 2 + 0.03, 0.8, 6.84, 6.9, COLORS.chrome, 0.02), post(w / 2, 0.8, 0.36, 6.74, 6.82, COLORS.chrome),
    p(w / 2 - 0.25, 0, w / 2 + 0.25, 0.08, 3.3, 3.8, COLORS.chrome, { disc: 'z' }), soft(0.15, 0, 0.95, 0.3, 4, 4.07, COLORS.stone, 0.02),
    p(0, d - 0.04, w, d - 0.01, 0.18, 6.5, COLORS.mirror, glass), p(0, d - 0.06, w, d, 6.5, 6.58, COLORS.chrome), p(0, d - 0.06, 0.07, d, 0.18, 6.5, COLORS.chrome), p(w - 0.07, d - 0.06, w, d, 0.18, 6.5, COLORS.chrome),
    soft(w * 0.62, d, w * 0.66, d + 0.08, 3, 4, COLORS.chrome, 0.02)];
}

/** A front-loading machine: a control strip and a round glass door. */
function laundryMachine(w: number, d: number, h: number): Part[] {
  const door = Math.min(w, h) * 0.6, mid = w / 2, low = h * 0.42 - door / 2;
  return [soft(0, 0, w, d - 0.04, 0.12, h, COLORS.ceramic, 0.1), ...legs(w, d, 0.14, COLORS.dark, 0.16), p(0.05, d - 0.05, w - 0.05, d, h - 0.55, h - 0.08, COLORS.chrome),
    p(w * 0.66, d, w * 0.66 + 0.3, d + 0.07, h - 0.46, h - 0.16, COLORS.dark, { disc: 'z' }), p(0.18, d, w * 0.4, d + 0.01, h - 0.42, h - 0.22, COLORS.black),
    p(mid - door / 2, d - 0.05, mid + door / 2, d + 0.08, low, low + door, COLORS.chrome, { disc: 'z' }), p(mid - door * 0.36, d + 0.06, mid + door * 0.36, d + 0.1, low + door * 0.14, low + door * 0.86, COLORS.navy, { disc: 'z' })];
}

/** A steel appliance front: door, bar handle and a control strip. */
const appliance = (w: number, d: number, h: number, glazed: boolean): Part[] => [soft(0, 0, w, d - 0.08, 0.15, h - 0.12, COLORS.steelDark, 0.03), p(0.06, 0, w - 0.06, d - 0.2, 0, 0.15, COLORS.black),
  soft(0.03, d - 0.08, w - 0.03, d, 0.18, h - 0.5, COLORS.chrome, 0.03), p(0.03, d - 0.08, w - 0.03, d - 0.01, h - 0.46, h - 0.14, COLORS.dark), soft(w * 0.18, d, w * 0.82, d + 0.12, h - 0.68, h - 0.6, COLORS.chrome, 0.03),
  soft(-0.01, 0, w + 0.01, d, h - 0.12, h, COLORS.dark, 0.02),
  ...(glazed ? [p(0.2, d - 0.005, w - 0.2, d + 0.01, 0.4, h - 0.85, COLORS.black), ...[0.75, 1.45].flatMap(y => (y < h - 1 ? [0.35, 0.75, 1.15, 1.55].filter(x => x < w - 0.4).map(x => p(x, d + 0.005, x + 0.22, d + 0.03, y, y + 0.22, 0x6b2f3a, { disc: 'z' })) : []))] : [])];

/** A cabinet of drawers on short legs: `rows` high, about `each` feet wide. */
function chest(w: number, d: number, h: number, rows: number, each: number, color: number, footed = true): Part[] {
  const low = footed ? 0.4 : 0.1, columns = count(w, each), face = (h - 0.12 - low) / rows;
  const parts: Part[] = [soft(0, 0, w, d - 0.07, low, h - 0.12, color, 0.04), soft(-0.05, 0, w + 0.05, d + 0.03, h - 0.12, h, color, 0.04), ...(footed ? legs(w, d, low, COLORS.dark, 0.1, 0.1) : [])];
  for (let column = 0; column < columns; column++) for (let row = 0; row < rows; row++) {
    const a = column * w / columns, b = (column + 1) * w / columns, y = low + row * face, mid = (a + b) / 2;
    parts.push(soft(a + 0.04, d - 0.07, b - 0.04, d, y + 0.03, y + face - 0.03, color, 0.02), soft(mid - 0.18, d, mid + 0.18, d + 0.07, y + face / 2 - 0.025, y + face / 2 + 0.025, COLORS.chrome, 0.02));
  }
  return parts;
}

/** Open shelves with books leaning in them. */
function bookcase(w: number, d: number, h: number, color: number): Part[] {
  const spines = [0x8a5a3c, 0x6e7f63, 0xa08a5a, 0x4a5f78, 0x9c4f45, 0xd9d2c3], shelves = count(h, 1.4), parts: Part[] = [p(0, 0, w, 0.06, 0, h, color), p(0, 0, 0.1, d, 0, h, color), p(w - 0.1, 0, w, d, 0, h, color)];
  for (let i = 0; i <= shelves; i++) {
    const y = Math.min(h - 0.08, i * h / shelves);
    parts.push(p(0, 0, w, d, y, y + 0.08, color));
    if (i === shelves) break;
    for (let x = 0.18, n = i * 3; x < w - 0.35; n++) {
      if (n % 9 === 7) { x += 0.5; continue; }
      const thick = 0.12 + (n % 3) * 0.04, tall = Math.min(h / shelves - 0.2, 0.7 + (n % 4) * 0.12);
      parts.push(p(x, d * 0.15, x + thick, d * 0.82, y + 0.08, y + 0.08 + tall, spines[n % spines.length] ?? color));
      x += thick + 0.02;
    }
  }
  return parts;
}

/** Upholstered seating: short legs, a base, a cushion and a back cushion per seat, and padded arms. */
function seating(w: number, d: number, h: number, deep: boolean): Part[] {
  const arm = Math.min(0.65, w * 0.14), back = Math.min(0.75, d * 0.26), seats = count(w - 2 * arm, 2.2), seat = (w - 2 * arm) / seats;
  const parts: Part[] = [...legs(w, d, 0.35, COLORS.darkWood, 0.14, 0.15), soft(0, 0, w, d, 0.3, 1, COLORS.linen, 0.14), soft(0, 0, w, back, 0.9, h, COLORS.linen, 0.3),
    soft(0, 0.05, arm, d, 0.9, deep ? 2.25 : 2, COLORS.linen, 0.26), soft(w - arm, 0.05, w, d, 0.9, deep ? 2.25 : 2, COLORS.linen, 0.26)];
  for (let i = 0; i < seats; i++) {
    const a = arm + i * seat;
    parts.push(soft(a + 0.03, back * 0.7, a + seat - 0.03, d + 0.02, 0.98, 1.5, COLORS.linen, 0.18), soft(a + 0.08, back * 0.55, a + seat - 0.08, back + 0.4, 1.45, h - 0.1, COLORS.linen, 0.24));
  }
  return parts;
}

/** A dining chair: legs, a padded seat, and a back with rails. */
export const chair = (w: number, d: number): Part[] => [...legs(w, d, 1.45, COLORS.darkWood, 0.13, 0.08), soft(0, 0.05, w, d, 1.4, 1.65, COLORS.linen, 0.1),
  soft(0.08, 0.05, 0.22, 0.2, 1.5, 3.1, COLORS.darkWood, 0.04), soft(w - 0.22, 0.05, w - 0.08, 0.2, 1.5, 3.1, COLORS.darkWood, 0.04), soft(0.08, 0.06, w - 0.08, 0.18, 2.65, 3.05, COLORS.darkWood, 0.06), soft(0.15, 0.08, w - 0.15, 0.16, 2.1, 2.3, COLORS.darkWood, 0.04)];

function officeChair(w: number, d: number): Part[] {
  const x = w / 2, z = d / 2;
  return [soft(0.1, z - 0.07, w - 0.1, z + 0.07, 0.25, 0.37, COLORS.black, 0.05), soft(x - 0.07, 0.1, x + 0.07, d - 0.1, 0.25, 0.37, COLORS.black, 0.05),
    ...[[0.1, z], [w - 0.25, z], [x - 0.07, 0.1], [x - 0.07, d - 0.25]].map(([a = 0, b = 0]) => p(a, b - 0.07, a + 0.15, b + 0.08, 0, 0.25, COLORS.black, { ball: true })),
    post(x, z, 0.09, 0.3, 1.45, COLORS.chrome), soft(w * 0.08, d * 0.12, w * 0.92, d * 0.95, 1.4, 1.72, COLORS.dark, 0.14), soft(x - 0.07, d * 0.08, x + 0.07, d * 0.18, 1.6, 2.3, COLORS.black, 0.04),
    soft(w * 0.12, d * 0.02, w * 0.88, d * 0.2, 2.1, 3.8, COLORS.dark, 0.18), ...[w * 0.03, w * 0.89].flatMap(a => [post(a + 0.04, z, 0.04, 1.7, 2.2, COLORS.black), soft(a - 0.02, z - 0.35, a + 0.1, z + 0.35, 2.18, 2.3, COLORS.black, 0.05)])];
}

/** A pot with leaves in clumps. */
function plant(w: number, d: number, h: number): Part[] {
  const x = w / 2, z = d / 2, pot = Math.min(h * 0.36, 1.2), clump = (dx: number, dz: number, y: number, size: number, color: number): Part => p(x + dx * w - size / 2, z + dz * d - size / 2, x + dx * w + size / 2, z + dz * d + size / 2, y, y + size * 0.9, color, { ball: true });
  const size = Math.min(w, d) * 0.62, top = h - size * 0.9;
  return [p(w * 0.18, d * 0.18, w * 0.82, d * 0.82, 0, pot, COLORS.terracotta, { bowl: true }), post(x, z, w * 0.24, pot - 0.12, pot - 0.06, 0x4a3a2a), post(x, z, 0.05, pot - 0.1, top, COLORS.darkWood),
    clump(0, 0, top, size, COLORS.leaf), clump(-0.22, 0.1, top - size * 0.45, size * 0.85, COLORS.lightLeaf), clump(0.24, -0.08, top - size * 0.35, size * 0.8, COLORS.leaf), clump(0.05, 0.22, top - size * 0.7, size * 0.7, COLORS.lightLeaf), clump(-0.08, -0.22, top - size * 0.2, size * 0.7, COLORS.lightLeaf)];
}

function car(w: number, d: number): Part[] {
  const body = 0xc9d2dc;
  return [soft(0.15, 0.1, w - 0.15, d - 0.1, 0.9, 2.6, body, 0.6), soft(0.45, d * 0.27, w - 0.45, d * 0.75, 2.4, 4.5, body, 0.8),
    soft(0.4, d * 0.3, w - 0.4, d * 0.72, 2.75, 4.15, COLORS.black, 0.35), p(0.6, d * 0.275, w - 0.6, d * 0.745, 2.8, 4.05, COLORS.black, { soft: 0.4 }),
    ...[d * 0.1, d * 0.72].flatMap(z => [0, w - 0.55].flatMap(x => [p(x, z, x + 0.55, z + 2.4, 0, 2.4, COLORS.black, { disc: 'x' }), p(x === 0 ? -0.02 : x + 0.5, z + 0.6, x === 0 ? 0.05 : x + 0.57, z + 1.8, 0.6, 1.8, COLORS.chrome, { disc: 'x' })])),
    // Lamps: white at the front (south), red behind.
    soft(0.5, d - 0.14, 1.4, d - 0.05, 1.8, 2.15, 0xfdf6da, 0.05), soft(w - 1.4, d - 0.14, w - 0.5, d - 0.05, 1.8, 2.15, 0xfdf6da, 0.05), soft(0.5, 0.05, 1.4, 0.14, 1.8, 2.15, 0xb03a30, 0.05), soft(w - 1.4, 0.05, w - 0.5, 0.14, 1.8, 2.15, 0xb03a30, 0.05)];
}

/** A made bed: frame on short legs, mattress, folded duvet and two pillows. */
export function bed(w: number, d: number): Part[] {
  const pillow = (a: number, b: number): Part => soft(a, 0.45, b, 1.55, 1.85, 2.3, COLORS.ceramic, 0.22);
  return [...legs(w, d, 0.35, COLORS.darkWood, 0.18, 0.05), soft(0, 0, w, d, 0.3, 1.15, COLORS.wood, 0.08), soft(0, 0, w, 0.32, 0.3, 3.4, COLORS.darkWood, 0.12), soft(0.08, 0.3, w - 0.08, d - 0.06, 1.1, 1.85, COLORS.ceramic, 0.22),
    soft(0.02, d * 0.36, w - 0.02, d - 0.02, 1.5, 1.98, COLORS.navy, 0.18), soft(0.02, d * 0.36, w - 0.02, d * 0.36 + 0.55, 1.93, 2.06, COLORS.fabric, 0.06),
    pillow(0.3, w / 2 - 0.12), pillow(w / 2 + 0.12, w - 0.3), soft(0.02, d - 1.1, w - 0.02, d - 0.55, 1.97, 2.03, COLORS.terracotta, 0.02)];
}

/** The parts turned to face the other way within a depth. */
export const facingBack = (parts: readonly Part[], depth: number): Part[] => parts.map(part => ({ ...part, z0: depth - part.z1, z1: depth - part.z0 }));
export const moved = (parts: readonly Part[], x: number, z: number): Part[] => parts.map(part => ({ ...part, x0: part.x0 + x, x1: part.x1 + x, z0: part.z0 + z, z1: part.z1 + z }));

function diningTable(w: number, d: number): Part[] {
  const seats = Math.max(1, Math.floor(w / 2.2)), seat = chair(1.35, 1.35);
  const around = Array.from({ length: seats }, (_, i) => w * (i + 0.5) / seats - 0.675).flatMap(x => [...moved(seat, x, -1.05), ...moved(facingBack(seat, 1.35), x, d - 0.3)]);
  return [soft(0, 0, w, d, 2.32, 2.52, COLORS.wood, 0.06), p(0.25, 0.25, w - 0.25, d - 0.25, 2.1, 2.32, COLORS.darkWood),
    ...corners(0.2, 0.2, w - 0.2, d - 0.2, 0.2).map(([x, z]) => soft(x, z, x + 0.2, z + 0.2, 0, 2.3, COLORS.darkWood, 0.05)), ...around,
    p(w / 2 - 0.35, d / 2 - 0.35, w / 2 + 0.35, d / 2 + 0.35, 2.52, 2.82, COLORS.ceramic, { bowl: true })];
}

function bunkbed(w: number, d: number, h: number): Part[] {
  const deck = (y: number): Part[] => [soft(0, 0, w, d, y, y + 0.45, COLORS.wood, 0.06), soft(0.1, 0.1, w - 0.1, d - 0.1, y + 0.4, y + 0.9, COLORS.ceramic, 0.18), soft(0.1, d * 0.35, w - 0.1, d - 0.12, y + 0.7, y + 0.98, COLORS.navy, 0.12), soft(0.35, 0.3, w - 0.35, 1.2, y + 0.85, y + 1.15, COLORS.fabric, 0.14)];
  return [...deck(0.6), ...deck(3.7), ...corners(0, 0, w, d, 0.22).map(([x, z]) => soft(x, z, x + 0.22, z + 0.22, 0, h, COLORS.wood, 0.06)), soft(0, d * 0.25, 0.1, d * 0.75, 5, 5.15, COLORS.wood, 0.03), soft(w - 0.1, 0, w, d * 0.7, 5, 5.15, COLORS.wood, 0.03),
    // The ladder up the open side.
    ...[d * 0.74, d * 0.92].map(z => soft(w, z, w + 0.12, z + 0.1, 0, 5.1, COLORS.darkWood, 0.03)), ...[0.8, 1.7, 2.6, 3.5, 4.4].map(y => soft(w, d * 0.74, w + 0.1, d * 0.92, y, y + 0.1, COLORS.darkWood, 0.03))];
}

const microwave = (w: number, d: number, h: number): Part[] => [soft(0, 0, w, d - 0.06, 0.06, h, COLORS.chrome, 0.06), ...legs(w, d, 0.07, COLORS.black, 0.1, 0.05),
  soft(0.05, d - 0.07, w * 0.72, d, 0.12, h - 0.08, COLORS.black, 0.03), p(0.14, d, w * 0.65, d + 0.012, 0.22, h - 0.18, COLORS.navy), soft(w * 0.66, d, w * 0.69, d + 0.09, 0.2, h - 0.16, COLORS.chrome, 0.015),
  p(w * 0.74, d - 0.07, w - 0.05, d - 0.01, 0.12, h - 0.08, COLORS.dark), p(w * 0.78, d - 0.01, w - 0.09, d + 0.005, h - 0.32, h - 0.17, 0x6fd3a0), p(w * 0.82, d - 0.02, w - 0.13, d + 0.04, 0.22, 0.42, COLORS.chrome, { disc: 'z' })];

/** A breakfast bar: panelled front, a foot rail and a counter reaching over it. */
function barcounter(w: number, d: number, h: number): Part[] {
  const body = d * 0.62, panels = count(w, 1.5);
  return [p(0.05, 0, w - 0.05, body - 0.12, 0, 0.3, COLORS.black), soft(0, 0, w, body, 0.25, h - 0.18, COLORS.darkWood, 0.04), soft(-0.08, -0.02, w + 0.08, d, h - 0.18, h, COLORS.stone, 0.05),
    ...Array.from({ length: panels }, (_, i) => soft(i * w / panels + 0.1, body, (i + 1) * w / panels - 0.1, body + 0.04, 0.55, h - 0.45, COLORS.wood, 0.02)),
    soft(0.1, d - 0.16, w - 0.1, d - 0.07, 0.5, 0.59, COLORS.chrome, 0.04), ...[0.15, w - 0.2].map(x => p(x, body, x + 0.06, d - 0.1, 0.52, 0.57, COLORS.chrome))];
}

function wetbar(w: number, d: number, h: number): Part[] {
  const bottles = [0x3f6b4a, 0x7a4a2c, 0xb9cdd8, 0x5a2733];
  return [...chest(w, d, h, 1, 1.5, COLORS.darkWood, false).slice(0), ...bowl(w * 0.12, d * 0.2, w * 0.4, d * 0.9, h - 0.12, h + 0.04), ...tap(w * 0.26, d * 0.1, h),
    ...bottles.flatMap((color, i) => { const x = w * 0.58 + i * 0.4; return x < w - 0.3 ? [post(x, d * 0.3, 0.13, h, h + 0.75, color), post(x, d * 0.3, 0.05, h + 0.75, h + 1.05, color)] : []; })];
}

const laundrysink = (w: number, d: number, h: number): Part[] => [...corners(0.08, 0.1, w - 0.08, d - 0.06, 0.1).map(([x, z]) => p(x, z, x + 0.1, z + 0.1, 0, h - 0.9, COLORS.chrome)), soft(0, 0, w, d * 0.22, h - 0.95, h, COLORS.ceramic, 0.08),
  p(0, d * 0.12, w, d, h - 0.95, h, COLORS.ceramic, { bowl: true }), post(w / 2, d * 0.56, 0.09, h - 0.75, h - 0.73, COLORS.chrome), ...tap(w / 2, d * 0.08, h)];

/** A kitchen sink: a steel bowl in a worktop, on its own cupboard unless it is set into a counter. */
function kitchenSink(w: number, d: number, h: number, setIn: boolean): Part[] {
  const basin = [p(w * 0.1, d * 0.24, w * 0.9, d * 0.92, h - 0.12, h + 0.07, COLORS.chrome, { bowl: true }), post(w / 2, d * 0.58, 0.08, h - 0.07, h - 0.05, COLORS.dark), ...tap(w / 2, d * 0.14, h + 0.04)];
  return setIn ? basin : [...chest(w, d, h - 0.08, 1, 1.4, COLORS.white, false), soft(-0.03, 0, w + 0.03, d + 0.05, h - 0.1, h + 0.03, COLORS.dark, 0.02), ...basin];
}

const dressingtable = (w: number, d: number, h: number): Part[] => [...corners(0.08, 0.08, w - 0.08, d - 0.08, 0.12).map(([x, z]) => soft(x, z, x + 0.12, z + 0.12, 0, 2.1, COLORS.wood, 0.04)), soft(0, 0, w, d, 2.1, 2.5, COLORS.wood, 0.06),
  ...[w * 0.25, w * 0.75].map(x => soft(x - 0.18, d, x + 0.18, d + 0.06, 2.27, 2.33, COLORS.chrome, 0.02)), p(w * 0.2, 0, w * 0.8, 0.1, 2.6, h + 0.3, COLORS.wood, { disc: 'z' }), p(w * 0.23, 0.08, w * 0.77, 0.12, 2.7, h + 0.2, COLORS.mirror, { disc: 'z' }),
  post(w * 0.14, d * 0.4, 0.09, 2.5, 2.85, COLORS.terracotta), post(w * 0.84, d * 0.45, 0.07, 2.5, 3, COLORS.chrome), post(w / 2, d + 0.8, 0.55, 1.2, 1.55, COLORS.linen), post(w / 2, d + 0.8, 0.12, 0, 1.2, COLORS.darkWood)];

/** An upright piano with its keys, pedals and a stool. */
function upright(w: number, d: number, h: number): Part[] {
  const keys = Math.floor((w - 0.4) / 0.2);
  return [soft(0, 0, w, d * 0.6, 0, h, COLORS.black, 0.05), soft(-0.05, 0, w + 0.05, d * 0.66, h, h + 0.12, COLORS.black, 0.04), soft(0, d * 0.6, 0.2, d, 0, 2.6, COLORS.black, 0.04), soft(w - 0.2, d * 0.6, w, d, 0, 2.6, COLORS.black, 0.04),
    soft(0.18, d * 0.6, w - 0.18, d, 2.15, 2.35, COLORS.black, 0.03), p(0.2, d * 0.66, w - 0.2, d - 0.04, 2.35, 2.42, COLORS.ceramic),
    ...Array.from({ length: keys }, (_, i) => i).filter(i => ![2, 6].includes(i % 7)).map(i => p(0.33 + i * 0.2, d * 0.66, 0.43 + i * 0.2, d * 0.85, 2.42, 2.48, COLORS.black)),
    p(w * 0.25, d * 0.6, w * 0.75, d * 0.63, 3, h - 0.35, COLORS.dark), ...[-0.25, 0, 0.25].map(dx => soft(w / 2 + dx - 0.04, d * 0.6, w / 2 + dx + 0.04, d * 0.78, 0.12, 0.18, 0xc8a75e, 0.02))];
}

/** A grand: the case widening to the keys, its lid propped, three legs. */
function grand(w: number, d: number): Part[] {
  const keys = Math.floor((w - 0.5) / 0.2);
  return [soft(0, d * 0.4, w, d * 0.86, 2.2, 2.95, COLORS.black, 0.12), soft(0, d * 0.12, w * 0.62, d * 0.5, 2.2, 2.95, COLORS.black, 0.12), p(0, 0, w * 0.62, d * 0.36, 2.2, 2.95, COLORS.black, { round: true }),
    soft(w * 0.04, d * 0.5, w * 0.96, d * 0.82, 2.96, 3.02, COLORS.black, 0.02), p(w * 0.75, d * 0.45, w * 0.79, d * 0.49, 2.95, 4.1, COLORS.black), soft(0, d * 0.12, w * 0.06, d * 0.82, 3.9, 4.15, COLORS.black, 0.08),
    soft(0.1, d * 0.86, w - 0.1, d, 2.2, 2.42, COLORS.black, 0.04), p(0.2, d * 0.87, w - 0.2, d * 0.98, 2.42, 2.48, COLORS.ceramic),
    ...Array.from({ length: keys }, (_, i) => i).filter(i => ![2, 6].includes(i % 7)).map(i => p(0.33 + i * 0.2, d * 0.87, 0.43 + i * 0.2, d * 0.93, 2.48, 2.53, COLORS.black)),
    ...[[0.35, d * 0.76], [w - 0.35, d * 0.76], [w * 0.3, d * 0.16]].map(([x = 0, z = 0]) => post(x, z, 0.13, 0, 2.2, COLORS.black)), soft(w / 2 - 0.9, d + 0.35, w / 2 + 0.9, d + 1.25, 1.4, 1.7, COLORS.dark, 0.12),
    ...[-0.75, 0.65].map(dx => p(w / 2 + dx, d + 0.45, w / 2 + dx + 0.1, d + 1.15, 0, 1.4, COLORS.black))];
}

function pooltable(w: number, d: number, h: number): Part[] {
  const rim = 0.32, balls = [0xd9b52e, 0x2f55a4, 0xb53a2f, 0x5b3a86, 0xd9772e, 0x2f7a4f, 0x111214];
  return [soft(0, 0, w, d, h - 0.6, h - 0.12, COLORS.darkWood, 0.12), p(rim, rim, w - rim, d - rim, h - 0.12, h - 0.06, 0x2f7a4f),
    ...[[0, 0, w, rim], [0, d - rim, w, d], [0, 0, rim, d], [w - rim, 0, w, d]].map(([x0 = 0, z0 = 0, x1 = 0, z1 = 0]) => soft(x0, z0, x1, z1, h - 0.18, h, COLORS.darkWood, 0.07)),
    ...[rim, w / 2, w - rim].flatMap(x => [rim, d - rim].map(z => post(x, z, 0.17, h - 0.1, h - 0.04, COLORS.black))), ...corners(0.35, 0.35, w - 0.35, d - 0.35, 0.4).map(([x, z]) => soft(x, z, x + 0.4, z + 0.4, 0, h - 0.55, COLORS.darkWood, 0.1)),
    ...balls.map((color, i) => p(w * 0.62 + (i % 3) * 0.24, d / 2 - 0.35 + Math.floor(i / 3) * 0.24 + (i % 3) * 0.06, w * 0.62 + (i % 3) * 0.24 + 0.2, d / 2 - 0.15 + Math.floor(i / 3) * 0.24 + (i % 3) * 0.06, h - 0.06, h + 0.14, color, { ball: true })),
    p(w * 0.22, d / 2 - 0.1, w * 0.22 + 0.2, d / 2 + 0.1, h - 0.06, h + 0.14, COLORS.ceramic, { ball: true })];
}

/** Sockets, switches and units on a wall; heights are from the floor. */
function wallDevice(keyword: string, w: number): Part[] | null {
  const plate = (y: number): Part => soft(0, 0, w, 0.07, y - 0.22, y + 0.22, COLORS.ceramic, 0.03);
  switch (keyword) {
    case 'switch': return [plate(4), soft(w * 0.18, 0.06, w * 0.46, 0.11, 3.88, 4.12, COLORS.white, 0.02), soft(w * 0.54, 0.06, w * 0.82, 0.11, 3.88, 4.12, COLORS.white, 0.02)];
    case 'outlet': return [plate(1.2), ...[w * 0.28, w * 0.72].flatMap(x => [p(x - 0.03, 0.06, x + 0.03, 0.075, 1.2, 1.3, COLORS.black, { disc: 'z' }), p(x - 0.03, 0.06, x + 0.03, 0.075, 1.08, 1.14, COLORS.black, { disc: 'z' })])];
    case 'acunit': return [soft(0, 0, w, 0.75, 7.1, 8.1, COLORS.ceramic, 0.2), p(0.18, 0.66, w - 0.18, 0.755, 7.2, 7.32, COLORS.dark), p(w * 0.75, 0.74, w * 0.88, 0.76, 7.75, 7.82, 0x6fd3a0)];
    case 'exhaust': return [soft(0, 0, w, 0.16, 7.1, 8.1, COLORS.ceramic, 0.06), p(0.12, 0.1, w - 0.12, 0.18, 7.22, 7.98, COLORS.dark, { disc: 'z' }),
      ...[0, 1, 2, 3].map(i => p(0.16, 0.17, w - 0.16, 0.2, 7.34 + i * 0.17, 7.38 + i * 0.17, COLORS.chrome)), p(w / 2 - 0.08, 0.18, w / 2 + 0.08, 0.23, 7.52, 7.68, COLORS.chrome, { disc: 'z' })];
    default: return null;
  }
}

/** The shape of an item drawn here, or null when the scene has its own. */
export function modelParts(placed: PlacedItem): Part[] | null {
  const { item, width: w, depth: d } = placed, keyword = item.entry.keyword, style = item.style, h = item.entry.height;
  const C = COLORS;
  // A wall device is placed as a marker on the wall's face, not at its own size: centre it there.
  const across = item.entry.width, device = wallDevice(keyword, across);
  if (device) return moved(device, (w - across) / 2, d / 2);
  switch (keyword) {
    case 'bed': return bed(w, d);
    case 'bunkbed': return bunkbed(w, d, h);
    case 'table': return diningTable(w, d);
    case 'microwave': return microwave(w, d, h);
    case 'barcounter': return barcounter(w, d, h);
    case 'wetbar': return wetbar(w, d, h);
    case 'sink': return kitchenSink(w, d, h, item.setIn);
    case 'laundrysink': return item.setIn ? kitchenSink(w, d, h, true) : laundrysink(w, d, h);
    case 'dressingtable': return dressingtable(w, d, h);
    case 'piano': return d > 4 ? grand(w, d) : upright(w, d, h);
    case 'pooltable': return pooltable(w, d, h);
    case 'mirror': return [soft(0, d * 0.3, w, d * 0.7, 0.25, h, COLORS.wood, 0.08), p(0.12, d * 0.68, w - 0.12, d * 0.74, 0.37, h - 0.12, COLORS.mirror), soft(w * 0.05, 0, w * 0.2, d, 0, 0.25, COLORS.wood, 0.05), soft(w * 0.8, 0, w * 0.95, d, 0, 0.25, COLORS.wood, 0.05)];
    case 'basin': return basin(style, w, d, h, item.setIn);
    case 'vanity': return vanity(style, w, d, h);
    case 'toilet': return toilet(w, d, h);
    case 'tub': return tub(item.variant, w, d, h);
    case 'shower': return shower(w, d);
    case 'bidet': return [soft(w * 0.25, d * 0.1, w * 0.75, d * 0.7, 0, h - 0.5, C.ceramic, 0.2), p(0, d * 0.05, w, d, h - 0.65, h, C.ceramic, { bowl: true }), ...tap(w / 2, d * 0.12, h - 0.15)];
    case 'washer': case 'dryer': return laundryMachine(w, d, h);
    case 'dishwasher': return appliance(w, d, h, false);
    case 'winecooler': return appliance(w, d, h, true);
    case 'freezer': return [soft(0, 0, w, d - 0.05, 0.12, h - 0.25, C.ceramic, 0.08), ...legs(w, d, 0.14, C.dark, 0.16), soft(-0.02, 0, w + 0.02, d, h - 0.25, h, C.ceramic, 0.1), soft(w * 0.3, d, w * 0.7, d + 0.1, h - 0.45, h - 0.35, C.chrome, 0.03)];
    case 'waterheater': return [p(0, 0, w, d, 4.5, 4.5 + h, C.ceramic, { round: true }), p(0.03, 0.03, w - 0.03, d - 0.03, 4.35, 4.55, C.chrome, { round: true }), p(0.03, 0.03, w - 0.03, d - 0.03, 4.45 + h, 4.65 + h, C.chrome, { round: true }),
      post(w * 0.3, d / 2, 0.05, 3.4, 4.4, C.chrome), post(w * 0.7, d / 2, 0.05, 3.4, 4.4, 0xb06a3c), p(w / 2 - 0.14, d - 0.03, w / 2 + 0.14, d + 0.04, 5, 5.28, C.dark, { disc: 'z' })];
    case 'trashbin': return [p(0.05, 0.05, w - 0.05, d - 0.05, 0, h - 0.15, C.chrome, { round: true }), p(0, 0, w, d, h - 0.15, h, C.dark, { round: true }), soft(w / 2 - 0.18, d - 0.05, w / 2 + 0.18, d + 0.18, 0.02, 0.1, C.black, 0.03)];
    case 'towelrail': return [...[h - 0.1, h - 1.4].map(y => soft(0, 0.1, w, 0.18, y, y + 0.08, C.chrome, 0.03)), p(0, 0, 0.07, 0.18, h - 1.4, h, C.chrome), p(w - 0.07, 0, w, 0.18, h - 1.4, h, C.chrome), soft(w * 0.12, 0.06, w * 0.6, 0.3, h - 1.15, h - 0.02, C.fabric, 0.08), soft(w * 0.66, 0.06, w * 0.9, 0.28, h - 0.75, h - 0.02, 0x8fa9b5, 0.08)];
    case 'jacuzzi': return [soft(0, 0, w, 0.5, 0, h, C.ceramic, 0.18), soft(0, d - 0.5, w, d, 0, h, C.ceramic, 0.18), soft(0, 0, 0.5, d, 0, h, C.ceramic, 0.18), soft(w - 0.5, 0, w, d, 0, h, C.ceramic, 0.18), p(0.4, 0.4, w - 0.4, d - 0.4, 0, h * 0.4, C.ceramic),
      p(0.5, 0.5, w - 0.5, d - 0.5, h * 0.4, h * 0.82, C.water, { opacity: 0.6 }), ...corners(0.8, 0.8, w - 0.8, d - 0.8, 0.35).map(([x, z]) => p(x, z, x + 0.35, z + 0.35, h * 0.82, h * 0.86, C.ceramic, { round: true, opacity: 0.8 }))];
    case 'nightstand': return chest(w, d, h, 2, 2, C.wood);
    case 'dresser': return chest(w, d, h, 3, 2, C.wood);
    case 'sideboard': return chest(w, d, h, 1, 1.7, C.darkWood);
    case 'filecabinet': return chest(w, d, h, 4, 2, C.chrome, false);
    case 'bookshelf': return bookcase(w, d, h, C.wood);
    case 'shelving': return bookcase(w, d, h, C.white);
    case 'shoerack': return [p(0, 0, 0.1, d, 0, h, C.wood), p(w - 0.1, 0, w, d, 0, h, C.wood), ...Array.from({ length: count(h, 0.9) }, (_, i) => i * h / count(h, 0.9)).flatMap((y, row) => [p(0.1, 0, w - 0.1, d, y + 0.1, y + 0.18, C.wood),
      ...Array.from({ length: Math.max(0, Math.floor((w - 0.4) / 0.95)) }, (_, i) => i).flatMap(i => [0, 0.4].map(side => soft(0.22 + i * 0.95 + side, d * 0.2, 0.55 + i * 0.95 + side, d * 0.9, y + 0.18, y + 0.45, [C.black, C.darkWood, C.navy, C.terracotta][(i + row) % 4] ?? C.black, 0.12)))])];
    case 'desk': return [soft(0, 0, w, d, h - 0.14, h, C.wood, 0.04), ...corners(0.1, 0.1, w - 0.1, d - 0.1, 0.13).map(([x, z]) => p(x, z, x + 0.13, z + 0.13, 0, h - 0.14, C.dark)), p(0.2, 0.12, w - 0.2, 0.18, h - 1.1, h - 0.14, C.wood),
      soft(w * 0.3, d * 0.15, w * 0.7, d * 0.2, h + 0.35, h + 1.35, C.black, 0.02), post(w / 2, d * 0.18, 0.05, h, h + 0.4, C.dark), soft(w * 0.32, d * 0.55, w * 0.68, d * 0.82, h, h + 0.06, C.dark, 0.02)];
    case 'coffeetable': return [...legs(w, d, h - 0.16, C.darkWood, 0.13, 0.14), soft(0, 0, w, d, h - 0.16, h, C.wood, 0.07), soft(0.25, 0.25, w - 0.25, d - 0.25, 0.35, 0.45, C.wood, 0.04), soft(w * 0.18, d * 0.25, w * 0.42, d * 0.68, h, h + 0.08, C.navy, 0.02)];
    case 'bench': return [...legs(w, d, h - 0.3, C.darkWood), soft(0, 0, w, d, h - 0.35, h, C.linen, 0.14)];
    case 'ottoman': return [...legs(w, d, 0.3, C.darkWood), soft(0, 0, w, d, 0.28, h, C.linen, 0.3)];
    case 'sofa': return d > 4.5 ? null : seating(w, d, h, false);
    case 'armchair': return seating(w, d, h, false);
    case 'recliner': return [...seating(w, d, h, true), soft(w * 0.2, d, w * 0.8, d + 0.9, 0.85, 1.3, C.linen, 0.18)];
    case 'chair': return chair(w, d);
    case 'officechair': return officeChair(w, d);
    case 'stool': return [...corners(w * 0.12, d * 0.12, w * 0.88, d * 0.88, 0.1).map(([x, z]) => p(x, z, x + 0.1, z + 0.1, 0, h - 0.22, C.darkWood)), post(w / 2, d / 2, w * 0.28, h * 0.3, h * 0.3 + 0.06, C.chrome), p(0, 0, w, d, h - 0.25, h, C.linen, { round: true })];
    case 'sidetable': return [p(w * 0.2, d * 0.2, w * 0.8, d * 0.8, 0, 0.08, C.dark, { round: true }), post(w / 2, d / 2, 0.08, 0.05, h - 0.12, C.dark), p(0, 0, w, d, h - 0.12, h, C.wood, { round: true }), p(w * 0.55, d * 0.3, w * 0.75, d * 0.5, h, h + 0.3, C.terracotta, { round: true })];
    case 'beanbag': return [p(0, 0, w, d, -h * 0.12, h * 0.7, C.terracotta, { ball: true }), p(w * 0.12, 0, w * 0.88, d * 0.6, h * 0.2, h * 1.05, C.terracotta, { ball: true })];
    case 'toybox': return [soft(0, 0, w, d, 0, h - 0.22, 0xd9a54a, 0.12), soft(-0.04, -0.02, w + 0.04, d + 0.04, h - 0.25, h, 0x5a8fb0, 0.1), p(w * 0.22, d, w * 0.42, d + 0.03, h * 0.25, h * 0.55, C.terracotta, { disc: 'z' }), soft(w * 0.6, d, w * 0.78, d + 0.03, h * 0.25, h * 0.55, C.lightLeaf, 0.02)];
    case 'crib': return [soft(0, 0, w, d, 0.9, 1.15, C.ceramic, 0.06), soft(0.1, 0.1, w - 0.1, d - 0.1, 1.15, 1.45, C.fabric, 0.12), ...corners(0, 0, w, d, 0.15).map(([x, z]) => soft(x, z, x + 0.15, z + 0.15, 0, h + 0.15, C.ceramic, 0.07)),
      ...[0, d - 0.08].flatMap(z => [soft(0, z, w, z + 0.08, h - 0.08, h, C.ceramic, 0.03), ...Array.from({ length: Math.floor(w / 0.35) - 1 }, (_, i) => post((i + 1) * 0.35, z + 0.04, 0.03, 1.1, h - 0.05, C.ceramic))]),
      ...[0, w - 0.08].flatMap(x => [soft(x, 0, x + 0.08, d, h - 0.08, h, C.ceramic, 0.03), ...Array.from({ length: Math.floor(d / 0.35) - 1 }, (_, i) => post(x + 0.04, (i + 1) * 0.35, 0.03, 1.1, h - 0.05, C.ceramic))])];
    case 'plant': return style === 'palm' ? null : plant(w, d, h);
    case 'hood': return [soft(0, 0, w, d, 0, h * 0.28, C.chrome, 0.03), p(w * 0.12, d * 0.08, w * 0.88, d * 0.7, h * 0.28, h * 0.5, C.chrome), p(w * 0.32, 0, w * 0.68, d * 0.5, h * 0.5, h + 1.2, C.chrome), p(0.15, 0.15, w - 0.15, d - 0.15, -0.03, 0, C.dark), soft(w * 0.35, d, w * 0.65, d + 0.02, 0.08, 0.18, C.black, 0.01)];
    case 'watercooler': return [soft(0, 0, w, d, 0, 3, C.ceramic, 0.12), p(w * 0.2, d - 0.04, w * 0.8, d + 0.02, 1.7, 2.6, C.dark), post(w * 0.38, d + 0.04, 0.05, 2.3, 2.45, 0x3a76c4), post(w * 0.62, d + 0.04, 0.05, 2.3, 2.45, 0xc0443a), p(w * 0.14, d * 0.14, w * 0.86, d * 0.86, 3, h, C.water, { round: true, opacity: 0.55 })];
    case 'car': return car(w, d);
    case 'bay': return [p(0, 0, 0.33, d, 0, 0.02, C.white), p(w - 0.33, 0, w, d, 0, 0.02, C.white), p(0.33, 0, w - 0.33, 0.33, 0, 0.02, C.white)];
    case 'checkout': return [soft(0, 0, w, d, 0, h - 0.1, C.white, 0.08), p(-0.05, -0.05, w + 0.05, d + 0.05, h - 0.1, h, C.dark),
      p(w * 0.1, d * 0.2, w * 0.45, d * 0.8, h, h + 0.05, C.black), soft(w * 0.6, d * 0.25, w * 0.8, d * 0.6, h, h + 0.9, C.dark, 0.04)];
    case 'gondola': return [p(w * 0.02, d * 0.46, w * 0.98, d * 0.54, 0, h, C.chrome), p(0, 0, w, d, 0, 0.4, C.dark),
      ...Array.from({ length: 4 }, (_, i) => 0.9 + i * (h - 1.1) / 3).flatMap(y => [0, 1].map(back => p(0.05, back ? d * 0.54 : 0.05, w - 0.05, back ? d - 0.05 : d * 0.46, y, y + 0.06, C.white))),
      ...Array.from({ length: 3 }, (_, i) => 1.0 + i * (h - 1.1) / 3).flatMap((y, row) => [0, 1].map(back => p(0.15, back ? d * 0.6 : 0.15, w - 0.15, back ? d - 0.15 : d * 0.4, y, y + 0.7, [C.terracotta, C.navy, C.lightLeaf][row] ?? C.linen)))];
    case 'rack': return [post(0.15, d / 2, 0.06, 0, h, C.chrome), post(w - 0.15, d / 2, 0.06, 0, h, C.chrome), p(0.1, d / 2 - 0.04, w - 0.1, d / 2 + 0.04, h - 0.1, h, C.chrome),
      ...Array.from({ length: count(w - 0.6, 0.35) }, (_, i) => 0.3 + i * (w - 0.6) / count(w - 0.6, 0.35)).map((x, i) => soft(x, 0.15, x + 0.28, d - 0.15, h - 2.8, h - 0.2, [C.navy, C.fabric, C.terracotta, C.linen][i % 4] ?? C.fabric, 0.05))];
    case 'display': return [soft(0, 0, w, d, 0, h - 1.1, C.white, 0.05), p(0.05, 0.05, w - 0.05, d - 0.05, h - 1.1, h - 0.06, C.mirror, { opacity: 0.35 }), p(0, 0, w, d, h - 0.06, h, C.mirror, { opacity: 0.45 })];
    default: return null;
  }
}
