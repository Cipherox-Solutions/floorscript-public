import type { Rect } from './layout.ts';
import type { Roof, RoofExtra, Side } from './model.ts';

/** A point of a roof: x and z on the plot (z is the plan's y), y the height above the top of the walls. */
export type Point3 = readonly [number, number, number];
/** One flat face of a roof: a slope, or a wall it raises (a gable end, a parapet). */
export interface RoofFace { readonly points: readonly Point3[]; readonly kind: 'roof' | 'wall' | 'glass' }

/** The slope's rise per foot of run: "6/12" or "30deg"; defaults by roof type. */
export function pitchOf(text: string | undefined, type: Roof['type']): number | null {
  if (!text) return type === 'flat' ? 0 : type === 'shed' ? 3 / 12 : 6 / 12;
  const ratio = /^(\d*\.?\d+)\/(\d*\.?\d+)$/.exec(text);
  if (ratio) return parseFloat(ratio[1] ?? '0') / parseFloat(ratio[2] ?? '12');
  const degrees = /^(\d*\.?\d+)(deg|°)$/i.exec(text);
  if (degrees) return Math.tan(parseFloat(degrees[1] ?? '0') * Math.PI / 180);
  return null;
}

/** Height of the ridge (or the high side) above the top of the walls. */
export function roofHeight(roof: Roof, rect: Rect): number {
  if (roof.type === 'flat') return roof.parapet;
  const alongX = ridgeAlongX(roof, rect);
  if (roof.type === 'shed') return (roof.slope === 'n' || roof.slope === 's' ? rect.height : rect.width) * roof.pitch;
  return (alongX ? rect.height : rect.width) / 2 * roof.pitch;
}

const ridgeAlongX = (roof: Roof, rect: Rect): boolean => (roof.ridge ? roof.ridge === 'e-w' : rect.width >= rect.height);

/**
 * The faces of a roof over a rectangular footprint (plot coordinates). Slopes run past the walls by the
 * overhang, dropping below the wall top as they go; gable ends and parapets stand on the wall line.
 */
export function roofFaces(roof: Roof, rect: Rect): RoofFace[] {
  return [...mainFaces(roof, rect), ...roof.extras.flatMap(extra => extraFaces(roof, rect, extra))];
}

/** Whether there is a slope running up from that side's wall (a gable end has none). */
export function hasSlope(roof: Roof, rect: Rect, side: Side): boolean {
  if (roof.type === 'hip') return true;
  if (roof.type === 'shed') return side === roof.slope;
  if (roof.type !== 'gable') return false;
  return ridgeAlongX(roof, rect) ? side === 'n' || side === 's' : side === 'e' || side === 'w';
}

/**
 * A dormer or cross gable in wall coordinates: s along the wall from its west or north end, d inward from the
 * wall line, y above the wall top. The main slope over that wall is y = d × pitch.
 */
function extraFaces(roof: Roof, rect: Rect, extra: RoofExtra): RoofFace[] {
  if (!hasSlope(roof, rect, extra.side) || roof.pitch <= 0) return [];
  const length = extra.side === 'n' || extra.side === 's' ? rect.width : rect.height;
  const width = Math.min(extra.width, length), a = Math.max(0, Math.min(length - width, extra.at ?? (length - width) / 2)), b = a + width, m = (a + b) / 2;
  const p = roof.pitch, o = roof.overhang;
  const at = (s: number, y: number, d: number): Point3 => extra.side === 's' ? [rect.x + s, y, rect.y + rect.height - d] : extra.side === 'n' ? [rect.x + s, y, rect.y + d]
    : extra.side === 'e' ? [rect.x + rect.width - d, y, rect.y + s] : [rect.x + d, y, rect.y + s];
  const face = (kind: RoofFace['kind'], points: readonly (readonly [number, number, number])[]): RoofFace => ({ kind, points: points.map(([s, y, d]) => at(s, y, d)) });
  if (extra.kind === 'crossgable') {
    const rise = width / 2 * p;
    return [
      face('wall', [[a, 0, 0], [b, 0, 0], [m, rise, 0]]),
      face('roof', [[a, 0, -o], [m, rise, -o], [m, rise, width / 2], [a, 0, 0]]),
      face('roof', [[b, 0, -o], [m, rise, -o], [m, rise, width / 2], [b, 0, 0]]),
      face('glass', [[m - width * 0.14, rise * 0.18, -0.03], [m + width * 0.14, rise * 0.18, -0.03], [m + width * 0.14, rise * 0.48, -0.03], [m - width * 0.14, rise * 0.48, -0.03]]),
    ];
  }
  // Front wall a little way up the slope, a small gable on it, cheeks and roof running back into the main roof.
  const front = 2, base = front * p, tall = 3.5, eaves = base + tall, ridge = eaves + width / 2 * Math.max(p, 0.5);
  return [
    face('wall', [[a, base, front], [b, base, front], [b, eaves, front], [m, ridge, front], [a, eaves, front]]),
    face('glass', [[a + 0.6, base + 0.8, front - 0.03], [b - 0.6, base + 0.8, front - 0.03], [b - 0.6, eaves - 0.3, front - 0.03], [a + 0.6, eaves - 0.3, front - 0.03]]),
    face('wall', [[a, base, front], [a, eaves, front], [a, eaves, eaves / p]]),
    face('wall', [[b, base, front], [b, eaves, front], [b, eaves, eaves / p]]),
    face('roof', [[a - 0.4, eaves - 0.1, front - 0.6], [m, ridge, front - 0.6], [m, ridge, ridge / p], [a - 0.4, eaves - 0.1, eaves / p]]),
    face('roof', [[b + 0.4, eaves - 0.1, front - 0.6], [m, ridge, front - 0.6], [m, ridge, ridge / p], [b + 0.4, eaves - 0.1, eaves / p]]),
  ];
}

function mainFaces(roof: Roof, rect: Rect): RoofFace[] {
  const x0 = rect.x, x1 = rect.x + rect.width, z0 = rect.y, z1 = rect.y + rect.height;
  const o = roof.overhang, p = roof.pitch, eave = -o * p;
  if (roof.type === 'flat') {
    const h = roof.parapet;
    const wall = (a: Point3, b: Point3): RoofFace => ({ kind: 'wall', points: [a, b, [b[0], h, b[2]], [a[0], h, a[2]]] });
    return [
      { kind: 'roof', points: [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]] },
      ...(h > 0 ? [wall([x0, 0, z0], [x1, 0, z0]), wall([x1, 0, z0], [x1, 0, z1]), wall([x1, 0, z1], [x0, 0, z1]), wall([x0, 0, z1], [x0, 0, z0])] : []),
    ];
  }
  if (roof.type === 'shed') {
    // Rises away from the low side: a single slope, a tall wall on the high side, triangles at the ends.
    const low = roof.slope;
    const height = (x: number, z: number): number => {
      const distance = low === 's' ? z1 - z : low === 'n' ? z - z0 : low === 'e' ? x1 - x : x - x0;
      return distance * p;
    };
    const at = (x: number, z: number): Point3 => [x, height(x, z), z];
    const faces: RoofFace[] = [{ kind: 'roof', points: [at(x0 - o, z0 - o), at(x1 + o, z0 - o), at(x1 + o, z1 + o), at(x0 - o, z1 + o)] }];
    const wall = (ax: number, az: number, bx: number, bz: number): RoofFace => ({ kind: 'wall', points: [[ax, 0, az], [bx, 0, bz], at(bx, bz), at(ax, az)] });
    faces.push(wall(x0, z0, x1, z0), wall(x1, z0, x1, z1), wall(x1, z1, x0, z1), wall(x0, z1, x0, z0));
    // The wall on the low side has no height: leave it out.
    return faces.filter(face => face.kind === 'roof' || face.points.some(point => point[1] > 1e-3));
  }
  const alongX = ridgeAlongX(roof, rect);
  if (roof.type === 'gable') {
    if (alongX) {
      const zm = (z0 + z1) / 2, h = rect.height / 2 * p;
      return [
        { kind: 'roof', points: [[x0 - o, eave, z0 - o], [x1 + o, eave, z0 - o], [x1 + o, h, zm], [x0 - o, h, zm]] },
        { kind: 'roof', points: [[x0 - o, h, zm], [x1 + o, h, zm], [x1 + o, eave, z1 + o], [x0 - o, eave, z1 + o]] },
        { kind: 'wall', points: [[x0, 0, z0], [x0, 0, z1], [x0, h, zm]] },
        { kind: 'wall', points: [[x1, 0, z0], [x1, 0, z1], [x1, h, zm]] },
      ];
    }
    const xm = (x0 + x1) / 2, h = rect.width / 2 * p;
    return [
      { kind: 'roof', points: [[x0 - o, eave, z0 - o], [xm, h, z0 - o], [xm, h, z1 + o], [x0 - o, eave, z1 + o]] },
      { kind: 'roof', points: [[xm, h, z0 - o], [x1 + o, eave, z0 - o], [x1 + o, eave, z1 + o], [xm, h, z1 + o]] },
      { kind: 'wall', points: [[x0, 0, z0], [x1, 0, z0], [xm, h, z0]] },
      { kind: 'wall', points: [[x0, 0, z1], [x1, 0, z1], [xm, h, z1]] },
    ];
  }
  // Hip: four slopes meeting at a ridge along the long side (a point on a square).
  if (alongX) {
    const zm = (z0 + z1) / 2, half = rect.height / 2, h = half * p;
    const a = Math.min(x0 + half, (x0 + x1) / 2), b = Math.max(x1 - half, (x0 + x1) / 2);
    return [
      { kind: 'roof', points: [[x0 - o, eave, z0 - o], [x1 + o, eave, z0 - o], [b, h, zm], [a, h, zm]] },
      { kind: 'roof', points: [[a, h, zm], [b, h, zm], [x1 + o, eave, z1 + o], [x0 - o, eave, z1 + o]] },
      { kind: 'roof', points: [[x0 - o, eave, z1 + o], [x0 - o, eave, z0 - o], [a, h, zm]] },
      { kind: 'roof', points: [[x1 + o, eave, z0 - o], [x1 + o, eave, z1 + o], [b, h, zm]] },
    ];
  }
  const xm = (x0 + x1) / 2, half = rect.width / 2, h = half * p;
  const a = Math.min(z0 + half, (z0 + z1) / 2), b = Math.max(z1 - half, (z0 + z1) / 2);
  return [
    { kind: 'roof', points: [[x0 - o, eave, z0 - o], [xm, h, a], [xm, h, b], [x0 - o, eave, z1 + o]] },
    { kind: 'roof', points: [[xm, h, a], [x1 + o, eave, z0 - o], [x1 + o, eave, z1 + o], [xm, h, b]] },
    { kind: 'roof', points: [[x0 - o, eave, z0 - o], [x1 + o, eave, z0 - o], [xm, h, a]] },
    { kind: 'roof', points: [[x1 + o, eave, z1 + o], [x0 - o, eave, z1 + o], [xm, h, b]] },
  ];
}
