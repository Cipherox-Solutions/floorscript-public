import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { bed, chair, facingBack, modelParts, moved, type Part } from './models.ts';
import { CABINETS, FRAME_COLORS, MATERIAL_BY_KEYWORD, type Front } from '../engine/catalog.ts';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { surfaceMaterial, tinted } from './textures.ts';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { Compiled } from '../engine/compile.ts';
import { baseHeight } from '../engine/clash.ts';
import { sharedSides, standsAlone, openAreasOf, openingOf, porchPosts, wallBand, type Rect, type Boundary, type FloorLayout, type PlacedItem, type PlacedOpening, type PlacedSpace, type PlacedWallFinish, type PlacedSiteItem, type WallBand } from '../engine/layout.ts';
import type { Construction, Finish, Point, Side } from '../engine/model.ts';
import type { Layer } from '../engine/sheets.ts';
import { isHandHeld, typing } from '../app/hand.ts';
import { roofFaces, type Point3 } from '../engine/roof.ts';
import { ESCALATOR_TRUSS, headroomUnder, SOFFIT, type Incline, type StairMaterial, type StairPlan } from '../engine/stairs.ts';
import { levelElevations } from '../render/elevation.ts';
import { standingStretches } from '../engine/cuts.ts';
import { batch, BatchMesh, liftOut, pickOf, pieceGeometry, putBack, type Lifted } from './batch.ts';

/** Plan (x right, y down) maps to three (x, z); y is up. Units are feet. */
export interface SceneOptions {
  readonly layers: ReadonlySet<Layer>;
  /** Draw levels up to this one (basements are below 0). */
  readonly topLevel: number;
  /** Show the floor at topLevel alone, standing on the ground, with nothing above it. */
  readonly only?: boolean;
  /** Walls cut at 4ft to look inside, like a dollhouse. */
  readonly cutaway: boolean;
  /** Night sky, the plan's ceiling lights lit. */
  readonly evening: boolean;
  /** Draw ceilings (the walk-through). */
  readonly ceilings: boolean;
  /** Draw what closes the rooms from above: the roof, top slabs, porch roofs, gratings. */
  readonly roof: boolean;
  /** Only the structure: columns, posts, beams, slabs and footings. */
  readonly frame: boolean;
}

/** What a click in 3D landed on, in plan terms. */
export type Pick =
  | { readonly kind: 'space' | 'opening' | 'item'; readonly floorIndex: number; readonly line: number }
  | { readonly kind: 'wall'; readonly floorIndex: number; readonly line: number; readonly side: Side }
  | { readonly kind: 'site'; readonly index: number; readonly line: number }
  /** A car on a driveway or in a bay: draggable like furniture. */
  | { readonly kind: 'car'; readonly line: number }
  | { readonly kind: 'line'; readonly line: number };

/** A wall's footprint in world x/z, for walking into it. */
interface Collider { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number }
/** Eye height of a standing adult, walking pace, and how close a wall may come. */
const EYE = 5.5, WALK_SPEED = 4.5, BODY = 0.7, ORBIT_FOV = 40;
/** Toward the sun: from the north-west, high. */
const SUN_DIRECTION = new THREE.Vector3(-0.6, 1.4, -0.4).normalize();
/** Walking shows about 85° across, whatever the shape of the pane, without stretching it past 75° up and down. */
const walkFov = (aspect: number): number => Math.min(75, Math.max(55, 2 * Math.atan(Math.tan(85 * Math.PI / 360) / aspect) * 180 / Math.PI));

const SLAB = 0.5, DOOR_HEAD = 7, WINDOW_SILL = 3, WINDOW_HEIGHT = 4, RAIL = 3.5, CUT = 4;
/** Exterior walls without cladding show what the construction is usually finished with. */
const CONSTRUCTION_FINISH: Readonly<Record<Construction, Finish>> = { wood: 'wood', masonry: 'plaster', concrete: 'concrete', steel: 'metal' };
const materialColor = (keyword: Finish): number => new THREE.Color(MATERIAL_BY_KEYWORD.get(keyword)?.color ?? '#c9a77c').getHex();

/** How shiny a flat colour is: metal and ceramic catch the light, fabric does not. */
const SURFACE: ReadonlyMap<number, { readonly roughness: number; readonly metalness: number }> = new Map([
  [0xc9ccd0, { roughness: 0.3, metalness: 0.7 }], [0x6b6e73, { roughness: 0.35, metalness: 0.6 }], [0x35383c, { roughness: 0.4, metalness: 0.2 }],
  [0x1b1c1e, { roughness: 0.25, metalness: 0.1 }], [0xf6f6f4, { roughness: 0.25, metalness: 0 }], [0x111214, { roughness: 0.15, metalness: 0.2 }],
  [0x2b2d31, { roughness: 0.4, metalness: 0.5 }], [0xe8e4dd, { roughness: 0.95, metalness: 0 }], [0xbcb2a3, { roughness: 0.95, metalness: 0 }], [0xa9c4d2, { roughness: 0.08, metalness: 0.45 }], [0xe9e9ec, { roughness: 0.2, metalness: 0.4 }],
]);
const material = (() => {
  const cache = new Map<string, THREE.MeshStandardMaterial>();
  return (color: number, opacity = 1, twoSided = false): THREE.MeshStandardMaterial => {
    const key = `${color}|${opacity}|${twoSided}`;
    let found = cache.get(key);
    if (!found) {
      const surface = SURFACE.get(color) ?? { roughness: 0.75, metalness: 0 };
      found = new THREE.MeshStandardMaterial({ color, roughness: opacity < 1 ? 0.05 : surface.roughness, metalness: surface.metalness, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, side: twoSided ? THREE.DoubleSide : THREE.FrontSide });
      cache.set(key, found);
    }
    return found;
  };
})();
/** Evening lights cost a draw each: the first this many in a scene shine, the rest only glow. */
let lightBudget = 0;
const LIGHT_BUDGET = 24;
function glowLight(group: THREE.Object3D, x: number, y: number, z: number, intensity: number, distance: number): void {
  if (lightBudget <= 0) return;
  lightBudget--;
  const light = new THREE.PointLight(0xffd29a, intensity, distance, 1.8);
  light.position.set(x, y, z);
  group.add(light);
}
/** One material per look, made once: a batch draws each material once, so a material per lamp would be a draw per lamp. */
const shared = (() => {
  const cache = new Map<string, THREE.MeshStandardMaterial>();
  return (key: string, make: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    let found = cache.get(key);
    if (!found) { found = make(); cache.set(key, found); }
    return found;
  };
})();
const lamp = (evening: boolean): THREE.MeshStandardMaterial => shared(`lamp|${evening}`, () => new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffd89a, emissiveIntensity: evening ? 1.8 : 0.25, roughness: 0.3 }));

const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe3ee, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false, envMapIntensity: 1.4 });

function tag<T extends THREE.Object3D>(object: T, pick: Pick | undefined): T {
  if (pick) object.traverse(node => { node.userData['pick'] = pick; });
  return object;
}

function texturedSlab(group: THREE.Group, keyword: string, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, pick?: Pick): void {
  const width = x1 - x0, depth = z1 - z0;
  if (width <= 1e-3 || depth <= 1e-3) return;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, y1 - y0, depth), surfaceMaterial(keyword, width, depth));
  mesh.position.set(x0 + width / 2, (y0 + y1) / 2, z0 + depth / 2);
  mesh.receiveShadow = true;
  group.add(tag(mesh, pick));
}

/** A hollow bowl 1 across and 1 high, centred on the middle of its height. */
const BOWL = [[0, 0], [0.26, 0], [0.4, 0.18], [0.48, 0.55], [0.5, 1], [0.45, 1], [0.41, 0.62], [0.3, 0.3], [0, 0.22]].map(([x = 0, y = 0]) => new THREE.Vector2(x, y - 0.5));

function partGeometry(part: Part, width: number, height: number, depth: number): THREE.BufferGeometry {
  if (part.bowl) return new THREE.LatheGeometry(BOWL, 40).scale(width, height, depth);
  if (part.ball) return new THREE.SphereGeometry(0.5, 28, 20).scale(width, height, depth);
  if (part.disc === 'z') return new THREE.CylinderGeometry(0.5, 0.5, 1, 40).rotateX(Math.PI / 2).scale(width, height, depth);
  if (part.disc === 'x') return new THREE.CylinderGeometry(0.5, 0.5, 1, 32).rotateZ(Math.PI / 2).scale(width, height, depth);
  if (part.round) return new THREE.CylinderGeometry(0.5, 0.5, height, 40).scale(width, 1, depth);
  if (part.soft) return new RoundedBoxGeometry(width, height, depth, 3, Math.min(part.soft, width / 2 - 1e-3, height / 2 - 1e-3, depth / 2 - 1e-3));
  return new THREE.BoxGeometry(width, height, depth);
}

function box(group: THREE.Group, part: Part, pick?: Pick, faces?: THREE.Material | THREE.Material[]): THREE.Mesh | null {
  const width = part.x1 - part.x0, height = part.y1 - part.y0, depth = part.z1 - part.z0;
  if (width <= 1e-3 || height <= 1e-3 || depth <= 1e-3) return null;
  const shape = partGeometry(part, width, height, depth);
  const mesh = new THREE.Mesh(shape, faces ?? material(part.color, part.opacity, part.bowl));
  mesh.position.set(part.x0 + width / 2, part.y0 + height / 2, part.z0 + depth / 2);
  mesh.castShadow = (part.opacity ?? 1) === 1 && faces !== glass;
  mesh.receiveShadow = true;
  group.add(tag(mesh, pick));
  return mesh;
}

/** Item shapes in the item's own frame: width along x, back at z = 0. */
const BODY_COLORS: ReadonlySet<number> = new Set([0xd8d2c8, 0xe8e4dd, 0xb58a5c, 0x6e4f33, 0xf6f6f4, 0xf2efe9, 0x2f3646, 0xe9e4da, 0xd9c2a0, 0xc0704e, 0xbcb2a3]);

/** The item's shape in the look picked, painted its colour when it has one. */
function styledParts(placed: PlacedItem): Part[] {
  const { item, width: w, depth: d } = placed, keyword = item.entry.keyword, style = item.style, h = item.entry.height;
  const p = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number, opacity?: number): Part =>
    (opacity === undefined ? { x0, z0, x1, z1, y0, y1, color } : { x0, z0, x1, z1, y0, y1, color, opacity });
  const wood = 0xb58a5c, darkWood = 0x6e4f33, screen = 0x111214, fabric = 0xe8e4dd;
  let parts: Part[] | null = null;
  if (keyword === 'tv' && style === 'wall') parts = [p(0, 0, w, 0.18, 0, 2.7, screen)];
  if (keyword === 'tv' && style === 'stand') parts = [p(w * 0.46, d * 0.3, w * 0.54, d * 0.5, 0, 3, 0x35383c), p(w * 0.3, 0.1, w * 0.7, d - 0.1, 0, 0.12, 0x35383c), p(0, d * 0.3, w, d * 0.42, 2.6, 4.9, screen)];
  if (keyword === 'mirror' && style === 'wall') parts = [p(0, 0, w, 0.1, 0, 3, darkWood), p(0.12, 0.1, w - 0.12, 0.13, 0.12, 2.88, 0xbfd9e6)];
  if (keyword === 'painting') {
    const frames = style === 'gallery' ? [0, 1, 2].map(i => [i * w / 3 + 0.15, (i + 1) * w / 3 - 0.15] as const) : [[0, w] as const];
    parts = frames.flatMap(([a, b], i) => [p(a, 0, b, 0.08, 0, h, 0x26272a), p(a + 0.15, 0.08, b - 0.15, 0.11, 0.15, h - 0.15, item.color ? parseInt(item.color.slice(1), 16) : [0x7fa6b8, 0xc8a27c, 0x8fa889][i % 3] ?? 0x7fa6b8)]);
  }
  if (keyword === 'desk' && style === 'lshape') parts = [p(0, 0, w, 1.8, h - 0.15, h, wood), p(w - 1.8, 1.8, w, d, h - 0.15, h, wood), p(0, 0, 0.15, 1.8, 0, h - 0.15, darkWood), p(w - 0.15, 0, w, d, 0, h - 0.15, darkWood)];
  if (keyword === 'desk' && style === 'drawers') parts = [p(0, 0, w, d, h - 0.15, h, wood), p(w - 1.4, 0.05, w - 0.05, d - 0.05, 0, h - 0.15, darkWood), p(0, 0, 0.15, d, 0, h - 0.15, darkWood)];
  if (keyword === 'chair' && style === 'lounge') parts = [p(0, 0, w, d, 0.6, 1.4, fabric), p(0, 0, w, 0.5, 1.4, 3, fabric), p(0, 0.5, 0.35, d, 1.4, 2, fabric), p(w - 0.35, 0.5, w, d, 1.4, 2, fabric)];
  if (keyword === 'fireplace' && style === 'modern') parts = [p(0, 0, w, d, 0, 3.4, 0x35383c), p(w * 0.1, d - 0.05, w * 0.9, d + 0.03, 1.1, 2, 0x111214), p(w * 0.18, d - 0.02, w * 0.82, d + 0.06, 1.15, 1.4, 0xff9a3c)];
  if (keyword === 'plant' && style === 'palm') parts = [p(w * 0.3, d * 0.3, w * 0.7, d * 0.7, 0, 1.2, 0xe3ded6), p(w * 0.47, d * 0.47, w * 0.53, d * 0.53, 1.2, 4.6, 0x8a6a42), p(0, d * 0.4, w, d * 0.6, 4.5, 4.7, 0x5b8a4b), p(w * 0.4, 0, w * 0.6, d, 4.6, 4.8, 0x5b8a4b)];
  if (keyword === 'rug' && style !== 'plain') parts = [p(0, 0, w, d, 0, 0.03, 0xe9e4da), ...(style === 'bordered' ? [p(0.4, 0.4, w - 0.4, d - 0.4, 0.03, 0.035, 0x8d7f6a), p(0.6, 0.6, w - 0.6, d - 0.6, 0.035, 0.04, 0xe9e4da)] : Array.from({ length: Math.floor(w / 1.2) }, (_, i) => p(0.5 + i * 1.2, 0, 0.9 + i * 1.2, d, 0.03, 0.035, 0x8d7f6a)))];
  if (CABINETS.has(keyword)) parts = cabinetParts(placed);
  if (keyword === 'fridge') parts = fridgeParts(item.variant, w, d, h);
  if (keyword === 'stove') parts = stoveParts(w, d, h, item.color);
  parts ??= lookParts(keyword, style, w, d, h) ?? modelParts(placed) ?? itemParts(keyword, w, d, h);
  if (keyword === 'table' && (style === 'glass' || style === 'marble')) parts = parts.map(part => (part.y1 >= h - 0.05 && part.x1 - part.x0 > w * 0.9 ? { ...part, color: style === 'glass' ? 0xbfd9e6 : 0xece8e1, ...(style === 'glass' ? { opacity: 0.45 } : {}) } : part));
  if (keyword === 'coffeetable' && style === 'glass') parts = parts.map(part => (part.y1 > 1.2 ? { ...part, color: 0xbfd9e6, opacity: 0.45 } : part));
  // A microwave with nothing under it hangs on a shelf, rather than in the air.
  if (keyword === 'microwave' && placed.stands === null && !item.setIn) parts = [...parts, p(-0.1, 0, w + 0.1, d, -0.12, 0, wood)];
  if (!item.color) return parts;
  const paint = parseInt(item.color.slice(1), 16);
  return parts.map(part => (BODY_COLORS.has(part.color) ? { ...part, color: paint } : part));
}

/** Takes a box-shaped hole (a window behind upper cabinets) out of parts, keeping what is round it. */
function carve(parts: readonly Part[], from: number, to: number, bottom: number, top: number): Part[] {
  return parts.flatMap(part => {
    if (part.x1 <= from || part.x0 >= to || part.y1 <= bottom || part.y0 >= top) return [part];
    const a = Math.max(part.x0, from), b = Math.min(part.x1, to);
    return [{ ...part, x1: a }, { ...part, x0: b }, { ...part, x0: a, x1: b, y1: bottom }, { ...part, x0: a, x1: b, y0: top }].filter(each => each.x1 - each.x0 > 0.03 && each.y1 - each.y0 > 0.03);
  });
}

/** Colours of the clothes on a rail. */
const CLOTHES = [0x8c6f7a, 0x7d8590, 0xd9d6cf, 0x4a5560, 0x9a7b55, 0x6b7f6e];

/** A cabinet run or wardrobe: a carcass and a front per bay, left to right as you face it, around its cuts. */
function cabinetParts(placed: PlacedItem): Part[] {
  const { item, width: w, depth: d } = placed, keyword = item.entry.keyword, h = item.entry.height, look = item.style ?? 'flat';
  const p = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number, opacity?: number): Part =>
    (opacity === undefined ? { x0, z0, x1, z1, y0, y1, color } : { x0, z0, x1, z1, y0, y1, color, opacity });
  const round = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number): Part => ({ x0, z0, x1, z1, y0, y1, color, round: true });
  const counter = keyword === 'counter' || keyword === 'island', wardrobe = keyword === 'wardrobe', upper = keyword === 'uppercabinet';
  const body = wardrobe ? 0xb58a5c : counter ? 0xd8d2c8 : 0xf2efe9, handle = 0x26272a, steel = 0xc9ccd0, dark = 0x111214, shelf = 0xc8a97e, inside = 0x3a332d;
  // Toe kick under what stands on the floor; a worktop on counters; top cupboards over a wardrobe with a loft.
  const low = upper ? 0 : 0.3, main = item.loft ? Math.min(h, DOOR_HEAD) : h, top = counter ? h - 0.15 : main, face = d - 0.08;
  const all = item.loft ? main + item.loft : h;
  let parts: Part[] = [];
  const panel = (x0: number, x1: number, y0: number, y1: number, index = 0): void => {
    if (x1 - x0 < 0.1 || y1 - y0 < 0.1) return;
    // Sliding doors run on two tracks, one in front of the other.
    if (look === 'sliding') { const at = index % 2 ? face + 0.08 : face; parts.push(p(x0 - 0.04, at, x1 + 0.04, at + 0.07, y0, y1, body), p(x0 - 0.04, at + 0.07, x0, at + 0.08, y0, y1, steel)); return; }
    if (look === 'shaker' && x1 - x0 > 0.6 && y1 - y0 > 0.6) {
      const rim = 0.2;
      parts.push(p(x0, face, x1, face + 0.03, y0, y1, body), p(x0, face, x0 + rim, d, y0, y1, body), p(x1 - rim, face, x1, d, y0, y1, body), p(x0 + rim, face, x1 - rim, d, y0, y0 + rim, body), p(x0 + rim, face, x1 - rim, d, y1 - rim, y1, body));
    } else if (look === 'slatted') {
      parts.push(p(x0, face, x1, face + 0.03, y0, y1, body));
      for (let x = x0; x < x1 - 0.05; x += 0.28) parts.push(p(x, face, Math.min(x1, x + 0.22), d, y0, y1, body));
    } else parts.push(p(x0, face, x1, d, y0, y1, body));
  };
  const pull = (x: number, y: number, across: boolean): void => {
    if (look === 'sliding') return;
    parts.push(across ? p(x - 0.3, d, x + 0.3, d + 0.09, y - 0.04, y + 0.04, handle) : p(x - 0.04, d, x + 0.04, d + 0.09, y - 0.3, y + 0.3, handle));
  };
  /** An open box: back, sides, floor and top. */
  const shell = (a: number, b: number, y0: number, y1: number, back: number): void => {
    parts.push(p(a, 0, b, 0.08, y0, y1, back), p(a, 0, a + 0.08, d, y0, y1, body), p(b - 0.08, 0, b, d, y0, y1, body), p(a, 0, b, d, y0, y0 + 0.08, body), p(a, 0, b, d, y1 - 0.08, y1, body));
  };
  const board = (a: number, b: number, y: number, color = shelf): void => { parts.push(p(a + 0.08, 0.08, b - 0.08, face, y, y + 0.06, color)); };
  const gap = 0.05;
  const drawer = (a: number, b: number, from: number, to: number): void => { parts.push(p(a, 0, b, face, from, to, body)); panel(a + gap, b - gap, from + gap / 2, to - gap / 2); pull((a + b) / 2, (from + to) / 2, true); };
  const bayParts = (bay: Front, a: number, b: number, index: number): void => {
    const x0 = a + gap, x1 = b - gap, y0 = low + gap, y1 = top - gap, mid = (a + b) / 2, tall = top - low;
    // Handles sit by the floor on wall cupboards, at hand height on a wardrobe, else by the worktop.
    const grip = upper ? y0 + 0.45 : wardrobe ? 3.4 : y1 - 0.45;
    if (bay === 'open' || bay === 'glass') {
      shell(a, b, low, top, wardrobe ? inside : body);
      const shelves = wardrobe ? [0.2, 0.4, 0.6, 0.8] : [1 / 3, 2 / 3];
      for (const at of shelves) board(a, b, low + tall * at);
      if (bay === 'glass') { parts.push(p(x0, face, x0 + 0.12, d, y0, y1, body), p(x1 - 0.12, face, x1, d, y0, y1, body), p(x0, face, x1, d, y0, y0 + 0.12, body), p(x0, face, x1, d, y1 - 0.12, y1, body), p(x0 + 0.12, d - 0.04, x1 - 0.12, d - 0.02, y0 + 0.12, y1 - 0.12, 0xbfd9e6, 0.3)); pull(x1 - 0.06, grip, false); }
      return;
    }
    if (bay === 'hanging') {
      // A shelf with boxes, the rail with clothes, a drawer, then shoes at the bottom.
      shell(a, b, low, top, inside);
      const high = top - 0.9, rail = high - 0.2, floorOfRail = low + 1.9;
      board(a, b, high);
      parts.push(p(a + 0.2, 0.15, Math.min(b - 0.2, a + 1.4), face - 0.3, high + 0.06, high + 0.5, 0x35383c), p(a + 0.08, d * 0.48, b - 0.08, d * 0.52, rail, rail + 0.05, steel));
      for (let i = 0, x = a + 0.18; x < b - 0.3; i++, x += 0.24) parts.push(p(x, 0.3, x + 0.15, face - 0.15, rail - 2.4 - (i % 3) * 0.35, rail - 0.08, CLOTHES[i % CLOTHES.length] ?? body));
      board(a, b, floorOfRail);
      drawer(a + 0.08, b - 0.08, low + 0.9, floorOfRail);
      board(a, b, low + 0.45);
      for (let x = a + 0.25; x < b - 0.7; x += 0.75) parts.push(p(x, 0.5, x + 0.22, face - 0.1, low + 0.08, low + 0.3, 0x2b2d31), p(x + 0.28, 0.5, x + 0.5, face - 0.1, low + 0.08, low + 0.3, 0x2b2d31));
      return;
    }
    if (bay === 'shoes') {
      shell(a, b, low, top, inside);
      for (let y = low + 0.08, row = 0; y < top - 0.6; y += 0.7, row++) {
        if (row) board(a, b, y - 0.06);
        for (let x = a + 0.2; x < b - 0.6; x += 0.7) parts.push(p(x, 0.5, x + 0.2, face - 0.1, y, y + 0.22, CLOTHES[(row + 1) % CLOTHES.length] ?? handle), p(x + 0.26, 0.5, x + 0.46, face - 0.1, y, y + 0.22, CLOTHES[(row + 1) % CLOTHES.length] ?? handle));
      }
      return;
    }
    if (bay === 'carousel') {
      // Round shelves turning on a post.
      const across = Math.min(b - a, d) * 0.96, depthMid = d / 2;
      parts.push(p(a, 0, b, 0.08, low, top, inside), round(mid - 0.07, depthMid - 0.07, mid + 0.07, depthMid + 0.07, low, top, steel));
      for (const at of [0, 0.24, 0.48, 0.72, 0.96]) parts.push(round(mid - across / 2, depthMid - across / 2, mid + across / 2, depthMid + across / 2, low + tall * at, low + tall * at + 0.08, shelf));
      return;
    }
    if (bay === 'vent') {
      // The exhaust: a boxed hood standing proud, grooved, with its steel intake underneath.
      parts.push(p(a, 0, b, d + 0.4, low + 0.25, top, body), p(a + 0.08, 0, b - 0.08, d + 0.36, low, low + 0.25, steel));
      for (let x = a + 0.25; x < b - 0.2; x += 0.35) parts.push(p(x, d + 0.4, x + 0.06, d + 0.43, low + 0.4, top - 0.1, handle));
      return;
    }
    if (bay === 'drawers') { const count = wardrobe ? 5 : 3; for (let i = 0; i < count; i++) drawer(a, b, low + tall * i / count, low + tall * (i + 1) / count); return; }
    parts.push(p(a, 0, b, face, low, top, body));
    if (bay === 'door') { panel(x0, x1, y0, y1, index); pull(index % 2 ? x0 + 0.2 : x1 - 0.2, grip, false); }
    else if (bay === 'doors') { panel(x0, mid - gap / 2, y0, y1, index * 2); panel(mid + gap / 2, x1, y0, y1, index * 2 + 1); pull(mid - 0.18, grip, false); pull(mid + 0.18, grip, false); }
    else if (bay === 'mirror') { panel(x0, x1, y0, y1, index); parts.push(p(x0 + 0.15, d + (look === 'sliding' ? 0.07 : 0), x1 - 0.15, d + (look === 'sliding' ? 0.09 : 0.02), y0 + 0.4, y1 - 0.2, 0xbfd9e6)); pull(index % 2 ? x0 + 0.08 : x1 - 0.08, grip, false); }
    else if (bay === 'oven' || bay === 'microwave') {
      const from = low + tall * (bay === 'oven' ? 0.32 : 0.5), to = bay === 'oven' ? low + tall * 0.78 : y1;
      panel(x0, x1, y0, from - gap);
      if (to < y1) panel(x0, x1, to + gap, y1);
      parts.push(p(x0, face, x1, d + 0.01, from, to, steel), p(x0 + 0.15, d, x1 - 0.15, d + 0.02, from + 0.15, to - 0.3, dark), p(x0 + 0.2, d, x1 - 0.2, d + 0.1, to - 0.2, to - 0.12, handle));
      pull(mid, from - 0.35, true);
    } else panel(x0, x1, y0, y1, index);
  };
  /** A row of plain cupboard doors, about one every 2ft: top cupboards, and the stretch over a door. */
  const cupboards = (from: number, to: number, y0: number, y1: number): void => {
    const count = Math.max(1, Math.round((to - from) / 2)), each = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const a = from + i * each;
      parts.push(p(a, 0, a + each, face, y0, y1, body));
      panel(a + gap, a + each - gap, y0 + gap, y1 - gap, i);
      if (y1 - y0 > 0.9) pull(i % 2 ? a + 0.25 : a + each - 0.25, y0 + 0.42, false);
    }
  };

  // Bays are laid in the stretches a door leaves, in proportion to their length.
  const stretches = standingStretches(placed), standing = stretches.reduce((sum, each) => sum + each.to - each.from, 0);
  const given = item.fronts.length ? item.fronts : null, usual: readonly Front[] = look === 'open' ? ['hanging', 'open'] : ['door'];
  let used = 0;
  for (const { from, to } of stretches) {
    const length = to - from;
    if (counter) parts.push(p(from, 0, to, d + 0.08, top, h, 0x35383c));
    if (low) parts.push(p(from, 0, to, face - 0.2, 0, low, 0x35383c));
    // Too narrow to be a cupboard: a filler panel.
    if (length < 0.7) { parts.push(p(from, 0, to, d, low, top, body)); continue; }
    const count = Math.max(1, Math.round(given ? given.length * length / standing : length / (look === 'open' ? 2.5 : 2))), each = length / count;
    for (let i = 0; i < count; i++, used++) bayParts((given ?? usual)[used % (given ?? usual).length] ?? 'door', from + i * each, from + (i + 1) * each, used);
  }
  const base = item.entry.elevation ?? 0;
  // Over a door the run carries on as cupboards, up to where the bays end.
  for (const cut of placed.cuts) if (cut.bottom <= base + 0.05 && !counter && top - (cut.top - base) > 0.4) cupboards(cut.from, cut.to, cut.top - base, top);
  if (item.loft) cupboards(0, w, main, all);
  // Windows take only their own height out.
  for (const cut of placed.cuts) if (cut.bottom > base + 0.05) parts = carve(parts, cut.from, cut.to, cut.bottom - base, cut.top - base);
  return parts;
}

/** A range: oven door with its window and bar, knobs along the front, burners on a black top. */
function stoveParts(w: number, d: number, h: number, color: string | null): Part[] {
  const p = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, tint: number, round = false): Part => ({ x0, z0, x1, z1, y0, y1, color: tint, ...(round ? { round } : {}) });
  const body = color ? parseInt(color.slice(1), 16) : 0xc9ccd0, black = 0x1b1c1e, brass = 0xc8a75e;
  const knobs = Math.max(3, Math.round(w / 0.5));
  return [p(0, 0, w, d - 0.06, 0, h - 0.08, body), p(0, 0, w, d, h - 0.08, h, black),
    p(0.08, d - 0.06, w - 0.08, d, 0.55, h - 0.65, body), p(w * 0.2, d, w * 0.8, d + 0.01, 0.85, h - 1.15, black), p(w * 0.12, d, w * 0.88, d + 0.1, h - 0.85, h - 0.76, brass),
    p(0.08, d - 0.06, w - 0.08, d, 0.12, 0.45, body),
    ...Array.from({ length: knobs }, (_, i) => { const x = (i + 0.5) * w / knobs; return p(x - 0.08, d - 0.06, x + 0.08, d + 0.08, h - 0.42, h - 0.26, brass, true); }),
    ...[0.28, 0.72].flatMap(across => [0.3, 0.72].map(deep => p(w * across - 0.32, d * deep - 0.32, w * across + 0.32, d * deep + 0.32, h, h + 0.08, 0x4a4d52, true)))];
}

/** A fridge's doors and handles for its kind. */
function fridgeParts(variant: string | null, w: number, d: number, h: number): Part[] {
  const p = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number): Part => ({ x0, z0, x1, z1, y0, y1, color });
  const steel = 0xc9ccd0, handle = 0x35383c, half = w / 2;
  const doors: [number, number, number, number][] = variant === 'single' || variant === 'mini' ? [[0, w, 0, h]]
    : variant === 'sidebyside' ? [[0, half, 0, h], [half, w, 0, h]]
      : variant === 'french' ? [[0, half, h * 0.35, h], [half, w, h * 0.35, h], [0, w, 0, h * 0.35]]
        : [[0, w, h * 0.68, h], [0, w, 0, h * 0.68]];
  return [p(0, 0, w, d - 0.12, 0, h, 0x9ea2a8), ...doors.flatMap(([a, b, low, high]) => {
    // A full-width drawer has a bar across; a door one upright by its opening edge.
    const drawer = variant === 'french' && a === 0 && b === w, x = a === 0 && b < w ? b - 0.2 : a + 0.2;
    return [p(a + 0.03, d - 0.1, b - 0.03, d, low + 0.03, high - 0.03, steel),
      drawer ? p(w * 0.25, d, w * 0.75, d + 0.1, high - 0.3, high - 0.22, handle) : p(x - 0.04, d, x + 0.04, d + 0.1, low + (high - low) * 0.3, low + (high - low) * 0.75, handle)];
  })];
}

/** Shapes of the looks that differ from an item's usual one; null for the usual shape. */
function lookParts(keyword: string, style: string | null, w: number, d: number, h: number): Part[] | null {
  const p = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number, round = false): Part => ({ x0, z0, x1, z1, y0, y1, color, ...(round ? { round } : {}) });
  const fabric = 0xe8e4dd, wood = 0xb58a5c, darkWood = 0x6e4f33, white = 0xf6f6f4, steel = 0xc9ccd0, dark = 0x35383c;
  const legs = (top: number, inset = 0.15): Part[] => [[inset, inset], [w - inset - 0.15, inset], [inset, d - inset - 0.15], [w - inset - 0.15, d - inset - 0.15]].map(([x = 0, z = 0]) => p(x, z, x + 0.15, z + 0.15, 0, top, dark));
  switch (`${keyword} ${style ?? ''}`) {
    case 'sofa lshape': case 'sofa lshapeleft': case 'sofa ushape': {
      const seat = Math.min(3, d * 0.55, w * 0.4), back = 0.8, left = style !== 'lshape', right = style !== 'lshapeleft';
      return [p(0, 0, w, seat, 0, 1.4, fabric), p(0, 0, w, back, 1.4, h, fabric),
        ...(right ? [p(w - seat, seat, w, d, 0, 1.4, fabric), p(w - back, 0, w, d, 1.4, h, fabric)] : [p(w - 0.5, 0, w, seat, 1.4, 2.1, fabric)]),
        ...(left ? [p(0, seat, seat, d, 0, 1.4, fabric), p(0, 0, back, d, 1.4, h, fabric)] : [p(0, 0, 0.5, seat, 1.4, 2.1, fabric)])];
    }
    case 'sofa chesterfield': return [...legs(0.35), p(0, 0, w, d, 0.35, 1.4, fabric), p(0, 0, w, 0.8, 1.4, 2.4, fabric), p(0, 0, 0.75, d, 1.4, 2.4, fabric), p(w - 0.75, 0, w, d, 1.4, 2.4, fabric),
      ...Array.from({ length: Math.floor((w - 2) / 0.8) }, (_, i) => p(1.1 + i * 0.8, 0.8, 1.22 + i * 0.8, 0.86, 1.75, 1.87, darkWood, true))];
    case 'sofa modern': case 'armchair modern': return [...legs(0.7), p(0, 0, w, d, 0.7, 1.35, fabric), p(0, 0, w, 0.45, 1.35, h - 0.2, fabric)];
    case 'armchair wingback': return [...legs(0.4), p(0, 0, w, d, 0.4, 1.4, fabric), p(0, 0, w, 0.5, 1.4, 4, fabric), p(0, 0.5, 0.35, d * 0.55, 2.2, 3.8, fabric), p(w - 0.35, 0.5, w, d * 0.55, 2.2, 3.8, fabric), p(0, 0.5, 0.4, d, 1.4, 2.1, fabric), p(w - 0.4, 0.5, w, d, 1.4, 2.1, fabric)];
    case 'bed platform': return [p(-0.3, 0, w + 0.3, d + 0.3, 0, 0.6, wood), p(0.1, 0.3, w - 0.1, d - 0.1, 0.6, 1.3, white), p(0, 0, w, 0.25, 0.6, 2.4, wood), p(0.05, d * 0.4, w - 0.05, d - 0.05, 1.3, 1.45, 0x2f3646), p(0.3, 0.45, w / 2 - 0.15, 1.45, 1.3, 1.65, white), p(w / 2 + 0.15, 0.45, w - 0.3, 1.45, 1.3, 1.65, white)];
    case 'bed canopy': return [...bed(w, d), ...[[0, 0], [w - 0.2, 0], [0, d - 0.2], [w - 0.2, d - 0.2]].map(([x = 0, z = 0]) => p(x, z, x + 0.2, z + 0.2, 0, 7, darkWood)),
      p(0, 0, w, 0.2, 6.8, 7, darkWood), p(0, d - 0.2, w, d, 6.8, 7, darkWood), p(0, 0, 0.2, d, 6.8, 7, darkWood), p(w - 0.2, 0, w, d, 6.8, 7, darkWood)];
    case 'bed storage': return [...bed(w, d), ...[0.2, d / 2 + 0.1].flatMap(z => [p(-0.03, z, 0, z + d / 2 - 0.3, 0.2, 1, darkWood), p(w, z, w + 0.03, z + d / 2 - 0.3, 0.2, 1, darkWood)])];
    case 'chair office': return [p(w * 0.15, d * 0.47, w * 0.85, d * 0.53, 0, 0.2, dark), p(w * 0.47, d * 0.15, w * 0.53, d * 0.85, 0, 0.2, dark), p(w * 0.45, d * 0.45, w * 0.55, d * 0.55, 0.2, 1.4, steel, true), p(0.1, 0.1, w - 0.1, d - 0.1, 1.4, 1.75, dark, true), p(0.2, 0, w - 0.2, 0.25, 1.9, 3.6, dark)];
    case 'chair stool': return [p(w * 0.4, d * 0.4, w * 0.6, d * 0.6, 0, 2.2, steel, true), p(w * 0.15, d * 0.15, w * 0.85, d * 0.85, 0, 0.15, steel, true), p(0, 0, w, d, 2.2, 2.45, wood, true)];
    case 'table round': {
      const seat = chair(1.35, 1.35), turned = (parts: readonly Part[]): Part[] => parts.map(part => ({ ...part, x0: part.z0, x1: part.z1, z0: part.x0, z1: part.x1 }));
      return [p(w * 0.42, d * 0.42, w * 0.58, d * 0.58, 0.1, 2.3, darkWood, true), p(w * 0.25, d * 0.25, w * 0.75, d * 0.75, 0, 0.1, darkWood, true), p(0, 0, w, d, 2.3, 2.5, wood, true),
        ...moved(seat, w / 2 - 0.675, -0.95), ...moved(facingBack(seat, 1.35), w / 2 - 0.675, d - 0.4),
        ...moved(turned(seat), -0.95, d / 2 - 0.675), ...moved(turned(facingBack(seat, 1.35)), w - 0.4, d / 2 - 0.675)];
    }
    case 'coffeetable round': case 'coffeetable oval': return [p(0, 0, w, d, 1.15, 1.35, wood, true), p(w * 0.4, d * 0.4, w * 0.6, d * 0.6, 0, 1.15, darkWood, true)];
    case 'coffeetable nesting': return [...legs(1.15).map(leg => ({ ...leg, color: darkWood })), p(0, 0, w * 0.75, d, 1.15, 1.35, wood), p(w * 0.5, d * 0.15, w, d * 0.9, 0.75, 0.95, darkWood), p(w - 0.2, d * 0.15, w - 0.05, d * 0.3, 0, 0.75, darkWood), p(w - 0.2, d * 0.75, w - 0.05, d * 0.9, 0, 0.75, darkWood)];
    case 'coffeetable storage': return [...legs(1.15, 0.05), p(0, 0, w, d, 1.15, 1.4, 0xd9c2a0), p(0.1, 0.1, w - 0.1, d - 0.1, 0.4, 0.5, wood)];
    default: return null;
  }
}

function itemParts(keyword: string, w: number, d: number, h: number): Part[] {
  const p = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number, opacity?: number): Part =>
    (opacity === undefined ? { x0, z0, x1, z1, y0, y1, color } : { x0, z0, x1, z1, y0, y1, color, opacity });
  const fabric = 0xe8e4dd, wood = 0xb58a5c, darkWood = 0x6e4f33, white = 0xf6f6f4, steel = 0xc9ccd0, dark = 0x35383c;
  if (keyword === 'sofa' && d > 4.5) {
    const back = 0.8, seat = 3;
    return [p(0, 0, w, seat, 0, 1.4, fabric), p(w - seat, seat, w, d, 0, 1.4, fabric), p(0, 0, w, back, 1.4, h, fabric), p(w - back, 0, w, d, 1.4, h, fabric)];
  }
  switch (keyword) {
    case 'uppercabinet': return [p(0, 0, w, d, 0, h, 0xf2efe9)];
    case 'pantry': return [p(0, 0, w, d, 0, h, 0xf2efe9)];
    case 'planterbox': return [p(0, 0, w, d, 0, 1.1, 0x45474c), ...Array.from({ length: Math.max(1, Math.floor(w / 1.1)) }, (_, i) => p(0.15 + i * 1.1, 0.15, Math.min(w - 0.15, 1.05 + i * 1.1), d - 0.15, 1.1, i % 2 ? h : h - 0.35, i % 2 ? 0x5b8a4b : 0x6f9a5a))];
    case 'tv': return [p(0, 0, w, d, 0, 1.8, darkWood), p(w * 0.15, 0.3, w * 0.85, 0.45, 1.8, 4.6, 0x111214)];
    case 'rug': return [p(0, 0, w, d, 0, 0.04, 0xe9e4da)];
    case 'counter': case 'island': return [p(0, 0, w, d, 0, h - 0.15, 0xd8d2c8), p(0, 0, w, d, h - 0.15, h, dark)];
    case 'stove': return [p(0, 0, w, d, 0, h - 0.1, dark), p(0, 0, w, d, h - 0.1, h, 0x1b1c1e)];
    case 'fridge': return [p(0, 0, w, d, 0, h, steel)];
    case 'oven': return [p(0, 0, w, d, 0, h, 0xf2efe9), p(0.15, d - 0.05, w - 0.15, d + 0.02, 2.6, 4.2, dark)];
    case 'ironingboard': return [p(0, 0, w, d, h - 0.15, h, fabric), p(w * 0.45, d * 0.4, w * 0.55, d * 0.6, 0, h - 0.15, steel)];
    case 'dryingrack': return [p(0, 0, w, 0.1, h - 0.1, h, steel), p(0, d / 2 - 0.05, w, d / 2 + 0.05, h - 0.1, h, steel), p(0, d - 0.1, w, d, h - 0.1, h, steel), p(0, 0, 0.1, d, 0, h, steel), p(w - 0.1, 0, w, d, 0, h, steel)];
    case 'floorlamp': return [p(w * 0.3, d * 0.3, w * 0.7, d * 0.7, 0, 0.15, dark), p(w * 0.46, d * 0.46, w * 0.54, d * 0.54, 0, h - 1, dark), p(0, 0, w, d, h - 1.1, h, 0xfff1cf)];
    case 'fireplace': return [p(0, 0, w, d, 0, h - 0.3, 0xcfc8bb), p(w * 0.2, d - 0.1, w * 0.8, d + 0.02, 0.4, 2.2, dark), p(w * 0.35, d - 0.05, w * 0.65, d + 0.05, 0.5, 1, 0xff9a3c), p(-0.2, 0, w + 0.2, d + 0.25, h - 0.3, h, darkWood)];
    case 'aquarium': return [p(0, 0, w, d, 0, 2.6, darkWood), p(0, 0, w, d, 2.6, h, 0x7fc4de, 0.55)];
    case 'pingpong': return [p(0, 0, w, d, h - 0.35, h, 0x2d5a8c), p(0.3, 0.3, 0.8, 0.8, 0, h - 0.35, darkWood), p(w - 0.8, 0.3, w - 0.3, 0.8, 0, h - 0.35, darkWood), p(0.3, d - 0.8, 0.8, d - 0.3, 0, h - 0.35, darkWood), p(w - 0.8, d - 0.8, w - 0.3, d - 0.3, 0, h - 0.35, darkWood), p(w / 2 - 0.03, 0, w / 2 + 0.03, d, h, h + 0.5, white)];
    case 'swing': return [p(0, d / 2 - 0.15, 0.25, d / 2 + 0.15, 0, h, darkWood), p(w - 0.25, d / 2 - 0.15, w, d / 2 + 0.15, 0, h, darkWood), p(0, d / 2 - 0.15, w, d / 2 + 0.15, h - 0.25, h, darkWood), p(0.5, 0.2, w - 0.5, d - 0.2, 1.5, 1.9, wood), p(0.5, 0.2, w - 0.5, 0.4, 1.9, 3.2, wood), p(0.55, d / 2, 0.62, d / 2 + 0.07, 1.9, h, dark), p(w - 0.62, d / 2, w - 0.55, d / 2 + 0.07, 1.9, h, dark)];
    case 'coatrack': return [p(w * 0.45, d * 0.45, w * 0.55, d * 0.55, 0, h, darkWood), p(0, d * 0.45, w, d * 0.55, h - 0.5, h - 0.4, darkWood), p(w * 0.45, 0, w * 0.55, d, h - 0.9, h - 0.8, darkWood)];
    case 'treadmill': return [p(0, 0, w, d, 0, 0.7, dark), p(0.4, d * 0.2, w - 0.4, d - 0.2, 0.7, 0.75, 0x1b1c1e), p(0.1, 0.1, 0.25, 0.4, 0.7, h, steel), p(w - 0.25, 0.1, w - 0.1, 0.4, 0.7, h, steel), p(0.1, 0.1, w - 0.1, 0.7, h - 0.6, h, dark)];
    case 'exercisebike': return [p(w * 0.4, d * 0.1, w * 0.6, d * 0.4, 0, 2, dark), p(w * 0.45, d * 0.3, w * 0.55, d * 0.8, 1, 1.3, steel), p(w * 0.3, d * 0.68, w * 0.7, d * 0.88, 2.3, 2.6, dark), p(w * 0.45, d * 0.75, w * 0.55, d * 0.82, 0, 2.3, steel), p(0.2, 0.15, w - 0.2, 0.3, h - 0.3, h, dark), p(w * 0.46, 0.2, w * 0.54, 0.35, 1.8, h - 0.3, steel)];
    case 'weightbench': return [p(w * 0.35, d * 0.25, w * 0.65, d, 1.2, 1.5, dark), p(w * 0.45, d * 0.4, w * 0.55, d * 0.9, 0, 1.2, steel), p(0.2, d * 0.18, w - 0.2, d * 0.22, 3, 3.1, steel), p(0, d * 0.08, 0.35, d * 0.32, 2.5, 3.6, 0x26272a), p(w - 0.35, d * 0.08, w, d * 0.32, 2.5, 3.6, 0x26272a), p(w * 0.25, d * 0.18, w * 0.3, d * 0.24, 0, 3, steel), p(w * 0.7, d * 0.18, w * 0.75, d * 0.24, 0, 3, steel)];
    case 'prayermat': return [p(0, 0, w, d, 0, 0.05, 0x3f7a78)];
    default: return [p(0, 0, w, d, 0, h, fabric)];
  }
}

export function addItem(group: THREE.Group, placed: PlacedItem, storeyHeight: number, pick?: Pick, evening = false): void {
  const { item, rect, rotation } = placed;
  const entry = item.entry;
  const cx = rect.x + rect.width / 2, cz = rect.y + rect.height / 2;
  if (entry.mount === 'ceiling') {
    const ceilingY = storeyHeight - SLAB - 0.2;
    if (entry.keyword === 'ceilingfan') {
      const fan = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.5), material(0x6e4f33));
        blade.position.set(Math.cos(i * 2.094) * 1.1, 0, Math.sin(i * 2.094) * 1.1);
        blade.rotation.y = -i * 2.094;
        fan.add(blade);
      }
      fan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.25, 16), material(0xf2f2ef)), new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 8), material(0xf2f2ef)).translateY(0.45));
      fan.position.set(cx, ceilingY - 0.7, cz);
      group.add(tag(fan, pick));
      return;
    }
    // A pendant or chandelier hangs on a cord; a plain light sits on the ceiling.
    const drop = entry.keyword === 'pendant' ? 2 : entry.keyword === 'chandelier' ? 1.6 : 0;
    if (drop) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, drop, 6), material(0x26272a));
      cord.position.set(cx, ceilingY - drop / 2, cz);
      group.add(tag(cord, pick));
    }
    const glow = shared('ceiling-light', () => new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xffe9b0, emissiveIntensity: 0.8 }));
    const put = (geometry: THREE.BufferGeometry, look: THREE.Material, dx: number, dy: number, dz: number): void => {
      const mesh = new THREE.Mesh(geometry, look);
      mesh.position.set(cx + dx, ceilingY - drop + dy, cz + dz);
      group.add(tag(mesh, pick));
    };
    if (entry.keyword === 'pendant') {
      put(new THREE.CylinderGeometry(0.18, 0.55, 0.45, 24, 1, true), material(0x35383c, 1, true), 0, 0, 0);
      put(new THREE.SphereGeometry(0.2, 16, 12), glow, 0, -0.14, 0);
    } else if (entry.keyword === 'chandelier') {
      put(new THREE.SphereGeometry(0.22, 16, 12), material(0xc8a75e), 0, 0, 0);
      put(new THREE.TorusGeometry(0.85, 0.035, 8, 40).rotateX(Math.PI / 2), material(0xc8a75e), 0, -0.15, 0);
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3, x = Math.cos(angle), z = Math.sin(angle);
        put(new THREE.BoxGeometry(0.85, 0.05, 0.05).rotateY(-angle), material(0xc8a75e), x * 0.43, -0.15, z * 0.43);
        put(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 10), material(0xf6f6f4), x * 0.85, 0, z * 0.85);
        put(new THREE.SphereGeometry(0.11, 12, 10), glow, x * 0.85, 0.24, z * 0.85);
      }
    } else put(new THREE.CylinderGeometry(0.5, 0.5, 0.15, 32), glow, 0, 0, 0);
    return;
  }
  if (entry.keyword === 'sconce') {
    // A wall light: a dark box with a lit face, washing the wall in the evening.
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, 0.45), material(0x26272a));
    body.position.set(cx, 6.5, cz);
    group.add(tag(body, pick));
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.25, 0.47), lamp(evening));
    face.position.set(cx, 6.05, cz);
    group.add(tag(face, pick));
    if (evening) glowLight(group, cx, 6, cz, 14, 10);
    return;
  }
  const holder = new THREE.Group();
  const inner = new THREE.Group();
  for (const part of styledParts(placed)) box(inner, part);
  inner.position.set(-placed.width / 2, baseHeight(placed), -placed.depth / 2);
  holder.add(inner);
  holder.position.set(cx, 0, cz);
  holder.rotation.y = -rotation * Math.PI / 180;
  // Set into a counter or cabinet: a touch proud of it, so it shows.
  if (item.setIn) holder.scale.set(1, 1.006, 1 + 0.2 / Math.max(0.5, placed.depth));
  group.add(tag(holder, pick));
}

/** A wall's two faces: `outer` faces away from the room (its cladding), `inner` is painted. */
interface WallFaces { readonly inner: THREE.Material; readonly outer: THREE.Material; readonly outerSign: -1 | 1 | 0 }

/** A box of wall between a and b along it, near..far across it; materials per face so cladding stays outside. */
function wallBox(group: THREE.Group, horizontal: boolean, a: number, b: number, near: number, far: number, y0: number, y1: number, faces: WallFaces, pick?: Pick): void {
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z.
  const list: THREE.Material[] = [faces.inner, faces.inner, faces.inner, faces.inner, faces.inner, faces.inner];
  if (faces.outerSign) list[horizontal ? (faces.outerSign > 0 ? 4 : 5) : (faces.outerSign > 0 ? 0 : 1)] = faces.outer;
  box(group, horizontal ? { x0: a, x1: b, z0: near, z1: far, y0, y1, color: 0 } : { x0: near, x1: far, z0: a, z1: b, y0, y1, color: 0 }, pick, list);
}

/** Marks a floor's group, so a click on one of its walls can find the room in front of it. */
interface WallTag { readonly floorIndex: number }

function addDoor(group: THREE.Group, placed: PlacedOpening, faces: WallFaces, wallTop: number, pick: Pick): void {
  const band = placed.band, opening = placed.opening, horizontal = band.horizontal;
  const head = Math.min(opening.height ?? DOOR_HEAD, wallTop);
  const mid = (band.near + band.far) / 2, thickness = band.far - band.near;
  wallBox(group, horizontal, placed.start, placed.end, band.near, band.far, head, wallTop, faces, pick);
  // Frame: two jambs and a head, standing a little proud of both faces.
  const frameColor = material(opening.material === 'glass' ? 0x2b2d31 : 0xf2f0ea);
  const jamb = 0.22, proud = 0.04;
  const frame = (a: number, b: number, y0: number, y1: number): void => {
    box(group, horizontal ? { x0: a, x1: b, z0: band.near - proud, z1: band.far + proud, y0, y1, color: 0 } : { x0: band.near - proud, x1: band.far + proud, z0: a, z1: b, y0, y1, color: 0 }, pick, frameColor);
  };
  frame(placed.start, placed.start + jamb, 0, head); frame(placed.end - jamb, placed.end, 0, head); frame(placed.start, placed.end, head - jamb, head);
  if (opening.style === 'pocket') return;
  const leafMaterial: THREE.Material = opening.color ? material(new THREE.Color(opening.color).getHex())
    : opening.material === 'glass' || opening.style === 'glass' || opening.style === 'french' ? glass
      : opening.material === 'wood' || opening.material === 'oak' || opening.material === 'walnut' ? surfaceMaterial(opening.material, 3, 7)
        : material(new THREE.Color(FRAME_COLORS[opening.material] ?? '#b58a5c').getHex());
  const clearStart = placed.start + jamb, clearEnd = placed.end - jamb, clear = clearEnd - clearStart, leafHeight = head - jamb - 0.05, leafThick = 0.15;
  // Into the room the door belongs to (swing in), or out of it.
  const into = band.inward * (opening.swing === 'out' ? -1 : 1);
  const swing: Point = horizontal ? [0, into] : [into, 0];
  const leaf = (hingeAt: number, length: number, direction: 1 | -1): void => {
    const geometry = new THREE.BoxGeometry(length, leafHeight, leafThick);
    geometry.translate(length / 2, leafHeight / 2, 0);
    const mesh = new THREE.Mesh(geometry, leafMaterial);
    mesh.castShadow = leafMaterial !== glass;
    const along: Point = horizontal ? [direction, 0] : [0, direction];
    const open = opening.style === 'sliding' ? 0 : 75 * Math.PI / 180;
    const tx = Math.cos(open) * along[0] + Math.sin(open) * swing[0], tz = Math.cos(open) * along[1] + Math.sin(open) * swing[1];
    mesh.rotation.y = Math.atan2(-tz, tx);
    const pivotAcross = mid + (opening.style === 'sliding' ? into * (thickness / 2 + leafThick) : 0);
    mesh.position.set(horizontal ? hingeAt : pivotAcross, 0.02, horizontal ? pivotAcross : hingeAt);
    group.add(tag(mesh, pick));
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, leafThick + 0.2), material(0x6b6e73));
    handle.position.set(length - 0.3, 3.4 - 0.02, 0);
    mesh.add(tag(handle, pick));
  };
  const panel = (from: number, to: number, across: number, y0: number, y1: number, faces: THREE.Material, thick = leafThick): void => {
    box(group, horizontal ? { x0: from, x1: to, z0: across - thick / 2, z1: across + thick / 2, y0, y1, color: 0 } : { x0: across - thick / 2, x1: across + thick / 2, z0: from, z1: to, y0, y1, color: 0 }, pick, faces);
  };
  if (opening.style === 'garage') {
    // Closed sectional panels, a groove every 1ft9in.
    const leaf = opening.color || opening.material !== 'wood' ? leafMaterial : material(0xf2f0ea);
    panel(clearStart, clearEnd, mid, 0.02, head - jamb, leaf);
    for (let y = 1.75; y < head - jamb - 0.2; y += 1.75) panel(clearStart, clearEnd, mid, y - 0.03, y + 0.03, material(0xb9bdc1), leafThick + 0.04);
    return;
  }
  if (opening.style === 'bifold') {
    // Closed folding panels with a reveal between each.
    const panels = Math.max(2, Math.round(clear / 1.5)), step = clear / panels;
    for (let i = 0; i < panels; i++) panel(clearStart + i * step + 0.02, clearStart + (i + 1) * step - 0.02, mid, 0.02, leafHeight, leafMaterial);
    return;
  }
  if (opening.style === 'barn') {
    // Hung on the room face, slid clear of the opening, under a black track.
    const face = (into > 0 ? band.far : band.near) + into * (leafThick / 2 + 0.06);
    panel(clearEnd, clearEnd + clear + 0.3, face, 0.1, head + 0.1, leafMaterial);
    panel(clearStart - 0.2, clearEnd + clear + 0.5, face, head + 0.15, head + 0.3, material(0x26272a), 0.08);
    return;
  }
  if (opening.style === 'pivot') {
    // One wide leaf turned 80 degrees on a pin a third of the way across.
    const geometry = new THREE.BoxGeometry(clear, leafHeight, leafThick * 1.3);
    geometry.translate(clear / 6, leafHeight / 2, 0);
    const mesh = new THREE.Mesh(geometry, leafMaterial);
    const along: Point = horizontal ? [1, 0] : [0, 1], open = 80 * Math.PI / 180;
    mesh.rotation.y = Math.atan2(-(Math.cos(open) * along[1] + Math.sin(open) * swing[1]), Math.cos(open) * along[0] + Math.sin(open) * swing[0]);
    const pin = clearStart + clear / 3;
    mesh.position.set(horizontal ? pin : mid, 0.02, horizontal ? mid : pin);
    mesh.castShadow = true;
    group.add(tag(mesh, pick));
    return;
  }
  if (opening.style === 'double' || opening.style === 'french') { leaf(clearStart, clear / 2, 1); leaf(clearEnd, clear / 2, -1); return; }
  if (opening.style === 'sliding') { leaf(clearStart + clear * 0.45, clear * 0.55, 1); return; }
  if (opening.hinge === 'r') leaf(clearEnd, clear, -1); else leaf(clearStart, clear, 1);
}

function addWindow(group: THREE.Group, placed: PlacedOpening, faces: WallFaces, wallTop: number, pick: Pick): void {
  const band = placed.band, opening = placed.opening, horizontal = band.horizontal;
  const sill = opening.sill ?? WINDOW_SILL, head = Math.min(sill + (opening.height ?? WINDOW_HEIGHT), wallTop);
  wallBox(group, horizontal, placed.start, placed.end, band.near, band.far, 0, Math.min(sill, wallTop), faces, pick);
  wallBox(group, horizontal, placed.start, placed.end, band.near, band.far, head, wallTop, faces, pick);
  if (sill >= wallTop) return;
  const frameMaterial = opening.frame === 'wood' ? surfaceMaterial('wood', 1, 4) : material(new THREE.Color(FRAME_COLORS[opening.frame] ?? '#f2f0ea').getHex());
  const mid = (band.near + band.far) / 2, depth = Math.min(0.35, band.far - band.near), f = 0.16;
  const piece = (a: number, b: number, y0: number, y1: number, across0: number, across1: number, faces: THREE.Material): void => {
    box(group, horizontal ? { x0: a, x1: b, z0: across0, z1: across1, y0, y1, color: 0 } : { x0: across0, x1: across1, z0: a, z1: b, y0, y1, color: 0 }, pick, faces);
  };
  const top = head;
  piece(placed.start, placed.end, sill, sill + f, mid - depth / 2, mid + depth / 2, frameMaterial);
  piece(placed.start, placed.end, top - f, top, mid - depth / 2, mid + depth / 2, frameMaterial);
  piece(placed.start, placed.start + f, sill, top, mid - depth / 2, mid + depth / 2, frameMaterial);
  piece(placed.end - f, placed.end, sill, top, mid - depth / 2, mid + depth / 2, frameMaterial);
  // Mullions about every 3ft.
  const lights = Math.max(1, Math.round(placed.width / 3));
  for (let i = 1; i < lights; i++) {
    const at = placed.start + placed.width * i / lights;
    piece(at - f / 2, at + f / 2, sill, top, mid - depth / 2, mid + depth / 2, frameMaterial);
  }
  piece(placed.start + f, placed.end - f, sill + f, top - f, mid - 0.015, mid + 0.015, glass);
  // A stone sill outside, and the grill in front of the glass.
  const outward = band.outerFace < band.innerFace ? -1 : 1;
  const outer = band.outerFace;
  if (band.exterior) piece(placed.start - 0.15, placed.end + 0.15, sill - 0.12, sill, Math.min(outer, outer + outward * 0.3), Math.max(outer, outer + outward * 0.3), material(0xd8d3c8));
  if (opening.grill) {
    const bar = 0.06, z0 = outer + outward * 0.06, z1 = outer + outward * 0.12, dark = material(0x2b2d31);
    const across0 = Math.min(z0, z1), across1 = Math.max(z0, z1);
    for (let at = placed.start + 0.35; at < placed.end - 0.2; at += 0.4) piece(at, at + bar, sill, top, across0, across1, dark);
    const rows = opening.grill === 'grid' ? Math.max(1, Math.round((top - sill) / 0.6)) : 2;
    for (let i = 1; i < rows; i++) { const y = sill + (top - sill) * i / rows; piece(placed.start, placed.end, y, y + bar, across0, across1, dark); }
    piece(placed.start, placed.end, sill + 0.1, sill + 0.1 + bar, across0, across1, dark);
    piece(placed.start, placed.end, top - 0.1 - bar, top - 0.1, across0, across1, dark);
  }
}

/** An iron grating (bars both ways) or a glass sheet over a rect at height y. */
function topCover(group: THREE.Group, kind: 'grill' | 'glass', x0: number, z0: number, x1: number, z1: number, y: number, pick: Pick): void {
  if (kind === 'glass') { box(group, { x0, x1, z0, z1, y0: y - 0.06, y1: y, color: 0 }, pick, glass); return; }
  const metal = material(0x2b2d31), bar = 0.05, pitch = 0.4;
  for (let x = x0 + pitch / 2; x < x1; x += pitch) box(group, { x0: x - bar / 2, x1: x + bar / 2, z0, z1, y0: y - 0.12, y1: y, color: 0 }, pick, metal);
  for (let z = z0 + pitch / 2; z < z1; z += pitch) box(group, { x0, x1, z0: z - bar / 2, z1: z + bar / 2, y0: y - 0.06, y1: y, color: 0 }, pick, metal);
  // A frame round the edge.
  for (const [a0, b0, a1, b1] of [[x0, z0, x1, z0 + 0.15], [x0, z1 - 0.15, x1, z1], [x0, z0, x0 + 0.15, z1], [x1 - 0.15, z0, x1, z1]] as const) box(group, { x0: a0, x1: a1, z0: b0, z1: b1, y0: y - 0.2, y1: y, color: 0 }, pick, metal);
}

/**
 * A balustrade along a line at floor height y: glass in a metal frame, posts with mid rails, or close iron bars;
 * a handrail on top of each.
 */
function railing(group: THREE.Group, kind: 'glass' | 'metal' | 'grill', x0: number, z0: number, x1: number, z1: number, y: number, pick: Pick, height = 3.3): void {
  const horizontal = Math.abs(z1 - z0) < 1e-6, from = horizontal ? x0 : z0, to = horizontal ? x1 : z1, across = horizontal ? z0 : x0;
  const metal = material(0x2b2d31);
  const part = (a: number, b: number, half: number, low: number, high: number, faces: THREE.Material): void => {
    box(group, horizontal ? { x0: a, x1: b, z0: across - half, z1: across + half, y0: y + low, y1: y + high, color: 0 } : { x0: across - half, x1: across + half, z0: a, z1: b, y0: y + low, y1: y + high, color: 0 }, pick, faces);
  };
  part(from, to, 0.08, height - 0.12, height, metal);
  if (kind === 'glass') part(from, to, 0.02, 0.15, height - 0.25, glass);
  if (kind === 'metal') for (const rail of [height * 0.35, height * 0.65]) part(from, to, 0.02, rail, rail + 0.06, metal);
  const pitch = kind === 'grill' ? 0.4 : 4, posts = Math.max(1, Math.round((to - from) / pitch)), half = kind === 'grill' ? 0.025 : 0.06;
  for (let i = 0; i <= posts; i++) { const at = from + (to - from) * i / posts; part(Math.max(from, at - half), Math.min(to, at + half), half, 0, height - 0.12, metal); }
}

/** Rooms on the floor below (in this floor's coordinates) that this slab does not close: a grating, a skylight or nothing. */
function coversFromBelow(layout: FloorLayout, compiled: Compiled): { rect: Rect; kind: 'grill' | 'glass' | 'none'; line: number }[] {
  const floor = layout.floor, below = compiled.floors.find(other => other.floor.building === floor.building && other.floor.level === floor.level - 1);
  if (!below) return [];
  return below.spaces.flatMap(placed => (placed.cover ? [{
    rect: { x: below.floor.at.x + placed.clear.x - floor.at.x, y: below.floor.at.y + placed.clear.y - floor.at.y, width: placed.clear.width, height: placed.clear.height },
    kind: placed.cover, line: placed.space.line,
  }] : []));
}

const STAIR_COLORS: Readonly<Record<StairMaterial, number>> = { wood: 0x9c7449, iron: 0x2d3036, concrete: 0xb6b3ad, stone: 0xc9bfac, marble: 0xece8e1, glass: 0xbfd9e6 };

/** One step: its outline as a prism from y0 to y1 (a box when it is a plain rectangle). */
function step(group: THREE.Group, outline: readonly Point[], y0: number, y1: number, color: number, pick: Pick, opacity = 1): void {
  const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]);
  if (outline.length === 4 && new Set(xs.map(x => x.toFixed(3))).size === 2 && new Set(zs.map(z => z.toFixed(3))).size === 2) {
    box(group, { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0, y1, color, opacity }, pick);
    return;
  }
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.05, y1 - y0), bevelEnabled: false }), material(color, opacity));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(tag(mesh, pick));
}

/** Thickness of a ramp's concrete slab. */
const RAMP_SLAB = 1;

/** A stretch of ramp: a slab whose top runs from the low edge at h0 to the high edge at h1. */
function rampSlab(group: THREE.Group, incline: Incline, color: number, pick: Pick): void {
  const [p0, p1, p2, p3] = incline.outline;
  if (!p0 || !p1 || !p2 || !p3) return;
  const low = new THREE.Vector3((p0[0] + p1[0]) / 2, incline.h0, (p0[1] + p1[1]) / 2), high = new THREE.Vector3((p2[0] + p3[0]) / 2, incline.h1, (p2[1] + p3[1]) / 2);
  const along = high.clone().sub(low).normalize(), across = along.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), normal = across.clone().cross(along);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(low.distanceTo(high), RAMP_SLAB, Math.hypot(p1[0] - p0[0], p1[1] - p0[1])), material(color));
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, normal, across));
  mesh.position.copy(low.add(high).multiplyScalar(0.5).addScaledVector(normal, -RAMP_SLAB / 2));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(tag(mesh, pick));
}

/** A floating stair's central steel spine, under the middle of each step. */
function stringer(group: THREE.Group, plan: StairPlan, pick: Pick): void {
  const points = plan.treads.map(tread => {
    const n = tread.outline.length;
    return new THREE.Vector3(tread.outline.reduce((sum, p) => sum + p[0], 0) / n, tread.index * plan.riserHeight - 0.5, tread.outline.reduce((sum, p) => sum + p[1], 0) / n);
  });
  const metal = material(0x23262b);
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1] as THREE.Vector3, to = points[i] as THREE.Vector3;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(from.distanceTo(to) + 0.15, 0.45, 0.4), metal);
    mesh.position.copy(from.clone().add(to).multiplyScalar(0.5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), to.clone().sub(from).normalize());
    mesh.castShadow = true;
    group.add(tag(mesh, pick));
  }
}

/** The written room under a stair: its doors cut the walls, its paint colours them. */
interface UnderRoom { readonly standing: ReadonlySet<Side>; readonly doors: readonly PlacedOpening[]; readonly finishes: readonly PlacedWallFinish[] }

/**
 * Walls under the high part of an enclosed stair, sloping with it. Without a written room (or a door in it)
 * a door is left at the tall end.
 */
function enclose(group: THREE.Group, plan: StairPlan, area: Rect, pick: Pick, room: UnderRoom | null): void {
  const t = 0.375, plain = material(0xf1efea);
  const tall = (side: Side, a: number, b: number): number => {
    const across = side === 'n' || side === 's';
    const slice = across
      ? { x: area.x + a, y: side === 'n' ? area.y : area.y + area.height - t, width: b - a, height: t }
      : { x: side === 'w' ? area.x : area.x + area.width - t, y: area.y + a, width: t, height: b - a };
    return Math.min(9, headroomUnder(plan, slice));
  };
  const along: Side = area.width >= area.height ? 's' : 'e';
  const length = Math.max(area.width, area.height);
  const tallAtEnd = tall(along, length - 1, length) >= tall(along, 0, 1);
  const usual = { side: along, from: tallAtEnd ? Math.max(0, length - 3) : 0.5, to: tallAtEnd ? length - 0.5 : Math.min(length, 3), bottom: 0, top: 6.5 };
  const holes = room?.doors.length ? room.doors.map(placed => {
    const start = placed.band.horizontal ? area.x : area.y, window = placed.opening.type === 'window';
    const bottom = window ? placed.opening.sill ?? WINDOW_SILL : 0;
    return { side: placed.band.side, from: placed.start - start, to: placed.end - start, bottom, top: window ? bottom + (placed.opening.height ?? 2) : placed.opening.height ?? DOOR_HEAD };
  }) : [usual];
  for (const side of ['n', 's', 'w', 'e'] as const) {
    if (room?.standing.has(side)) continue;
    const across = side === 'n' || side === 's', run = across ? area.width : area.height;
    const paint = room?.finishes.find(finish => finish.band.side === side);
    const color = paint ? paint.color ?? MATERIAL_BY_KEYWORD.get(paint.material)?.color ?? null : null;
    const skin = color ? material(new THREE.Color(color).getHex()) : plain;
    // Thin slices, so the top follows the steps; split at every door edge so doors are cut exactly.
    const marks = [...new Set([0, run, ...Array.from({ length: Math.ceil(run) }, (_, i) => i), ...holes.filter(hole => hole.side === side).flatMap(hole => [hole.from, hole.to])])]
      .filter(mark => mark >= 0 && mark <= run).sort((p, q) => p - q);
    marks.slice(1).forEach((b, i) => {
      const a = marks[i] ?? 0, height = tall(side, a, b), hole = holes.find(each => each.side === side && (a + b) / 2 > each.from && (a + b) / 2 < each.to);
      for (const [y0, y1] of hole ? [[0, Math.min(height, hole.bottom)], [hole.top, height]] as const : [[0, height]] as const) {
        if (y1 <= y0 + 0.05) continue;
        const at = side === 'n' ? { x0: area.x + a, x1: area.x + b, z0: area.y, z1: area.y + t } : side === 's' ? { x0: area.x + a, x1: area.x + b, z0: area.y + area.height - t, z1: area.y + area.height }
          : side === 'w' ? { x0: area.x, x1: area.x + t, z0: area.y + a, z1: area.y + b } : { x0: area.x + area.width - t, x1: area.x + area.width, z0: area.y + a, z1: area.y + b };
        // Painted inside only: BoxGeometry faces run +x, -x, +y, -y, +z, -z.
        const inside = side === 'n' ? 4 : side === 's' ? 5 : side === 'w' ? 0 : 1;
        box(group, { ...at, y0, y1, color: 0 }, pick, Array.from({ length: 6 }, (_, face) => (face === inside ? skin : plain)));
      }
    });
  }
}

/** Shelving built to the slope: bays as tall as the stair above each. */
function stairShelves(group: THREE.Group, plan: StairPlan, placed: PlacedItem, pick: Pick): void {
  const area = placed.rect, along = area.width >= area.height, length = along ? area.width : area.height, bays = Math.max(1, Math.round(length / 1.8));
  const wood = material(placed.item.color ? parseInt(placed.item.color.slice(1), 16) : 0x2d3e5a), books = [0x8a5a3c, 0x6e7f63, 0xa08a5a];
  for (let i = 0; i < bays; i++) {
    const a = i * length / bays, b = (i + 1) * length / bays;
    const bay = along ? { x: area.x + a, y: area.y, width: b - a, height: area.height } : { x: area.x, y: area.y + a, width: area.width, height: b - a };
    const height = Math.min(8, headroomUnder(plan, bay));
    if (height < 1) continue;
    const at = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, faces: THREE.Material): void => { box(group, { x0, x1, z0, z1, y0, y1, color: 0 }, pick, faces); };
    if (along) { at(bay.x, bay.y, bay.x + 0.08, bay.y + bay.height, 0, height, wood); at(bay.x + bay.width - 0.08, bay.y, bay.x + bay.width, bay.y + bay.height, 0, height, wood); }
    else { at(bay.x, bay.y, bay.x + bay.width, bay.y + 0.08, 0, height, wood); at(bay.x, bay.y + bay.height - 0.08, bay.x + bay.width, bay.y + bay.height, 0, height, wood); }
    for (let y = 0; y <= height - 0.1; y += 1.3) {
      at(bay.x, bay.y, bay.x + bay.width, bay.y + bay.height, y, y + 0.08, wood);
      if (y + 0.9 < height) at(bay.x + 0.2, bay.y + 0.2, bay.x + bay.width - 0.2, bay.y + bay.height - 0.2, y + 0.08, y + 0.8, material(books[(i + Math.round(y)) % books.length] ?? 0x8a5a3c));
    }
  }
}

/**
 * What is left of a stretch of wall face once its doors and windows are taken out: the parts beside them and
 * the parts above and below them. An opening or a glass wall takes the whole height.
 */
function aroundOpenings(start: number, end: number, bottom: number, top: number, band: WallBand, layout: FloorLayout, options: SceneOptions): { a: number; b: number; y0: number; y1: number }[] {
  let pieces = [{ a: start, b: end, y0: bottom, y1: top }];
  for (const placed of options.layers.has('openings') ? layout.openings : []) {
    const opening = placed.opening;
    if (placed.band.horizontal !== band.horizontal || Math.abs(placed.band.line - band.line) > 1e-3) continue;
    const sill = opening.type === 'window' ? opening.sill ?? WINDOW_SILL : bottom;
    const head = opening.type === 'window' ? sill + (opening.height ?? WINDOW_HEIGHT) : opening.type === 'door' ? opening.height ?? DOOR_HEAD : Infinity;
    pieces = pieces.flatMap(piece => {
      if (placed.end <= piece.a || placed.start >= piece.b) return [piece];
      const a = Math.max(piece.a, placed.start), b = Math.min(piece.b, placed.end);
      return [
        { ...piece, b: a }, { ...piece, a: b },
        { a, b, y0: piece.y0, y1: Math.min(piece.y1, sill) },
        { a, b, y0: Math.max(piece.y0, head), y1: piece.y1 },
      ].filter(each => each.b - each.a > 0.01 && each.y1 - each.y0 > 0.01);
    });
  }
  return pieces;
}

/**
 * How much of a floor to build: everything, or its shell (slabs, outside walls with their doors and windows,
 * facades, porches and columns), what a floor of a large building shows when it is not the one looked into.
 */
export type FloorDetail = 'full' | 'shell';

export function buildFloor(layout: FloorLayout, floorIndex: number, compiled: Compiled, options: SceneOptions, colliders: Collider[], detail: FloorDetail = 'full'): THREE.Group {
  const group = new THREE.Group(), full = detail === 'full';
  group.userData['wallTag'] = { floorIndex } satisfies WallTag;
  const block = (x0: number, z0: number, x1: number, z1: number): void => { colliders.push({ x0: x0 + layout.floor.at.x, z0: z0 + layout.floor.at.y, x1: x1 + layout.floor.at.x, z1: z1 + layout.floor.at.y }); };
  const floor = layout.floor;
  const construction = compiled.document.buildings[floor.building]?.construction ?? 'masonry';
  const wallTop = options.cutaway ? CUT : floor.storeyHeight - SLAB;
  const floorPick = (line: number): Pick => ({ kind: 'space', floorIndex, line });
  // The slab has holes where this floor has voids: the space below is double height.
  const voids = layout.spaces.filter(placed => placed.space.kind === 'void');
  if (layout.outline) {
    // A floor that follows the plot: its slab is the outline, extruded down.
    const shape = new THREE.Shape(layout.outline.outer.map(([x, y]) => new THREE.Vector2(x, -y)));
    const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: SLAB, bevelEnabled: false }), material(0xcfccc6));
    slab.rotation.x = -Math.PI / 2;
    slab.position.y = -SLAB;
    slab.receiveShadow = true;
    group.add(tag(slab, { kind: 'line', line: floor.line }));
  }
  // The slab has a grating or a skylight where a room below asks for one (top grill / top glass).
  const covers = coversFromBelow(layout, compiled);
  const sunken = layout.spaces.filter(placed => placed.space.floorLevel < 0 && placed.space.kind !== 'void' && !placed.space.outside);
  for (const piece of layout.outline ? [] : openAreasOf({ x: 0, y: 0, width: floor.width, height: floor.depth }, [...voids.map(openingOf), ...covers.map(cover => cover.rect), ...sunken.map(placed => placed.clear)])) {
    box(group, { x0: piece.x, z0: piece.y, x1: piece.x + piece.width, z1: piece.y + piece.height, y0: -SLAB, y1: 0, color: 0xcfccc6 }, { kind: 'line', line: floor.line });
  }
  for (const cover of covers) if (full && options.roof && cover.kind !== 'none') topCover(group, cover.kind, cover.rect.x, cover.rect.y, cover.rect.x + cover.rect.width, cover.rect.y + cover.rect.height, 0, { kind: 'line', line: cover.line });
  // Balconies hanging off the floor carry their own slab.
  for (const placed of layout.spaces) if (placed.space.outside) box(group, { x0: placed.x, z0: placed.y, x1: placed.x + placed.width, z1: placed.y + placed.height, y0: -SLAB * 0.6, y1: 0, color: 0xcfccc6 }, floorPick(placed.space.line));
  // Ledges round a void: their floor is the slab; a rail runs along each inner edge.
  for (const placed of voids) {
    if (!full || !placed.space.ledges.length) continue;
    const opening = openingOf(placed), pick = floorPick(placed.space.line);
    for (const strip of openAreasOf(placed.clear, [opening])) texturedSlab(group, 'wood', strip.x, strip.y, strip.x + strip.width, strip.y + strip.height, 0, 0.03, pick);
    for (const ledge of placed.space.ledges) {
      if (!ledge.rail) continue;
      const [x0, z0, x1, z1] = ledge.side === 'n' ? [opening.x, opening.y, opening.x + opening.width, opening.y] : ledge.side === 's' ? [opening.x, opening.y + opening.height, opening.x + opening.width, opening.y + opening.height]
        : ledge.side === 'w' ? [opening.x, opening.y, opening.x, opening.y + opening.height] : [opening.x + opening.width, opening.y, opening.x + opening.width, opening.y + opening.height];
      railing(group, ledge.rail, x0, z0, x1, z1, 0, pick);
      block(Math.min(x0, x1) - 0.1, Math.min(z0, z1) - 0.1, Math.max(x0, x1) + 0.1, Math.max(z0, z1) + 0.1);
    }
  }
  for (const placed of layout.spaces) {
    if (placed.space.kind === 'void') continue;
    const finish = placed.space.finish ?? (placed.space.kind === 'stair' ? 'concrete' : 'wood');
    const { x, y, width, height } = placed.clear, level = placed.space.floorLevel, pick = floorPick(placed.space.line);
    const block = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): void => { box(group, { x0, z0, x1, z1, y0, y1, color: 0xcfccc6 }, pick); };
    // Up a step: a solid platform. Down: a lower slab, with the faces of the step round it.
    if (level > 0) block(x, y, x + width, y + height, 0, level);
    if (level < 0) {
      block(x, y, x + width, y + height, level - SLAB, level);
      for (const [x0, z0, x1, z1] of [[x - 0.05, y - 0.05, x + width + 0.05, y], [x - 0.05, y + height, x + width + 0.05, y + height + 0.05], [x - 0.05, y, x, y + height], [x + width, y, x + width + 0.05, y + height]] as const) block(x0, z0, x1, z1, level, 0);
    }
    // A room under a stair lays its floor on the stair's.
    const lift = standsAlone(placed) ? 0 : 0.02;
    texturedSlab(group, finish, x, y, x + width, y + height, level + lift, level + lift + 0.03, pick);
  }
  for (const area of layout.openAreas) texturedSlab(group, 'wood', area.x, area.y, area.x + area.width, area.y + area.height, 0, 0.02, { kind: 'line', line: floor.line });
  if (full && options.ceilings) {
    for (const placed of layout.spaces) {
      if (placed.space.kind === 'void' || placed.space.kind === 'balcony' || placed.space.rises > 0 || placed.cover || !standsAlone(placed)) continue;
      const raised = floor.storeyHeight - SLAB + placed.space.raise;
      const ceiling = placed.space.ceiling, top = Math.min(ceiling?.height ?? raised, raised);
      const color = ceiling?.color ? new THREE.Color(ceiling.color).getHex() : materialColor(ceiling?.material ?? 'gypsum');
      box(group, { x0: placed.clear.x, z0: placed.clear.y, x1: placed.clear.x + placed.clear.width, z1: placed.clear.y + placed.clear.height, y0: top - 0.04, y1: top - 0.01, color }, floorPick(placed.space.line));
    }
    for (const area of layout.openAreas) box(group, { x0: area.x, z0: area.y, x1: area.x + area.width, z1: area.y + area.height, y0: floor.storeyHeight - SLAB - 0.04, y1: floor.storeyHeight - SLAB - 0.01, color: materialColor('gypsum') });
  }
  if (options.layers.has('structure')) {
    const heightOf = (rail: boolean): number => (rail ? RAIL : wallTop);
    const claddingKeyword = floor.cladding ?? CONSTRUCTION_FINISH[construction];
    const facesFor = (exterior: boolean, horizontal: boolean, near: number, far: number, length: number, height: number): WallFaces => {
      const inner = surfaceMaterial('paint', length, height);
      if (!exterior) return { inner, outer: inner, outerSign: 0 };
      const outer = tinted(surfaceMaterial(claddingKeyword, length, height), floor.claddingColor);
      const extent = horizontal ? floor.depth : floor.width;
      // The face nearer the floor's edge is the outside.
      return { inner, outer, outerSign: near < extent - far ? -1 : 1 };
    };
    if (layout.outline) for (const wall of layout.outline.angled) {
      // An angled outline wall: a slab from the outer edge toward the inner one.
      const length = Math.hypot(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1]);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, wallTop, floor.exteriorWall), tinted(surfaceMaterial(claddingKeyword, length, wallTop), floor.claddingColor));
      const midX = (wall.from[0] + wall.to[0] + wall.innerFrom[0] + wall.innerTo[0]) / 4, midZ = (wall.from[1] + wall.to[1] + wall.innerFrom[1] + wall.innerTo[1]) / 4;
      mesh.position.set(midX, wallTop / 2, midZ);
      mesh.rotation.y = -Math.atan2(wall.to[1] - wall.from[1], wall.to[0] - wall.from[0]);
      mesh.castShadow = true;
      group.add(mesh);
    }
    for (const run of layout.walls) for (const [a, b] of full || run.exterior ? run.pieces : []) {
      if (run.horizontal) block(a, run.near, b, run.far); else block(run.near, a, run.far, b);
      const height = heightOf(run.rail);
      if (run.rail) {
        // A glass balustrade: a glass panel, a metal handrail on top and a post every 4ft.
        const mid = (run.near + run.far) / 2, part = (from: number, to: number, y0: number, y1: number, half: number, faces: THREE.Material): void => {
          box(group, run.horizontal ? { x0: from, x1: to, z0: mid - half, z1: mid + half, y0, y1, color: 0 } : { x0: mid - half, x1: mid + half, z0: from, z1: to, y0, y1, color: 0 }, undefined, faces);
        };
        const metal = material(0x2b2d31);
        part(a, b, 0.1, height - 0.12, 0.03, glass);
        part(a, b, height - 0.12, height, 0.09, metal);
        const posts = Math.max(1, Math.round((b - a) / 4));
        for (let i = 0; i <= posts; i++) { const at = a + (b - a) * i / posts; part(Math.max(a, at - 0.06), Math.min(b, at + 0.06), 0, height, 0.06, metal); }
        continue;
      }
      wallBox(group, run.horizontal, a, b, run.near, run.far, 0, height, facesFor(run.exterior, run.horizontal, run.near, run.far, b - a, height));
    }
    for (const half of layout.halfWalls) {
      if (!full && !half.exterior) continue;
      const pick: Pick = { kind: 'line', line: half.line };
      if (half.horizontal) block(half.start, half.near, half.end, half.far); else block(half.near, half.start, half.far, half.end);
      const low = Math.min(half.height, wallTop), mid = (half.near + half.far) / 2;
      wallBox(group, half.horizontal, half.start, half.end, half.near, half.far, 0, low, facesFor(half.exterior, half.horizontal, half.near, half.far, half.end - half.start, low), pick);
      const across = (halfWidth: number, y0: number, y1: number, a: number, b: number, faces: THREE.Material): void => {
        box(group, half.horizontal ? { x0: a, x1: b, z0: mid - halfWidth, z1: mid + halfWidth, y0, y1, color: 0 } : { x0: mid - halfWidth, x1: mid + halfWidth, z0: a, z1: b, y0, y1, color: 0 }, pick, faces);
      };
      // A coping on top, then the grill or glass up to the ceiling.
      across((half.far - half.near) / 2 + 0.06, low, low + 0.1, half.start, half.end, material(0xd8d2c8));
      if (!half.above || wallTop - low < 0.5) continue;
      const metal = material(0x2b2d31);
      across(0.05, wallTop - 0.1, wallTop, half.start, half.end, metal);
      if (half.above === 'glass') across(0.02, low + 0.1, wallTop - 0.1, half.start, half.end, glass);
      const pitch = half.above === 'grill' ? 0.4 : 3, bars = Math.max(1, Math.round((half.end - half.start) / pitch)), bar = half.above === 'grill' ? 0.025 : 0.05;
      for (let i = 0; i <= bars; i++) { const at = half.start + (half.end - half.start) * i / bars; across(bar, low + 0.1, wallTop - 0.1, Math.max(half.start, at - bar), Math.min(half.end, at + bar), metal); }
    }
    // Wall finishes: a thin skin on the inside face, minus the doors and windows in it.
    for (const finish of full ? layout.wallFinishes : []) {
      const band = finish.band, skin = 0.06, top = Math.min(finish.height ?? wallTop, wallTop);
      const pick: Pick = { kind: 'line', line: finish.line };
      // A whole-height finish goes on up a taller room's walls.
      // Under a stair only the walls it shares are full ones (painted up to the door head); the sloped ones get their paint in enclose.
      const painted = layout.spaces[finish.spaceIndex], over = painted?.beneath === undefined ? null : layout.spaces[painted.beneath];
      if (painted && over && !sharedSides(painted, over).has(finish.band.side)) continue;
      const reach = over ? Math.min(finish.height ?? 6.5, 6.5) : finish.height === null && !options.cutaway ? top + (layout.spaces[finish.spaceIndex]?.space.raise ?? 0) : top;
      // Slats stand off the wall, one every 6in.
      const proud = finish.slats ? 0.2 : skin, from = band.inward > 0 ? band.innerFace : band.innerFace - proud;
      for (const piece of aroundOpenings(finish.start, finish.end, 0, reach, band, layout, options)) {
        const stretches: [number, number][] = finish.slats ? Array.from({ length: Math.ceil((piece.b - piece.a - 0.1) / 0.5) }, (_, i) => [piece.a + i * 0.5, Math.min(piece.b, piece.a + i * 0.5 + 0.22)]) : [[piece.a, piece.b]];
        for (const [a, b] of stretches) {
          const skinMaterial = tinted(surfaceMaterial(finish.material, b - a, piece.y1 - piece.y0), finish.color);
          box(group, band.horizontal ? { x0: a, x1: b, z0: from, z1: from + proud, y0: piece.y0, y1: piece.y1, color: 0 } : { x0: from, x1: from + proud, z0: a, z1: b, y0: piece.y0, y1: piece.y1, color: 0 }, pick, skinMaterial);
        }
      }
    }
    for (const zone of full ? layout.flooring : []) texturedSlab(group, zone.material, zone.x, zone.y, zone.x + zone.width, zone.y + zone.height, 0, 0.04, { kind: 'line', line: zone.line });
    for (const opening of layout.openings) {
      const band = opening.band, height = heightOf(band.rail), pick: Pick = { kind: 'opening', floorIndex, line: opening.opening.line };
      if (band.rail || (!full && !band.exterior)) continue;
      const faces = facesFor(band.exterior, band.horizontal, band.near, band.far, opening.width, height);
      if (!options.layers.has('openings')) { wallBox(group, band.horizontal, opening.start, opening.end, band.near, band.far, 0, height, faces); continue; }
      if (opening.opening.type === 'door') { addDoor(group, opening, faces, height, pick); continue; }
      if (opening.opening.type === 'window') {
        if (band.horizontal) block(opening.start, band.near, opening.end, band.far); else block(band.near, opening.start, band.far, opening.end);
        addWindow(group, opening, faces, height, pick);
        continue;
      }
      if (opening.opening.type === 'glass') {
        if (band.horizontal) block(opening.start, band.near, opening.end, band.far); else block(band.near, opening.start, band.far, opening.end);
        const mid = (band.near + band.far) / 2;
        const strip = (y0: number, y1: number, across: number, mat: THREE.Material): void => { box(group, band.horizontal ? { x0: opening.start, x1: opening.end, z0: mid - across, z1: mid + across, y0, y1, color: 0 } : { x0: mid - across, x1: mid + across, z0: opening.start, z1: opening.end, y0, y1, color: 0 }, pick, mat); };
        strip(0, height, 0.02, glass);
        strip(height - 0.15, height, 0.08, material(0x2b2d31));
        strip(0, 0.1, 0.08, material(0x2b2d31));
      }
    }
    const cladFaces = (length: number, height: number): THREE.Material => tinted(surfaceMaterial(claddingKeyword, length, height), floor.claddingColor);
    // Taller rooms: their walls go on up (also in the cut view, so they still stand out), painted inside and
    // clad outside; with no roof over the floor they get a lid, so they read as a taller block.
    for (const placed of layout.spaces) {
      if (placed.space.raise <= 0 || placed.space.kind === 'void') continue;
      const raise = placed.space.raise;
      for (const side of ['n', 's', 'e', 'w'] as const) {
        const band = wallBand(placed, side, floor);
        if (band.rail) continue;
        const length = band.end - band.start;
        wallBox(group, band.horizontal, band.start, band.end, band.near, band.far, wallTop, wallTop + raise, { inner: surfaceMaterial('paint', length, raise), outer: cladFaces(length, raise), outerSign: band.inward > 0 ? -1 : 1 }, floorPick(placed.space.line));
      }
      if (!options.cutaway && options.roof && !floor.roof) box(group, { x0: placed.x, x1: placed.x + placed.width, z0: placed.y, z1: placed.y + placed.height, y0: wallTop + raise, y1: wallTop + raise + SLAB, color: 0xd9d6cf }, floorPick(placed.space.line));
    }
    // Facades: feature cladding on the outside faces, minus the doors and windows in them.
    for (const facade of layout.facades) {
      const band = facade.band, skin = 0.08, room = layout.spaces[facade.spaceIndex];
      const top = Math.min(facade.height ?? wallTop + (options.cutaway ? 0 : room?.space.raise ?? 0), wallTop + (options.cutaway ? 0 : room?.space.raise ?? 0));
      const across0 = band.inward > 0 ? band.outerFace - skin : band.outerFace;
      // A slat screen stands off the face: battens every 6in.
      const deep = facade.slats ? 0.25 : skin, from = band.inward > 0 ? band.outerFace - deep : band.outerFace;
      for (const piece of aroundOpenings(facade.start, facade.end, -SLAB, top, band, layout, options)) {
        const battens: [number, number][] = facade.slats ? Array.from({ length: Math.ceil((piece.b - piece.a - 0.1) / 0.5) }, (_, i) => [piece.a + i * 0.5, Math.min(piece.b, piece.a + i * 0.5 + 0.22)]) : [[piece.a, piece.b]];
        for (const [a, b] of battens) box(group, band.horizontal ? { x0: a, x1: b, z0: facade.slats ? from : across0, z1: (facade.slats ? from : across0) + deep, y0: piece.y0, y1: piece.y1, color: 0 } : { x0: facade.slats ? from : across0, x1: (facade.slats ? from : across0) + deep, z0: a, z1: b, y0: piece.y0, y1: piece.y1, color: 0 }, { kind: 'line', line: facade.line }, tinted(surfaceMaterial(facade.material, b - a, piece.y1 - piece.y0), facade.color));
      }
    }
    // Canopies over doors and windows, and the bands that frame them.
    for (const placed of layout.openings) {
      const band = placed.band, opening = placed.opening;
      if (!band.exterior || band.rail || (!opening.canopy && !opening.surround)) continue;
      const outward = band.inward > 0 ? -1 : 1, outer = band.outerFace, pick: Pick = { kind: 'opening', floorIndex, line: opening.line };
      const sill = opening.type === 'window' ? opening.sill ?? WINDOW_SILL : 0;
      const head = Math.min(opening.type === 'window' ? sill + (opening.height ?? WINDOW_HEIGHT) : opening.height ?? DOOR_HEAD, wallTop);
      const slab = (a: number, b: number, across0: number, across1: number, y0: number, y1: number, faces: THREE.Material): void => {
        box(group, band.horizontal ? { x0: a, x1: b, z0: Math.min(across0, across1), z1: Math.max(across0, across1), y0, y1, color: 0 } : { x0: Math.min(across0, across1), x1: Math.max(across0, across1), z0: a, z1: b, y0, y1, color: 0 }, pick, faces);
      };
      if (opening.surround) {
        const faces = surfaceMaterial(opening.surround, placed.width + 1, head), w = 0.45, proud = 0.14;
        slab(placed.start - w, placed.start, outer, outer + outward * proud, sill - (sill ? w : 0), head + w, faces);
        slab(placed.end, placed.end + w, outer, outer + outward * proud, sill - (sill ? w : 0), head + w, faces);
        slab(placed.start - w, placed.end + w, outer, outer + outward * proud, head, head + w, faces);
        if (sill) slab(placed.start - w, placed.end + w, outer, outer + outward * proud, sill - w, sill, faces);
      }
      if (opening.canopy) slab(placed.start - 0.6, placed.end + 0.6, outer, outer + outward * opening.canopy, head + 0.5, head + 0.9, material(0xf2f0ea));
    }
    // Covered porches: a roof slab with downlights over the balcony, on posts at its outer edge.
    for (const placed of layout.spaces) {
      const space = placed.space;
      if (space.kind !== 'balcony' || (!space.covered && !space.posts)) continue;
      const pick = floorPick(space.line);
      if (space.covered && !options.cutaway && options.roof) {
        const top = floor.storeyHeight - SLAB;
        box(group, { x0: placed.x - 0.3, x1: placed.x + placed.width + 0.3, z0: placed.y - 0.3, z1: placed.y + placed.height + 0.3, y0: top, y1: top + 0.7, color: 0 }, pick, cladFaces(placed.width, 0.7));
        for (let x = placed.x + 3; x < placed.x + placed.width - 1; x += 6) for (let z = placed.y + 2.5; z < placed.y + placed.height - 1; z += 6) {
          const down = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.05, 16), lamp(options.evening));
          down.position.set(x, top - 0.03, z);
          group.add(tag(down, pick));
          if (options.evening) glowLight(group, x, top - 0.5, z, 16, 14);
        }
      }
      const height = space.covered || !space.outside ? floor.storeyHeight - SLAB : RAIL + 0.5;
      for (const [px, pz] of porchPosts(placed)) {
        if (space.posts === 'square') { box(group, { x0: px - 0.5, x1: px + 0.5, z0: pz - 0.5, z1: pz + 0.5, y0: 0, y1: height, color: 0 }, pick, cladFaces(1, height)); continue; }
        const stone = material(0xd9d2c3);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.48, height - 1.2, space.posts === 'classical' ? 16 : 24), stone);
        shaft.position.set(px, 0.6 + (height - 1.2) / 2, pz);
        shaft.castShadow = true;
        group.add(tag(shaft, pick));
        box(group, { x0: px - 0.65, x1: px + 0.65, z0: pz - 0.65, z1: pz + 0.65, y0: 0, y1: 0.6, color: 0xd9d2c3 }, pick);
        box(group, { x0: px - 0.65, x1: px + 0.65, z0: pz - 0.65, z1: pz + 0.65, y0: height - 0.4, y1: height, color: 0xd9d2c3 }, pick);
        if (space.posts !== 'classical') continue;
        // Flutes down the shaft, and a moulded ring under the capital and over the base.
        for (let i = 0; i < 12; i++) {
          const angle = i * Math.PI / 6;
          const flute = new THREE.Mesh(new THREE.BoxGeometry(0.06, height - 1.7, 0.06), material(0xb9b1a0));
          flute.position.set(px + Math.cos(angle) * 0.44, height / 2, pz + Math.sin(angle) * 0.44);
          group.add(tag(flute, pick));
        }
        for (const y of [0.75, height - 0.6]) {
          const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.18, 20), stone);
          ring.position.set(px, y, pz);
          group.add(tag(ring, pick));
        }
      }
    }
    layout.columns.forEach(([x, z], index) => {
      const size = layout.columnSizes[index] ?? 1;
      box(group, { x0: x - size / 2, x1: x + size / 2, z0: z - size / 2, z1: z + size / 2, y0: 0, y1: wallTop + 0.02, color: 0 }, undefined, surfaceMaterial('concrete', size, wallTop));
    });
    for (const { plan, spaceIndex, enclosure } of full ? layout.stairs : []) {
      const stairMaterial = layout.spaces[spaceIndex]?.space.stairMaterial ?? null;
      const color = stairMaterial ? STAIR_COLORS[stairMaterial] : plan.type === 'ramp' ? STAIR_COLORS.concrete : 0xb9ab97, pick = floorPick(layout.spaces[spaceIndex]?.space.line ?? floor.line), stairSpace = layout.spaces[spaceIndex]?.space;
      for (const tread of plan.treads) {
        const top = tread.index * plan.riserHeight;
        if (plan.spiral && tread.outline.length === 3) {
          // A spiral wedge: a thin slab turned to the tread's angle.
          const [c, a, b] = tread.outline;
          if (!c || !a || !b) continue;
          const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, radius = Math.hypot(mx - c[0], mz - c[1]);
          const slab = new THREE.Mesh(new THREE.BoxGeometry(radius, 0.2, Math.max(0.6, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.9)), material(color, stairMaterial === 'glass' ? 0.45 : 1));
          slab.position.set((c[0] + mx) / 2, top - 0.1, (c[1] + mz) / 2);
          slab.rotation.y = -Math.atan2(mz - c[1], mx - c[0]);
          slab.castShadow = true;
          group.add(tag(slab, pick));
          continue;
        }
        // Open risers and open stairs float; an enclosed one keeps a solid underside; a solid one reaches the floor.
        const floating = (stairSpace?.openRisers ?? false) || stairSpace?.under === 'open';
        const bottom = plan.type === 'escalator' ? Math.max(0, top - ESCALATOR_TRUSS) : floating ? top - 0.22 : stairSpace?.under === 'enclosed' ? Math.max(0, top - SOFFIT) : 0;
        step(group, tread.outline, bottom, top, floating && !stairMaterial ? 0x8a6a46 : color, pick, stairMaterial === 'glass' ? 0.45 : 1);
      }
      for (const incline of plan.inclines) rampSlab(group, incline, color, pick);
      if (stairSpace?.under === 'open') stringer(group, plan, pick);
      if (enclosure && stairSpace) {
        const room = layout.spaces.findIndex(placed => placed.beneath === spaceIndex);
        const under = layout.spaces[room], own = layout.spaces[spaceIndex];
        // A side shared with the stair's wall already has that wall, unless the stair opens it.
        const standing = new Set(under && own ? [...sharedSides(under, own)].filter(side => !own.space.openings.some(each => each.type === 'open' && each.side === side)) : []);
        enclose(group, plan, enclosure, under ? floorPick(under.space.line) : pick, room < 0 ? null : {
          standing,
          doors: layout.openings.filter(placed => placed.spaceIndex === room),
          finishes: layout.wallFinishes.filter(finish => finish.spaceIndex === room),
        });
      }
      // A balustrade on every flight edge that is not against the stair's own wall.
      const rail = stairSpace?.stairRail;
      const placedStair = layout.spaces[spaceIndex];
      if (rail && placedStair) {
        const c = placedStair.clear, near = (a: number, b: number): boolean => Math.abs(a - b) < 0.06;
        const opened = new Set(placedStair.space.openings.filter(o => o.type === 'open').map(o => o.side));
        const onWall = (e: { from: Point; to: Point }): boolean => {
          const side: Side | null = near(e.from[0], c.x) && near(e.to[0], c.x) ? 'w' : near(e.from[0], c.x + c.width) && near(e.to[0], c.x + c.width) ? 'e'
            : near(e.from[1], c.y) && near(e.to[1], c.y) ? 'n' : near(e.from[1], c.y + c.height) && near(e.to[1], c.y + c.height) ? 's' : null;
          return side !== null && !opened.has(side);
        };
        const metal = material(0x26272a), H = 3;
        for (const edge of plan.edges) {
          if (plan.type !== 'escalator' && onWall(edge)) continue;
          const [ax, az] = edge.from, [bx, bz] = edge.to, length = Math.hypot(bx - ax, bz - az);
          if (length < 0.3) continue;
          const at = (t: number): [number, number, number] => [ax + (bx - ax) * t, edge.h0 + (edge.h1 - edge.h0) * t, az + (bz - az) * t];
          const bar = (from: [number, number, number], to: [number, number, number], size: number): void => {
            const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to), span = start.distanceTo(end);
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(span, size, size), metal);
            mesh.position.copy(start.clone().add(end).multiplyScalar(0.5));
            mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), end.clone().sub(start).normalize());
            mesh.castShadow = true;
            group.add(tag(mesh, pick));
          };
          const lift = (p: [number, number, number], dy: number): [number, number, number] => [p[0], p[1] + dy, p[2]];
          bar(lift(at(0), H), lift(at(1), H), 0.12);
          if (rail === 'glass') group.add(faceMesh([[ax, edge.h0 + 0.2, az], [bx, edge.h1 + 0.2, bz], [bx, edge.h1 + H - 0.1, bz], [ax, edge.h0 + H - 0.1, az]], 0, glass, pick));
          const spacing = rail === 'grill' ? 0.45 : 3;
          const count = Math.max(1, Math.round(length / spacing));
          for (let i = 0; i <= count; i++) { const p = at(i / count); bar(p, lift(p, H), rail === 'grill' ? 0.05 : 0.1); }
          if (rail === 'metal') for (const dy of [1, 2]) bar(lift(at(0), dy), lift(at(1), dy), 0.05);
        }
      }
      for (const landing of plan.landings) {
        const xs = landing.outline.map(p => p[0]), zs = landing.outline.map(p => p[1]);
        const low = plan.type === 'escalator' ? Math.max(0, landing.height - ESCALATOR_TRUSS) : plan.type === 'ramp' ? Math.max(0, landing.height - RAMP_SLAB) : stairSpace?.under === 'open' ? landing.height - 0.25 : stairSpace?.under === 'enclosed' ? Math.max(0, landing.height - SOFFIT) : 0;
        box(group, { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: low, y1: Math.max(landing.height, 0.05), color }, pick);
      }
      if (plan.spiral) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, floor.storeyHeight, 16), material(0x6b6e73));
        post.position.set(plan.spiral.cx, floor.storeyHeight / 2, plan.spiral.cy);
        group.add(tag(post, pick));
      }
    }
  }
  for (const placed of full ? layout.items : []) {
    // Ceiling lights would float above cut walls.
    if (options.cutaway && placed.item.entry.mount === 'ceiling') continue;
    if (!options.layers.has(placed.item.entry.layer)) continue;
    const under = placed.item.entry.keyword === 'stairshelves' ? layout.stairs.find(stair => stair.spaceIndex === placed.spaceIndex) : undefined;
    if (under) { stairShelves(group, under.plan, placed, { kind: 'item', floorIndex, line: placed.item.line }); continue; }
    const level = layout.spaces[placed.spaceIndex]?.space.floorLevel ?? 0, standing = new THREE.Group();
    // Ceiling things hang from the storey's ceiling, wherever the floor is.
    standing.position.y = placed.item.entry.mount === 'ceiling' ? 0 : level;
    standing.userData['wallTag'] = { floorIndex } satisfies WallTag;
    group.add(standing);
    // In a room under a stair the ceiling is the stair: lights hang below the steps there.
    const beneath = layout.spaces[placed.spaceIndex]?.beneath, flight = layout.stairs.find(each => each.spaceIndex === beneath)?.plan;
    const height = flight ? Math.min(floor.storeyHeight, headroomUnder(flight, placed.rect) + SLAB) : floor.storeyHeight;
    addItem(standing, placed, height, { kind: 'item', floorIndex, line: placed.item.line }, options.evening);
    // Ceiling lights light the rooms at night and indoors on a walk (the ceilings shade the sun).
    if ((options.evening || options.ceilings) && placed.item.entry.mount === 'ceiling' && placed.item.entry.keyword !== 'ceilingfan') {
      const glow = new THREE.PointLight(0xffd6a0, options.evening ? 60 : 32, 24, 1.6);
      glow.position.set(placed.rect.x + placed.rect.width / 2, height - SLAB - 0.8, placed.rect.y + placed.rect.height / 2);
      group.add(glow);
    }
  }
  return group;
}

/** One wall slab from a to b, `thickness` toward `inward`, standing on the ground. */
function wallSlab(group: THREE.Group, from: Point, to: Point, inward: Point, thickness: number, height: number, faces: THREE.Material, pick?: Pick): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length < 0.05) return;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, height, thickness), faces);
  mesh.position.set((from[0] + to[0]) / 2 + inward[0] * thickness / 2, -SLAB + height / 2, (from[1] + to[1]) / 2 + inward[1] * thickness / 2);
  mesh.rotation.y = -Math.atan2(to[1] - from[1], to[0] - from[0]);
  mesh.castShadow = !faces.transparent;
  mesh.receiveShadow = true;
  group.add(tag(mesh, pick));
}

/** A solid slope: `height` at the edge from–to, falling to nothing `reach` outward; y counts from `base`. */
function slope(group: THREE.Group, from: Point, to: Point, outward: Point, reach: number, height: number, base: number, faces: THREE.Material, pick: Pick): void {
  const far = (point: Point): Point => [point[0] + outward[0] * reach, point[1] + outward[1] * reach];
  const at = ([x, z]: Point, y: number): Point3 => [x, y, z];
  const end = far(to), start = far(from);
  for (const face of [
    [at(from, height), at(to, height), at(end, 0), at(start, 0)],
    [at(from, 0), at(from, height), at(start, 0)],
    [at(to, height), at(to, 0), at(end, 0)],
  ]) group.add(faceMesh(face, base, faces, pick));
}

function addBoundary(group: THREE.Group, boundary: Boundary, evening: boolean): void {
  const pick: Pick = { kind: 'line', line: boundary.line };
  // Outside the plot the ground is the street, `drop` below the plot.
  for (const apron of boundary.aprons) slope(group, apron.from, apron.to, apron.outward, apron.reach, apron.drop, -SLAB - apron.drop, material(0xcfc9bd), { kind: 'line', line: apron.line });
  for (const piece of boundary.pieces) {
    const length = Math.hypot(piece.to[0] - piece.from[0], piece.to[1] - piece.from[1]);
    wallSlab(group, piece.from, piece.to, piece.inward, boundary.thickness, boundary.height, tinted(surfaceMaterial(piece.material, length, boundary.height), piece.color), pick);
    if (!piece.fence || length < 0.5) continue;
    // A railing on top: a rail along it and bars every 6in, in from the outer face.
    const metal = material(piece.fence.color ? new THREE.Color(piece.fence.color).getHex() : 0x26272a);
    const along: Point = [(piece.to[0] - piece.from[0]) / length, (piece.to[1] - piece.from[1]) / length];
    const offset = boundary.thickness / 2, base = -SLAB + boundary.height, top = base + piece.fence.height;
    const at = (t: number): Point => [piece.from[0] + along[0] * t + piece.inward[0] * offset, piece.from[1] + along[1] * t + piece.inward[1] * offset];
    const rail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.08, 0.08), metal);
    const [mx, mz] = at(length / 2);
    rail.position.set(mx, top, mz);
    rail.rotation.y = -Math.atan2(along[1], along[0]);
    group.add(tag(rail, pick));
    const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, piece.fence.height, 0.05), metal, Math.max(1, Math.floor(length / 0.5)));
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < bars.count; i++) { const [bx, bz] = at(0.25 + i * 0.5); matrix.makeTranslation(bx, base + piece.fence.height / 2, bz); bars.setMatrixAt(i, matrix); }
    bars.castShadow = true;
    group.add(tag(bars, pick));
  }
  // Gates: a dark grille the wall's height.
  for (const gate of boundary.gates) wallSlab(group, gate.from, gate.to, gate.inward, 0.15, boundary.height * 0.95, material(gate.gate.color ? parseInt(gate.gate.color.slice(1), 16) : 0x2d3036, 0.85), { kind: 'line', line: gate.gate.line });
  // Lamps on top of the wall; in the evening the first dozen light the plot.
  boundary.lamps.forEach((lamp, index) => {
    const [x, z] = [lamp.at[0] + lamp.inward[0] * boundary.thickness / 2, lamp.at[1] + lamp.inward[1] * boundary.thickness / 2];
    const base = -SLAB + boundary.height;
    box(group, { x0: x - 0.35, x1: x + 0.35, z0: z - 0.35, z1: z + 0.35, y0: base, y1: base + 0.15, color: 0x26272a }, { kind: 'line', line: lamp.line });
    const globe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.5), shared(`globe|${evening}`, () => new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffd89a, emissiveIntensity: evening ? 1.6 : 0.3, roughness: 0.3 })));
    globe.position.set(x, base + 0.5, z);
    group.add(tag(globe, { kind: 'line', line: lamp.line }));
    if (evening && index < 12) {
      const light = new THREE.PointLight(0xffd08a, 25, 18, 1.8);
      light.position.set(x + lamp.inward[0] * 0.8, base + 0.6, z + lamp.inward[1] * 0.8);
      group.add(light);
    }
  });
}

export function addSiteFeature(group: THREE.Group, placed: PlacedSiteItem, pick: Pick, standsOn = 0, evening = false): void {
  const { rect, item } = placed, feature = item.feature;
  const color = new THREE.Color(feature.color).getHex();
  // A feature on another (a lounger on the deck) stands on its top.
  const ground = -SLAB + Math.max(0, standsOn), cx = rect.x + rect.width / 2, cz = rect.y + rect.height / 2;
  const post = (x: number, z: number, height: number, tint = 0x6e4f33, size = 0.35): void => { box(group, { x0: x - size / 2, x1: x + size / 2, z0: z - size / 2, z1: z + size / 2, y0: ground, y1: ground + height, color: tint }, pick); };
  const blob = (radius: number, x: number, y: number, z: number, tint: number): void => {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 1), shared(`foliage|${tint}`, () => new THREE.MeshStandardMaterial({ color: tint, roughness: 0.95, flatShading: true })));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(tag(mesh, pick));
  };
  const cylinder = (radius: number, y0: number, y1: number, tint: number, x = cx, z = cz): void => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, y1 - y0, 28), material(tint));
    mesh.position.set(x, ground + (y0 + y1) / 2, z);
    mesh.castShadow = true;
    group.add(tag(mesh, pick));
  };
  switch (feature.keyword) {
    case 'watertank': case 'septictank': {
      // A concrete top flush with the ground, and its covers.
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground, y1: ground + feature.elevation, color }, pick);
      const covers = feature.keyword === 'septictank' ? [0.25, 0.75] : [0.2];
      for (const at of covers) box(group, { x0: rect.x + rect.width * at - 0.9, z0: cz - 0.9, x1: rect.x + rect.width * at + 0.9, z1: cz + 0.9, y0: ground + feature.elevation, y1: ground + feature.elevation + 0.08, color: 0x6b6e73 }, pick);
      return;
    }
    case 'manhole': cylinder(Math.min(rect.width, rect.height) / 2, 0, feature.elevation, 0x6b6e73); return;
    case 'gullytrap': box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground, y1: ground + feature.elevation, color: 0x565a5f }, pick); return;
    case 'borewell': cylinder(Math.min(rect.width, rect.height) / 2, 0, 0.3, 0xb6b3ad); cylinder(0.25, 0.3, feature.elevation, 0x3f6f9a); return;
    case 'standtank': {
      for (const [x, z] of [[rect.x + 0.3, rect.y + 0.3], [rect.x + rect.width - 0.3, rect.y + 0.3], [rect.x + 0.3, rect.y + rect.height - 0.3], [rect.x + rect.width - 0.3, rect.y + rect.height - 0.3]] as const) post(x, z, feature.elevation - 5, 0x4a4d52, 0.3);
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground + feature.elevation - 5, y1: ground + feature.elevation - 4.7, color: 0x4a4d52 }, pick);
      cylinder(Math.min(rect.width, rect.height) * 0.45, feature.elevation - 4.7, feature.elevation, color);
      return;
    }
    case 'generator': case 'condenser': {
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground + 0.2, y1: ground + feature.elevation, color }, pick);
      box(group, { x0: rect.x + 0.2, z0: rect.y + rect.height - 0.02, x1: rect.x + rect.width - 0.2, z1: rect.y + rect.height + 0.03, y0: ground + feature.elevation * 0.3, y1: ground + feature.elevation * 0.8, color: 0x2f3133 }, pick);
      return;
    }
    case 'pool':
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground, y1: ground + 0.15, color: 0xf2f0ea }, pick);
      box(group, { x0: rect.x + 0.6, z0: rect.y + 0.6, x1: rect.x + rect.width - 0.6, z1: rect.y + rect.height - 0.6, y0: ground, y1: ground + 0.17, color: 0x3fa9d6, opacity: 0.88 }, pick);
      return;
    case 'lawn': case 'garden':
      texturedSlab(group, 'grass', rect.x, rect.y, rect.x + rect.width, rect.y + rect.height, ground, ground + Math.max(0.03, feature.keyword === 'garden' ? 0.3 : 0.03), pick);
      if (feature.keyword === 'garden') for (let x = rect.x + 1; x < rect.x + rect.width - 0.5; x += 2) blob(0.8, x, ground + 0.9, cz, 0x5f8f4e);
      return;
    case 'tree': {
      const radius = Math.min(rect.width, rect.height) / 2;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, feature.elevation * 0.45, 8), material(0x6b4f36));
      trunk.position.set(cx, ground + feature.elevation * 0.225, cz);
      trunk.castShadow = true;
      group.add(tag(trunk, pick));
      blob(radius * 0.75, cx, ground + feature.elevation * 0.6, cz, 0x5c8a48);
      blob(radius * 0.55, cx + radius * 0.35, ground + feature.elevation * 0.75, cz - radius * 0.2, 0x6c9b52);
      blob(radius * 0.5, cx - radius * 0.3, ground + feature.elevation * 0.8, cz + radius * 0.25, 0x4f7d40);
      return;
    }
    case 'shrub': blob(Math.min(rect.width, rect.height) / 2, cx, ground + feature.elevation / 2, cz, 0x6b9a57); return;
    case 'planterwall': {
      box(group, { x0: rect.x, x1: rect.x + rect.width, z0: rect.y, z1: rect.y + rect.height, y0: ground, y1: ground + 1.6, color: 0x5a5c60 }, pick);
      const along = rect.width >= rect.height;
      for (let at = 0.8; at < (along ? rect.width : rect.height) - 0.4; at += 1.2) blob(0.6, along ? rect.x + at : cx, ground + 2, along ? cz : rect.y + at, at % 2 > 1 ? 0x6b9a57 : 0x4f7a43);
      return;
    }
    case 'pot': {
      const radius = Math.min(rect.width, rect.height) / 2;
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.75, feature.elevation * 0.45, 20), material(color));
      pot.position.set(cx, ground + feature.elevation * 0.225, cz);
      pot.castShadow = true;
      group.add(tag(pot, pick));
      blob(radius * 0.95, cx, ground + feature.elevation * 0.75, cz, 0x5f8f4e);
      return;
    }
    case 'firepit': {
      const radius = Math.min(rect.width, rect.height) / 2;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, feature.elevation, 24, 1, true), material(0x8f8c89));
      ring.position.set(cx, ground + feature.elevation / 2, cz);
      group.add(tag(ring, pick));
      const fire = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, 0.1, 24), shared('fire', () => new THREE.MeshStandardMaterial({ color: 0x3a2a20, emissive: 0xff7a2a, emissiveIntensity: 0.6 })));
      fire.position.set(cx, ground + feature.elevation * 0.6, cz);
      group.add(tag(fire, pick));
      return;
    }
    case 'umbrella': {
      const radius = Math.min(rect.width, rect.height) / 2;
      post(cx, cz, feature.elevation, 0xd8d3c8, 0.15);
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(radius, 1.4, 8), material(color));
      canopy.position.set(cx, ground + feature.elevation - 0.4, cz);
      canopy.castShadow = true;
      group.add(tag(canopy, pick));
      return;
    }
    case 'shade': case 'pergola': {
      const h = feature.elevation;
      for (const [x, z] of [[rect.x + 0.3, rect.y + 0.3], [rect.x + rect.width - 0.3, rect.y + 0.3], [rect.x + 0.3, rect.y + rect.height - 0.3], [rect.x + rect.width - 0.3, rect.y + rect.height - 0.3]] as const) post(x, z, h, feature.keyword === 'shade' ? 0x6b6e73 : 0x8a6a46, feature.keyword === 'shade' ? 0.25 : 0.5);
      if (feature.keyword === 'shade') {
        box(group, { x0: rect.x + 0.3, z0: rect.y + 0.3, x1: rect.x + rect.width - 0.3, z1: rect.y + rect.height - 0.3, y0: ground + h - 0.6, y1: ground + h - 0.55, color }, pick);
        return;
      }
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + 0.5, y0: ground + h - 0.6, y1: ground + h, color: 0x8a6a46 }, pick);
      box(group, { x0: rect.x, z0: rect.y + rect.height - 0.5, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground + h - 0.6, y1: ground + h, color: 0x8a6a46 }, pick);
      for (let x = rect.x + 0.5; x < rect.x + rect.width - 0.3; x += 1) box(group, { x0: x, z0: rect.y, x1: x + 0.2, z1: rect.y + rect.height, y0: ground + h, y1: ground + h + 0.4, color }, pick);
      return;
    }
    case 'lounger':
      box(group, { x0: rect.x, z0: rect.y + rect.height * 0.3, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground, y1: ground + 1.2, color }, pick);
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height * 0.3, y0: ground, y1: ground + 2.4, color }, pick);
      return;
    case 'seat':
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground, y1: ground + 1.5, color }, pick);
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + 0.3, y0: ground + 1.5, y1: ground + feature.elevation, color }, pick);
      return;
    case 'patiotable': {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(rect.width, rect.height) / 2 - 0.8, Math.min(rect.width, rect.height) / 2 - 0.8, 0.12, 24), material(color));
      top.position.set(cx, ground + feature.elevation, cz);
      top.castShadow = true;
      group.add(tag(top, pick));
      post(cx, cz, feature.elevation, 0x6b6e73, 0.15);
      for (const [x, z] of [[cx, rect.y + 0.4], [cx, rect.y + rect.height - 0.4], [rect.x + 0.4, cz], [rect.x + rect.width - 0.4, cz]] as const) box(group, { x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4, y0: ground, y1: ground + 1.5, color: 0xe3dccd }, pick);
      return;
    }
    case 'hedge': box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground, y1: ground + feature.elevation, color: 0x587f46 }, pick); return;
    case 'bollard': {
      box(group, { x0: cx - 0.3, x1: cx + 0.3, z0: cz - 0.3, z1: cz + 0.3, y0: ground, y1: ground + feature.elevation - 0.5, color: 0x3a3c40 }, pick);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), lamp(evening));
      head.position.set(cx, ground + feature.elevation - 0.25, cz);
      group.add(tag(head, pick));
      if (evening) glowLight(group, cx, ground + feature.elevation, cz, 10, 10);
      return;
    }
    case 'steps': {
      const count = 3;
      for (let i = 0; i < count; i++) box(group, { x0: rect.x, z0: rect.y + rect.height * i / count, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground, y1: ground + feature.elevation * (i + 1) / count, color }, pick);
      return;
    }
    default:
      box(group, { x0: rect.x, z0: rect.y, x1: rect.x + rect.width, z1: rect.y + rect.height, y0: ground, y1: ground + Math.max(0.03, feature.elevation), color }, pick);
  }
}

const roofMaterials = new Map<string, THREE.MeshStandardMaterial>();
/** A roof or gable material whose texture repeats every 4ft of the face (the faces carry UVs in feet / 4). */
function faceMaterial(keyword: string, color: string | null): THREE.MeshStandardMaterial {
  const key = `${keyword}|${color ?? ''}`;
  let found = roofMaterials.get(key);
  if (!found) {
    found = tinted(surfaceMaterial(keyword, 4, 4), color).clone();
    found.side = THREE.DoubleSide;
    roofMaterials.set(key, found);
  }
  return found;
}

/** One flat face (3 or 4 points, fanned), its texture laid out along the face. */
function faceMesh(points: readonly Point3[], base: number, faces: THREE.Material, pick: Pick): THREE.Mesh {
  const [p0, p1] = points;
  if (!p0 || !p1) throw new Error('A roof face needs at least three points.');
  const origin = new THREE.Vector3(p0[0], p0[1] + base, p0[2]);
  const vertices = points.map(([x, y, z]) => new THREE.Vector3(x, y + base, z));
  const u = new THREE.Vector3().subVectors(vertices[1] ?? origin, origin).normalize();
  const normal = new THREE.Vector3().subVectors(vertices[1] ?? origin, origin).cross(new THREE.Vector3().subVectors(vertices[2] ?? origin, origin)).normalize();
  const v = new THREE.Vector3().crossVectors(normal, u);
  const positions: number[] = [], uvs: number[] = [];
  for (let i = 1; i + 1 < vertices.length; i++) for (const vertex of [vertices[0], vertices[i], vertices[i + 1]]) {
    if (!vertex) continue;
    positions.push(vertex.x, vertex.y, vertex.z);
    const offset = new THREE.Vector3().subVectors(vertex, origin);
    uvs.push(offset.dot(u) / 4, offset.dot(v) / 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, faces);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return tag(mesh, pick);
}

/** Above this many rooms, doors, windows and things on the floors shown, only the floor looked into is built in full. */
const LARGE_BUILDING = 500;

/** A floor as built, with what building it left behind: the walls to walk into and the evening lights it took. */
interface BuiltFloor { readonly group: THREE.Group; readonly colliders: readonly Collider[]; readonly lights: number }

/** Everything buildFloor reads, as text: the same text builds the same floor. */
function floorKey(layout: FloorLayout, floorIndex: number, compiled: Compiled, options: SceneOptions, detail: FloorDetail, walkable: boolean, lightsLeft: number): string {
  const building = compiled.document.buildings[layout.floor.building];
  const read = [floorIndex, detail, walkable, lightsLeft, [...options.layers].sort(), options.cutaway, options.evening, options.ceilings, options.roof,
    building?.construction ?? null, building?.columns?.size ?? null, coversFromBelow(layout, compiled), layout];
  // Parsed statements and the floor's own copy of its spaces repeat what the placed spaces already say.
  return JSON.stringify(read, (key, value: unknown) => {
    if (key === 'statement') return undefined;
    if (value === layout.floor) { const { spaces: _spaces, order: _order, ...rest } = layout.floor; return rest; }
    return value instanceof Map || value instanceof Set ? [...value] : value;
  });
}

function disposeMeshes(root: THREE.Object3D): void {
  root.traverse(node => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
}

export class PlanScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly ambientOcclusion: GTAOPass;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(ORBIT_FOV, 1, 0.5, 2000);
  private readonly controls: OrbitControls;
  private readonly content = new THREE.Group();
  private readonly highlights = new THREE.Group();
  private readonly sun = new THREE.DirectionalLight(0xfff1de, 2.6);
  private readonly sky = new THREE.HemisphereLight(0xdfeaff, 0xb9ae98, 0.55);
  private readonly fill = new THREE.AmbientLight(0xfff4e8, 0);
  private colliders: Collider[] = [];
  private walker: PointerLockControls | null = null;
  private readonly keys = new Set<string>();
  private lastFrame = 0;
  private walking = false;
  /** Mouse look speed while walking. */
  private lookSpeed = 1.6;
  /** Each walking frame: where you stand (plot x, z) and the way you look. */
  onWalkMove: (x: number, z: number, dirX: number, dirZ: number) => void = () => undefined;
  /** Where the camera looks, in radians clockwise from plan north, whenever the view is drawn. */
  onHeading: (heading: number) => void = () => undefined;
  private pressedAt: { x: number; y: number } | null = null;
  private compiled: Compiled | null = null;
  /** While walking: whether the mouse is turning your head (true) or free to click on things (false). */
  onLookChange: (looking: boolean) => void = () => undefined;
  /** While looking around: what the centre dot points at, when it changes. */
  onAim: (pick: Pick | null) => void = () => undefined;
  private aimed = '';
  private aimedAt = 0;
  /** Called when the walk ends, so the page can restore its controls. */
  onWalkEnd: () => void = () => undefined;
  /** Called on a click (not a drag) with what it landed on; null for empty space. */
  onPick: (pick: Pick | null) => void = () => undefined;
  /** Called when a piece of furniture was dragged across its floor, by dx, dz feet. */
  onItemDrag: (floorIndex: number, line: number, dx: number, dz: number, constrain: boolean) => void = () => undefined;
  /** The selection: only it moves when dragged (anything does with Shift). */
  private selectedLines: ReadonlySet<number> = new Set();
  /** Where the plan says a dragged item would really go (its wall, its counter), so the preview shows that. */
  dragSpot: (floorIndex: number, line: number, dx: number, dz: number, constrain: boolean) => { dx: number; dy: number; turn: number } | null = () => null;
  /** The last click and what it was on: letting go of a selection can resize the view before the second click. */
  private lastPress: { at: number; x: number; y: number; pick: Pick | null } | null = null;
  /** The selected wall: a press on it drags it across. */
  draggableWall: { floorIndex: number; line: number; side: Side } | null = null;
  onWallDrag: (floorIndex: number, line: number, side: Side, delta: number) => void = () => undefined;
  private wallDrag: { floorIndex: number; line: number; side: Side; plane: THREE.Plane; from: THREE.Vector3; ghost: THREE.Mesh; delta: number; x: number; y: number } | null = null;
  private itemDrag: { object: THREE.Object3D; floorIndex: number; line: number; plane: THREE.Plane; from: THREE.Vector3; start: THREE.Vector3; x: number; y: number; constrain: boolean; turned: number; delta: { dx: number; dz: number } } | null = null;
  /** Floors built by the last update, by what they were built from: an edit rebuilds only the floors it changed. */
  private floors = new Map<string, BuiltFloor>();
  /** A batched item lifted out for the drag in progress. */
  private lifted: Lifted | null = null;
  private readonly resizeObserver: ResizeObserver;
  private framed = false;
  private readonly container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.domElement.className = 'scene-canvas';
    this.renderer.domElement.tabIndex = 0;
    container.append(this.renderer.domElement);
    // Soft light from every direction (a studio room), so faces in shade still read as 3D.
    const environment = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = environment.fromScene(new RoomEnvironment(), 0.04).texture;
    environment.dispose();
    this.scene.background = new THREE.Color(0xeef2f4);
    this.scene.add(this.sky, this.fill);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target, this.content, this.highlights);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Ambient occlusion darkens corners and contact lines, the cue that makes rooms read as rooms.
    this.ambientOcclusion = new GTAOPass(this.scene, this.camera, 512, 512);
    this.ambientOcclusion.updateGtaoMaterial({ radius: 2.2, distanceExponent: 1.4, thickness: 2, scale: 1.1, samples: 16 });
    this.ambientOcclusion.blendIntensity = 0.85;
    this.composer.addPass(this.ambientOcclusion);
    this.composer.addPass(new OutputPass());
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.addEventListener('change', () => this.render());
    // Space + drag pans, like the 2D plan; OrbitControls reads its buttons on each press.
    this.renderer.domElement.addEventListener('pointerdown', event => {
      this.renderer.domElement.focus({ preventScroll: true });
      this.controls.mouseButtons = { LEFT: isHandHeld() ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      this.pressedAt = event.button === 0 && !isHandHeld() ? { x: event.clientX, y: event.clientY } : null;
      // A press on furniture drags it instead of turning the view.
      this.itemDrag = this.pressedAt && !this.walking ? this.grabItem(event.clientX, event.clientY, event.shiftKey) : null;
      this.wallDrag = this.pressedAt && !this.walking && !this.itemDrag ? this.grabWall(event.clientX, event.clientY) : null;
      if (this.itemDrag || this.wallDrag) { this.controls.enabled = false; this.renderer.domElement.setPointerCapture(event.pointerId); }
    }, { capture: true });
    this.renderer.domElement.addEventListener('pointermove', event => {
      const wall = this.wallDrag;
      if (wall) {
        const point = this.rayAt(event.clientX, event.clientY).ray.intersectPlane(wall.plane, new THREE.Vector3());
        if (!point) return;
        const across = wall.side === 'n' || wall.side === 's' ? 'z' : 'x';
        wall.delta = Math.round((point[across] - wall.from[across]) * 2) / 2;
        wall.ghost.position[across] = wall.ghost.userData['home'] + wall.delta;
        wall.ghost.visible = true;
        this.render();
        return;
      }
      const drag = this.itemDrag;
      if (!drag || Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <= 4) return;
      const point = this.rayAt(event.clientX, event.clientY).ray.intersectPlane(drag.plane, new THREE.Vector3());
      if (!point) return;
      let dx = point.x - drag.from.x, dz = point.z - drag.from.z;
      drag.delta = { dx, dz };
      const spot = drag.floorIndex < 0 ? null : this.dragSpot(drag.floorIndex, drag.line, dx, dz, drag.constrain);
      // Shift keeps a car to one direction.
      if (!spot && drag.constrain) { if (Math.abs(dx) >= Math.abs(dz)) dz = 0; else dx = 0; drag.delta = { dx, dz }; }
      drag.object.position.set(drag.start.x + (spot ? spot.dx : dx), drag.start.y, drag.start.z + (spot ? spot.dy : dz));
      if (spot) drag.object.rotation.y = drag.turned - spot.turn * Math.PI / 180;
      this.clearHighlights();
      this.render();
    });
    this.renderer.domElement.addEventListener('pointerup', event => {
      const pressed = this.pressedAt;
      this.pressedAt = null;
      const wall = this.wallDrag;
      this.wallDrag = null;
      if (wall) {
        this.controls.enabled = true;
        this.highlights.remove(wall.ghost);
        if (Math.abs(wall.delta) >= 0.5) { this.onWallDrag(wall.floorIndex, wall.line, wall.side, wall.delta); return; }
      }
      const drag = this.itemDrag;
      this.itemDrag = null;
      if (this.lifted) { putBack(this.lifted); this.lifted = null; }
      if (drag) {
        this.controls.enabled = true;
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 4) {
          this.onItemDrag(drag.floorIndex, drag.line, drag.delta.dx, drag.delta.dz, drag.constrain);
          return;
        }
      }
      if (!pressed || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 4) return;
      // While looking around the pointer is the dot in the middle; otherwise it is where you clicked.
      if (this.walking && this.walker?.isLocked) { this.onPick(this.pickCentre()); return; }
      // A double click selects; a single click elsewhere only lets go.
      const now = performance.now(), last = this.lastPress;
      const again = !!last && now - last.at < 450 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 8;
      const pick = again ? last.pick : this.pickAt(event.clientX, event.clientY);
      this.lastPress = again ? null : { at: now, x: event.clientX, y: event.clientY, pick };
      if (again) this.onPick(pick);
      else if (this.selectedLines.size && !(pick && this.selectedLines.has(pick.line))) this.onPick(null);
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    window.addEventListener('keydown', event => { if (this.walking && !typing()) this.keys.add(event.code); });
    window.addEventListener('keyup', event => this.keys.delete(event.code));
  }

  update(compiled: Compiled, options: SceneOptions): void {
    this.compiled = compiled;
    lightBudget = LIGHT_BUDGET;
    this.colliders = [];
    this.scene.background = new THREE.Color(options.evening ? 0x0e1726 : 0xeef2f4);
    this.scene.environmentIntensity = options.evening ? 0.06 : options.ceilings ? 0.45 : 0.35;
    this.sky.intensity = options.evening ? 0.12 : 0.55;
    this.sun.intensity = options.evening ? 0.1 : 2.6;
    this.fill.intensity = options.ceilings ? (options.evening ? 0.12 : 0.35) : 0;
    if (this.lifted) { putBack(this.lifted); this.lifted = null; }
    const cached = new Set<THREE.Object3D>([...this.floors.values()].map(built => built.group));
    for (const child of [...this.content.children]) {
      this.content.remove(child);
      if (!cached.has(child)) disposeMeshes(child);
    }
    this.clearHighlights();
    const plot = compiled.document.plot?.polygon;
    if (plot && plot.length >= 3) {
      const shape = new THREE.Shape(plot.map(([x, y]) => new THREE.Vector2(x, -y)));
      // The ground opens over basements so they can be seen.
      for (const layout of compiled.floors) {
        const { at, width, depth, level } = layout.floor;
        if (level >= 0 || !(width > 0) || level > options.topLevel) continue;
        shape.holes.push(new THREE.Path([new THREE.Vector2(at.x, -at.y), new THREE.Vector2(at.x, -at.y - depth), new THREE.Vector2(at.x + width, -at.y - depth), new THREE.Vector2(at.x + width, -at.y)]));
      }
      // And over sunken rooms on the ground floor.
      for (const layout of compiled.floors) {
        if (layout.floor.level !== 0 || options.topLevel < 0) continue;
        for (const placed of layout.spaces) {
          if (placed.space.floorLevel >= 0 || placed.space.outside) continue;
          const x = layout.floor.at.x + placed.clear.x, y = layout.floor.at.y + placed.clear.y, { width, height } = placed.clear;
          shape.holes.push(new THREE.Path([new THREE.Vector2(x, -y), new THREE.Vector2(x, -y - height), new THREE.Vector2(x + width, -y - height), new THREE.Vector2(x + width, -y)]));
        }
      }
      const xs = plot.map(([x]) => x), ys = plot.map(([, y]) => y);
      // The plot's ground cover; grass is the default.
      const cover = compiled.document.plot?.ground ?? 'grass';
      const grass = surfaceMaterial(cover, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)).clone();
      if (cover === 'grass') grass.color = new THREE.Color(0xd7e6c8);
      const ground = new THREE.Mesh(new THREE.ShapeGeometry(shape), grass);
      // ShapeGeometry UVs are in feet: one texture repeat per 4ft.
      const uv = ground.geometry.attributes['uv'];
      if (uv) { for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 4); uv.needsUpdate = true; }
      grass.map = grass.map?.clone() ?? null;
      if (grass.map) grass.map.repeat.set(1, 1);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -SLAB - 0.02;
      ground.receiveShadow = true;
      this.content.add(ground);
    }
    // Everything outside the floors (site, roofs, plinths, beams, posts) is batched as one more root.
    const outside = new THREE.Group();
    this.content.add(outside);
    const elevations = levelElevations(compiled);
    if (options.frame) {
      this.buildFrame(compiled, options, elevations, outside);
      batch(outside);
      this.keepFloors(new Map());
      this.finishUpdate();
      return;
    }
    if (options.layers.has('site')) {
      const onGround = new THREE.Group();
      onGround.position.y = -SLAB;
      outside.add(onGround);
      compiled.site.forEach((placed, index) => {
        const host = placed.parent === null ? undefined : compiled.site[placed.parent];
        addSiteFeature(outside, placed, { kind: 'site', index, line: placed.item.line }, host ? Math.max(0, host.item.feature.elevation) : 0, options.evening);
        for (const car of placed.items) addItem(onGround, car, 10, { kind: 'car', line: car.item.line });
      });
    }
    if (options.layers.has('site') && compiled.boundary) addBoundary(outside, compiled.boundary, options.evening);
    const shown = compiled.floors.map((layout, index) => ({ layout, index }))
      .filter(({ layout }) => layout.floor.level <= options.topLevel && layout.floor.width > 0 && (!options.only || layout.floor.level === options.topLevel));
    // A large building shows the floor looked into (the top one shown) in full and the others as shells.
    const large = shown.reduce((sum, { layout }) => sum + layout.spaces.length + layout.openings.length + layout.items.length, 0) > LARGE_BUILDING;
    const kept = new Map<string, BuiltFloor>();
    for (const { layout, index } of shown) {
      const focused = layout.floor.level === options.topLevel, detail: FloorDetail = large && !focused ? 'shell' : 'full';
      const key = floorKey(layout, index, compiled, options, detail, focused, lightBudget);
      let built = this.floors.get(key);
      if (built) lightBudget -= built.lights;
      else {
        const colliders: Collider[] = [], budget = lightBudget, group = buildFloor(layout, index, compiled, options, colliders, detail);
        batch(group);
        built = { group, colliders, lights: budget - lightBudget };
      }
      kept.set(key, built);
      if (focused) this.colliders.push(...built.colliders);
      built.group.position.set(layout.floor.at.x, options.only ? 0 : elevations[index] ?? 0, layout.floor.at.y);
      this.content.add(built.group);
    }
    this.keepFloors(kept);
    // Roofs sit on the walls of the floor they cover; a dollhouse cut leaves them off.
    if (!options.cutaway && options.roof && !options.only && options.layers.has('structure')) compiled.floors.forEach((layout, index) => {
      const floor = layout.floor, roof = floor.roof;
      if (!roof || floor.level > options.topLevel || !(floor.width > 0)) return;
      const construction = compiled.document.buildings[floor.building]?.construction ?? 'masonry';
      let base = (elevations[index] ?? 0) + floor.storeyHeight - SLAB;
      const pick: Pick = { kind: 'line', line: roof.line };
      if (roof.type === 'flat') {
        // The roof slab, open where a top-floor room has a grating or a skylight instead.
        const holes = layout.spaces.filter(placed => placed.cover).map(placed => ({ x: placed.clear.x, y: placed.clear.y, width: placed.clear.width, height: placed.clear.height }));
        for (const piece of openAreasOf({ x: 0, y: 0, width: floor.width, height: floor.depth }, holes)) {
          box(outside, { x0: floor.at.x + piece.x, x1: floor.at.x + piece.x + piece.width, z0: floor.at.y + piece.y, z1: floor.at.y + piece.y + piece.height, y0: base, y1: base + SLAB, color: 0 }, pick, faceMaterial(roof.material, roof.color));
        }
        for (const placed of layout.spaces) if (placed.cover && placed.cover !== 'none') topCover(outside, placed.cover, floor.at.x + placed.clear.x, floor.at.y + placed.clear.y, floor.at.x + placed.clear.x + placed.clear.width, floor.at.y + placed.clear.y + placed.clear.height, base + SLAB, { kind: 'line', line: placed.space.line });
        base += SLAB;
      }
      const gable = faceMaterial(floor.cladding ?? CONSTRUCTION_FINISH[construction], floor.claddingColor), cover = faceMaterial(roof.material, roof.color);
      const roofOver = (rect: { x: number; y: number; width: number; height: number }, at: number): void => {
        for (const face of roofFaces(roof, rect)) {
          if (roof.type === 'flat' && (face.kind === 'roof' || roof.rail)) continue;
          outside.add(faceMesh(face.points, at, face.kind === 'roof' ? cover : face.kind === 'glass' ? glass : gable, pick));
        }
        if (roof.type === 'flat' && roof.rail) {
          // A roof terrace: a railing round the edge instead of a parapet.
          const faces = roof.rail === 'glass' ? glass : material(0x26272a), metal = material(0x26272a);
          const { x, y, width, height } = rect;
          for (const [x0, z0, x1, z1] of [[x, y, x + width, y + 0.1], [x, y + height - 0.1, x + width, y + height], [x, y, x + 0.1, y + height], [x + width - 0.1, y, x + width, y + height]] as const) {
            if (roof.rail === 'glass') box(outside, { x0, z0, x1, z1, y0: at, y1: at + 3.3, color: 0 }, pick, faces);
            else for (let i = 0; i < 3; i++) box(outside, { x0, z0, x1, z1, y0: at + 1 + i * 1.1, y1: at + 1.08 + i * 1.1, color: 0 }, pick, metal);
            box(outside, { x0, z0, x1, z1, y0: at + 3.3, y1: at + 3.45, color: 0 }, pick, metal);
          }
        }
      };
      roofOver({ x: floor.at.x, y: floor.at.y, width: floor.width, height: floor.depth }, base);
      // Taller rooms carry their own flat roof, up where their walls stop.
      for (const placed of layout.spaces) {
        if (placed.space.raise <= 0 || placed.space.kind === 'void') continue;
        const rect = { x: floor.at.x + placed.x, y: floor.at.y + placed.y, width: placed.width, height: placed.height };
        if (roof.type !== 'flat') {
          // A raised room under a pitched roof gets its own roof of the same kind, higher up.
          for (const face of roofFaces({ ...roof, extras: [] }, rect)) outside.add(faceMesh(face.points, base + placed.space.raise, face.kind === 'roof' ? cover : gable, pick));
          continue;
        }
        const top = base - SLAB + placed.space.raise;
        box(outside, { x0: rect.x, x1: rect.x + rect.width, z0: rect.y, z1: rect.y + rect.height, y0: top, y1: top + SLAB, color: 0 }, pick, faceMaterial(roof.material, roof.color));
        roofOver(rect, top + SLAB);
      }
    });
    // Plinths: the base under a raised building, and steps down from each entrance.
    compiled.floors.forEach((layout, index) => {
      const floor = layout.floor, plinth = compiled.document.buildings[floor.building]?.plinth ?? 0;
      if (!(plinth > 0) || floor.level !== 0 || !(floor.width > 0) || options.only) return;
      const base = (elevations[index] ?? 0) - SLAB, ground = base - plinth, stone = surfaceMaterial('stone', floor.width, plinth), pick: Pick = { kind: 'line', line: floor.line };
      box(outside, { x0: floor.at.x - 0.1, x1: floor.at.x + floor.width + 0.1, z0: floor.at.y - 0.1, z1: floor.at.y + floor.depth + 0.1, y0: ground, y1: base, color: 0 }, pick, stone);
      for (const placed of layout.openings) {
        const band = placed.band;
        if (!band.exterior || !placed.opening.entrance) continue;
        const steps = Math.ceil(plinth / 0.6), rise = (plinth + SLAB) / (steps + 1), outward = band.inward > 0 ? -1 : 1;
        const access = placed.opening.access;
        if (access?.way === 'ramp') {
          const wide = 0.5, height = plinth + SLAB;
          const end = (along: number): Point => (band.horizontal ? [floor.at.x + along, floor.at.y + band.outerFace] : [floor.at.x + band.outerFace, floor.at.y + along]);
          slope(outside, end(placed.start - wide), end(placed.end + wide), band.horizontal ? [0, outward] : [outward, 0], access.reach ?? height * 8, height, ground, stone, pick);
          continue;
        }
        const tread = access?.reach ? access.reach / steps : 1;
        for (let i = 0; i < steps; i++) {
          const reach = (steps - i) * tread, top = ground + rise * (i + 1), wide = 0.5 + (steps - i - 1) * 0.3;
          const across = [band.outerFace, band.outerFace + outward * reach].sort((m, n) => m - n) as [number, number];
          box(outside, band.horizontal
            ? { x0: floor.at.x + placed.start - wide, x1: floor.at.x + placed.end + wide, z0: floor.at.y + across[0], z1: floor.at.y + across[1], y0: ground, y1: top, color: 0 }
            : { x0: floor.at.x + across[0], x1: floor.at.x + across[1], z0: floor.at.y + placed.start - wide, z1: floor.at.y + placed.end + wide, y0: ground, y1: top, color: 0 }, pick, stone);
        }
      }
    });
    // A wing's own roof (a lean-to) sits on its walls.
    if (!options.cutaway && !options.only && options.layers.has('structure')) compiled.floors.forEach((layout, index) => {
      const floor = layout.floor;
      if (floor.level > options.topLevel) return;
      const construction = compiled.document.buildings[floor.building]?.construction ?? 'masonry';
      for (const placed of layout.spaces) {
        const roof = placed.space.roof;
        if (!roof) continue;
        const rect = { x: floor.at.x + placed.x, y: floor.at.y + placed.y, width: placed.width, height: placed.height };
        const top = (elevations[index] ?? 0) + floor.storeyHeight - SLAB + placed.space.raise;
        const walls = faceMaterial(floor.cladding ?? CONSTRUCTION_FINISH[construction], floor.claddingColor), cover = faceMaterial(roof.material, roof.color);
        if (roof.type === 'flat') box(outside, { x0: rect.x, x1: rect.x + rect.width, z0: rect.y, z1: rect.y + rect.height, y0: top, y1: top + SLAB, color: 0 }, { kind: 'line', line: roof.line }, cover);
        for (const face of roofFaces(roof, rect)) if (!(roof.type === 'flat' && face.kind === 'roof')) outside.add(faceMesh(face.points, roof.type === 'flat' ? top + SLAB : top, face.kind === 'roof' ? cover : face.kind === 'glass' ? glass : walls, { kind: 'line', line: roof.line }));
      }
    });
    // Written beams run under every floor (and the roof) that covers both their ends.
    if (options.layers.has('structure') && !options.only && !options.cutaway) this.addBeams(compiled, options, elevations, surfaceMaterial('concrete', 10, 1), outside);
    // Posts: from the ground to the underside of the floor they carry.
    if (options.layers.has('structure') && !options.only) for (const post of compiled.posts) {
      const carried = compiled.floors[post.carries];
      if (carried && carried.floor.level > options.topLevel) continue;
      const top = carried ? (elevations[post.carries] ?? 10) - SLAB : 9;
      box(outside, { x0: post.x - post.size / 2, x1: post.x + post.size / 2, z0: post.y - post.size / 2, z1: post.y + post.size / 2, y0: -SLAB, y1: top, color: 0 }, { kind: 'line', line: post.line }, surfaceMaterial('concrete', post.size, top + SLAB));
    }
    batch(outside);
    this.finishUpdate();
  }

  private addBeams(compiled: Compiled, options: SceneOptions, elevations: readonly number[], faces: THREE.Material, target: THREE.Group): void {
    compiled.floors.forEach((layout, index) => {
      const floor = layout.floor;
      if (floor.level > options.topLevel || !(floor.width > 0)) return;
      const top = (elevations[index] ?? 0) + floor.storeyHeight - SLAB;
      const inside = ([x, y]: readonly [number, number]): boolean => x >= floor.at.x - 0.01 && x <= floor.at.x + floor.width + 0.01 && y >= floor.at.y - 0.01 && y <= floor.at.y + floor.depth + 0.01;
      for (const beam of compiled.beams) {
        if (beam.building !== floor.building || !inside(beam.from) || !inside(beam.to)) continue;
        const dx = beam.to[0] - beam.from[0], dz = beam.to[1] - beam.from[1];
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(dx, dz), 1.1, 0.75), faces);
        mesh.position.set((beam.from[0] + beam.to[0]) / 2, top - 0.55, (beam.from[1] + beam.to[1]) / 2);
        mesh.rotation.y = -Math.atan2(dz, dx);
        mesh.castShadow = true;
        target.add(tag(mesh, { kind: 'line', line: beam.line }));
      }
    });
  }

  /**
   * The bare frame: a column at every grid point from its floor to the next, posts under overhangs, a beam on
   * every wall line under each slab, see-through slabs, and a footing under every column that reaches the ground.
   */
  private buildFrame(compiled: Compiled, options: SceneOptions, elevations: readonly number[], target: THREE.Group): void {
    const concrete = material(0x9ea3a6), steel = material(0x6f7f7a), slab = material(0xb9bdc1, 0.35), footing = material(0x8d8f93);
    compiled.floors.forEach((layout, index) => {
      const floor = layout.floor;
      if (floor.level > options.topLevel || !(floor.width > 0)) return;
      const building = compiled.document.buildings[floor.building], member = building?.construction === 'steel' || building?.construction === 'wood' ? steel : concrete;
      const size = building?.columns?.size ?? 1, base = elevations[index] ?? 0, top = base + floor.storeyHeight - SLAB, beam = Math.max(1, size);
      const x = (value: number): number => floor.at.x + value, z = (value: number): number => floor.at.y + value;
      const pick: Pick = { kind: 'line', line: building?.columns?.line ?? floor.line };
      box(target, { x0: x(0), x1: x(floor.width), z0: z(0), z1: z(floor.depth), y0: base - SLAB, y1: base, color: 0 }, { kind: 'line', line: floor.line }, slab);
      for (const placed of layout.spaces) if (placed.space.outside) box(target, { x0: x(placed.x), x1: x(placed.x + placed.width), z0: z(placed.y), z1: z(placed.y + placed.height), y0: base - SLAB * 0.6, y1: base, color: 0 }, { kind: 'line', line: placed.space.line }, slab);
      for (const [cx, cz] of layout.columns) {
        box(target, { x0: x(cx) - size / 2, x1: x(cx) + size / 2, z0: z(cz) - size / 2, z1: z(cz) + size / 2, y0: base, y1: top, color: 0 }, pick, member);
        if (floor.level === Math.min(...compiled.floors.filter(other => other.floor.building === floor.building).map(other => other.floor.level))) {
          box(target, { x0: x(cx) - size * 1.4, x1: x(cx) + size * 1.4, z0: z(cz) - size * 1.4, z1: z(cz) + size * 1.4, y0: base - SLAB - 1.2, y1: base - SLAB, color: 0 }, pick, footing);
        }
      }
      // Beams: under the slab above, along every wall line, the full length of the line.
      for (const run of layout.walls) {
        if (run.rail || !run.pieces.length) continue;
        const from = Math.min(...run.pieces.map(([a]) => a)), to = Math.max(...run.pieces.map(([, b]) => b)), middle = (run.near + run.far) / 2;
        box(target, run.horizontal
          ? { x0: x(from), x1: x(to), z0: z(middle) - beam / 2, z1: z(middle) + beam / 2, y0: top - beam * 1.4, y1: top, color: 0 }
          : { x0: x(middle) - beam / 2, x1: x(middle) + beam / 2, z0: z(from), z1: z(to), y0: top - beam * 1.4, y1: top, color: 0 }, pick, member);
      }
      // The roof slab (flat roof) or the top of the frame.
      if (!compiled.floors.some(other => other.floor.building === floor.building && other.floor.level === floor.level + 1)) {
        box(target, { x0: x(0), x1: x(floor.width), z0: z(0), z1: z(floor.depth), y0: top, y1: top + SLAB, color: 0 }, { kind: 'line', line: floor.roof?.line ?? floor.line }, slab);
      }
    });
    this.addBeams(compiled, options, elevations, concrete, target);
    for (const post of compiled.posts) {
      const carried = compiled.floors[post.carries];
      if (carried && carried.floor.level > options.topLevel) continue;
      const height = carried ? (elevations[post.carries] ?? 10) - SLAB : 9;
      box(target, { x0: post.x - post.size / 2, x1: post.x + post.size / 2, z0: post.y - post.size / 2, z1: post.y + post.size / 2, y0: -SLAB, y1: height, color: 0 }, { kind: 'line', line: post.line }, concrete);
      box(target, { x0: post.x - post.size * 1.4, x1: post.x + post.size * 1.4, z0: post.y - post.size * 1.4, z1: post.y + post.size * 1.4, y0: -SLAB - 1.2, y1: -SLAB, color: 0 }, { kind: 'line', line: post.line }, footing);
    }
  }

  /** Keeps the floors this update used for the next one, and frees the rest. */
  private keepFloors(kept: Map<string, BuiltFloor>): void {
    const used = new Set([...kept.values()].map(built => built.group));
    for (const built of this.floors.values()) if (!used.has(built.group)) disposeMeshes(built.group);
    this.floors = kept;
  }

  private finishUpdate(): void {
    this.fitShadow(new THREE.Box3().setFromObject(this.content));
    if (!this.framed) { this.frame(); this.framed = true; }
    this.render();
  }

  /** The sun's shadow box is the content's bounds as the sun sees them, so a tower's upper floors cast shadows too. */
  private fitShadow(bounds: THREE.Box3): void {
    const center = bounds.getCenter(new THREE.Vector3()), radius = Math.max(bounds.getBoundingSphere(new THREE.Sphere()).radius, 10);
    this.sun.position.copy(center).addScaledVector(SUN_DIRECTION, radius * 2);
    this.sun.target.position.copy(center);
    const view = new THREE.Matrix4().lookAt(this.sun.position, center, THREE.Object3D.DEFAULT_UP).setPosition(this.sun.position).invert();
    const seen = new THREE.Box3();
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) seen.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(view));
    seen.expandByScalar(1);
    const shadow = this.sun.shadow;
    shadow.camera.left = seen.min.x; shadow.camera.right = seen.max.x; shadow.camera.bottom = seen.min.y; shadow.camera.top = seen.max.y;
    shadow.camera.near = -seen.max.z; shadow.camera.far = -seen.min.z;
    shadow.camera.updateProjectionMatrix();
    // The bias is a share of the depth range: hold it at 0.1ft whatever the building's size.
    shadow.bias = -0.1 / (shadow.camera.far - shadow.camera.near);
  }

  /** What is under the pointer, mapped back to the plan. A wall resolves to the room on the side it was clicked from. */
  private rayAt(clientX: number, clientY: number): THREE.Raycaster {
    const box = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((clientX - box.left) / box.width * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1), this.camera);
    return ray;
  }

  /** The selected wall under the pointer, with a see-through copy that follows the drag. */
  private grabWall(clientX: number, clientY: number): PlanScene['wallDrag'] {
    const target = this.draggableWall, pick = target ? this.pickAt(clientX, clientY) : null;
    if (!target || pick?.kind !== 'wall' || pick.floorIndex !== target.floorIndex || pick.line !== target.line || pick.side !== target.side) return null;
    const layout = this.compiled?.floors[target.floorIndex], placed = layout?.spaces.find(each => each.space.line === target.line);
    const hit = this.rayAt(clientX, clientY).intersectObjects(this.content.children, true).find(each => each.object instanceof THREE.Mesh);
    const group = this.content.children.find(child => (child.userData['wallTag'] as WallTag | undefined)?.floorIndex === target.floorIndex);
    if (!layout || !placed || !hit || !group) return null;
    const horizontal = target.side === 'n' || target.side === 's';
    const line = target.side === 'n' ? placed.y : target.side === 's' ? placed.y + placed.height : target.side === 'w' ? placed.x : placed.x + placed.width;
    const ghost = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? placed.width : 0.4, 4, horizontal ? 0.4 : placed.height), new THREE.MeshStandardMaterial({ color: 0x2f6fde, transparent: true, opacity: 0.45 }));
    ghost.position.set(group.position.x + (horizontal ? placed.x + placed.width / 2 : line), group.position.y + 2, group.position.z + (horizontal ? line : placed.y + placed.height / 2));
    ghost.userData['home'] = horizontal ? ghost.position.z : ghost.position.x;
    ghost.visible = false;
    this.highlights.add(ghost);
    return { ...target, plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -hit.point.y), from: hit.point.clone(), ghost, delta: 0, x: clientX, y: clientY };
  }

  /** The furniture under the pointer, ready to be dragged on its floor. */
  private grabItem(clientX: number, clientY: number, constrain: boolean): PlanScene['itemDrag'] {
    const hit = this.rayAt(clientX, clientY).intersectObjects(this.content.children, true).find(each => each.object instanceof THREE.Mesh);
    const pick = hit ? pickOf(hit) : undefined;
    if (!hit || (pick?.kind !== 'item' && pick?.kind !== 'car') || (!constrain && !this.selectedLines.has(pick.line))) return null;
    let object: THREE.Object3D = hit.object;
    if (hit.object instanceof BatchMesh && hit.object.parent) {
      // A batched item comes out of its floor's batches for the drag.
      this.lifted = liftOut(hit.object.parent, pick);
      if (!this.lifted) return null;
      object = this.lifted.pivot;
    } else while (object.parent && object.parent.userData['pick'] === pick) object = object.parent;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -hit.point.y);
    return { object, floorIndex: pick.kind === 'car' ? -1 : pick.floorIndex, line: pick.line, plane, from: hit.point.clone(), start: object.position.clone(), x: clientX, y: clientY, constrain, turned: object.rotation.y, delta: { dx: 0, dz: 0 } };
  }

  private pickAt(clientX: number, clientY: number): Pick | null {
    const ray = this.rayAt(clientX, clientY);
    for (const hit of ray.intersectObjects(this.content.children, true)) {
      if (!(hit.object instanceof THREE.Mesh)) continue;
      const pick = pickOf(hit);
      if (pick) return pick;
      // An untagged wall: step from the hit point a little way out of the wall, into the room in front of it.
      let group: THREE.Object3D | null = hit.object;
      while (group && !group.userData['wallTag']) group = group.parent;
      const wallTag = group?.userData['wallTag'] as WallTag | undefined;
      const layout = wallTag ? this.compiled?.floors[wallTag.floorIndex] : undefined;
      if (!group || !wallTag || !layout || !hit.face) return null;
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const local = group.worldToLocal(hit.point.clone().add(normal.clone().multiplyScalar(0.6)));
      const room = layout.spaces.findLast(placed => local.x >= placed.clear.x && local.x <= placed.clear.x + placed.clear.width && local.z >= placed.clear.y && local.z <= placed.clear.y + placed.clear.height);
      if (!room) return null;
      const side: Side = Math.abs(normal.x) > Math.abs(normal.z) ? (normal.x > 0 ? 'w' : 'e') : (normal.z > 0 ? 'n' : 's');
      return { kind: 'wall', floorIndex: wallTag.floorIndex, line: room.space.line, side };
    }
    return null;
  }

  private clearHighlights(): void {
    for (const child of [...this.highlights.children]) { this.highlights.remove(child); if (child instanceof THREE.LineSegments) child.geometry.dispose(); }
  }

  /** Outlines everything drawn from these source lines. */
  highlight(lines: readonly number[]): void {
    this.selectedLines = new Set(lines);
    this.clearHighlights();
    if (lines.length) {
      const wanted = new Set(lines), outline = new THREE.LineBasicMaterial({ color: 0x2f6fde, depthTest: false, transparent: true, opacity: 0.9 });
      this.content.updateMatrixWorld(true);
      const outlineOf = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): void => {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), outline);
        edges.applyMatrix4(matrix);
        edges.renderOrder = 10;
        this.highlights.add(edges);
      };
      this.content.traverse(node => {
        if (node instanceof BatchMesh) {
          for (const piece of node.pieces) if (piece.pick && wanted.has(piece.pick.line)) outlineOf(pieceGeometry(node, piece), node.matrixWorld);
          return;
        }
        const pick = node.userData['pick'] as Pick | undefined;
        if (node instanceof THREE.Mesh && pick && wanted.has(pick.line)) outlineOf(node.geometry, node.matrixWorld);
      });
    }
    this.render();
  }

  /** An arrow on screen as a direction on the plan (x east, y south): the axis closest to where it points. */
  planDirection(across: number, down: number): [number, number] {
    const forward = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const way = right.multiplyScalar(across).add(forward.multiplyScalar(-down));
    return Math.abs(way.x) >= Math.abs(way.z) ? [Math.sign(way.x), 0] : [0, Math.sign(way.z)];
  }

  /** Slides the view over the ground: left, right, nearer, further. */
  pan(across: number, down: number, far: boolean): void {
    const forward = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const step = this.camera.position.distanceTo(this.controls.target) * (far ? 0.2 : 0.06);
    const move = right.multiplyScalar(across * step).add(forward.multiplyScalar(-down * step));
    this.camera.position.add(move);
    this.controls.target.add(move);
    this.controls.update();
    this.render();
  }

  /** Looks down at the plan from the south, slightly tilted, like a cut-away rendering; the whole model fits. */
  frame(): void {
    const bounds = new THREE.Box3().setFromObject(this.content);
    const target = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const needed = Math.max(size.z, size.x / Math.max(this.camera.aspect, 0.2), 20);
    const distance = needed / (2 * Math.tan(halfFov)) * 1.2 + size.y;
    const tilt = 0.5;
    this.camera.position.set(target.x, target.y + distance * Math.cos(tilt), target.z + distance * Math.sin(tilt));
    this.controls.target.copy(target);
    this.controls.update();
    this.render();
  }

  resize(): void {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.walking) { this.camera.fov = walkFov(this.camera.aspect); this.camera.updateProjectionMatrix(); }
    this.render();
  }

  render(): void {
    this.fitDepthRange();
    this.composer.render();
    const facing = this.camera.getWorldDirection(new THREE.Vector3());
    this.onHeading(Math.atan2(facing.x, -facing.z));
  }

  /**
   * The orbit camera's near plane grows with its distance: at a fixed 0.5ft the depth buffer cannot part a floor
   * finish from the slab 0.03ft under it a few hundred feet away, and they z-fight in wedges.
   */
  private fitDepthRange(): void {
    if (this.walking) return;
    const distance = this.camera.position.distanceTo(this.controls.target);
    const near = THREE.MathUtils.clamp(distance / 100, 0.5, 20), far = Math.max(2000, distance * 4);
    if (near === this.camera.near && far === this.camera.far) return;
    this.camera.near = near;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
  }

  private pickCentre(): Pick | null {
    const box = this.renderer.domElement.getBoundingClientRect();
    return this.pickAt(box.left + box.width / 2, box.top + box.height / 2);
  }

  /** Game style: the mouse turns your head and the centre dot points; or it is free for the page. */
  look(looking: boolean): void {
    if (!this.walking || !this.walker) return;
    if (looking) this.walker.lock(); else this.walker.unlock();
  }

  get isLooking(): boolean { return this.walking && !!this.walker?.isLocked; }

  /** Selects what the centre dot is on, if anything. */
  selectAimed(): void {
    const pick = this.pickCentre();
    if (pick) this.onPick(pick);
  }

  /** First person on a floor: eye height above it, starting in its largest room. */
  walk(compiled: Compiled, floorIndex: number): void {
    const layout = compiled.floors[floorIndex];
    if (!layout) throw new Error(`No floor ${floorIndex} to walk.`);
    const elevation = levelElevations(compiled)[floorIndex] ?? 0;
    // Start just inside the entrance, facing in; else at one end of the largest room, looking down its length.
    const entrance = layout.openings.find(placed => placed.opening.entrance);
    const room = [...layout.spaces].filter(p => p.space.kind === 'room' && !p.space.outside).sort((a, b) => b.clear.width * b.clear.height - a.clear.width * a.clear.height)[0];
    let startX: number, startZ: number, lookX: number, lookZ: number;
    if (entrance) {
      const middle = (entrance.start + entrance.end) / 2, inward = entrance.band.inward, line = entrance.band.innerFace + inward * 2.5;
      [startX, startZ] = entrance.band.horizontal ? [middle, line] : [line, middle];
      [lookX, lookZ] = entrance.band.horizontal ? [0, inward] : [inward, 0];
    } else if (room) {
      const alongX = room.clear.width >= room.clear.height;
      startX = alongX ? room.clear.x + 1.5 : room.clear.x + room.clear.width / 2;
      startZ = alongX ? room.clear.y + room.clear.height / 2 : room.clear.y + 1.5;
      [lookX, lookZ] = alongX ? [1, 0] : [0, 1];
    } else { startX = layout.floor.width / 2; startZ = layout.floor.depth / 2; lookX = 1; lookZ = 0; }
    startX += layout.floor.at.x; startZ += layout.floor.at.y;
    this.controls.enabled = false;
    this.camera.fov = walkFov(this.camera.aspect);
    this.camera.near = 0.1;
    this.camera.updateProjectionMatrix();
    this.standOn(compiled, floorIndex);
    const eye = elevation + EYE + this.stepAt(startX, startZ);
    this.camera.position.set(startX, eye, startZ);
    // Look level, as a person standing there would.
    this.camera.lookAt(startX + lookX * 10, eye, startZ + lookZ * 10);
    if (!this.walker) {
      this.walker = new PointerLockControls(this.camera, this.renderer.domElement);
      this.walker.pointerSpeed = this.lookSpeed;
      this.walker.addEventListener('change', () => this.render());
      this.walker.addEventListener('lock', () => this.onLookChange(true));
      // Esc (or E) only frees the mouse; the walk goes on until it is stopped.
      this.walker.addEventListener('unlock', () => { this.aimed = ''; this.onAim(null); this.onLookChange(false); });
    }
    this.walking = true;
    this.lastFrame = performance.now();
    this.render();
    requestAnimationFrame(now => this.step(now));
  }

  stopWalk(): void {
    if (!this.walking) return;
    this.walking = false;
    this.keys.clear();
    if (this.walker?.isLocked) this.walker.unlock();
    this.camera.fov = ORBIT_FOV;
    this.camera.near = 0.5;
    this.camera.updateProjectionMatrix();
    this.controls.enabled = true;
    this.frame();
    this.onWalkEnd();
  }

  get isWalking(): boolean { return this.walking; }

  setLookSpeed(speed: number): void {
    this.lookSpeed = speed;
    if (this.walker) this.walker.pointerSpeed = speed;
  }

  /** Stands somewhere else (a floor taken by its stair), facing a direction. */
  walkTo(compiled: Compiled, floorIndex: number, x: number, z: number, lookX: number, lookZ: number): void {
    this.standOn(compiled, floorIndex);
    const height = (levelElevations(compiled)[floorIndex] ?? 0) + EYE + this.stepAt(x, z);
    this.camera.position.set(x, height, z);
    this.camera.lookAt(x + lookX * 10, height, z + lookZ * 10);
    this.render();
  }

  /** The walked floor's height and its stepped rooms, in world coordinates. */
  private walkBase = 0;
  private steps: { x0: number; z0: number; x1: number; z1: number; level: number }[] = [];
  private standOn(compiled: Compiled, floorIndex: number): void {
    this.walkBase = levelElevations(compiled)[floorIndex] ?? 0;
    const layout = compiled.floors[floorIndex];
    this.steps = (layout?.spaces ?? []).filter(placed => placed.space.floorLevel).map(placed => {
      const x = (layout?.floor.at.x ?? 0) + placed.x, z = (layout?.floor.at.y ?? 0) + placed.y;
      return { x0: x, z0: z, x1: x + placed.width, z1: z + placed.height, level: placed.space.floorLevel };
    });
  }
  private stepAt(x: number, z: number): number {
    return this.steps.find(area => x >= area.x0 && x < area.x1 && z >= area.z0 && z < area.z1)?.level ?? 0;
  }

  private step(now: number): void {
    if (!this.walking) return;
    const seconds = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 2 : 1) * WALK_SPEED * seconds;
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const sideways = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    if (forward || sideways) {
      const facing = new THREE.Vector3();
      this.camera.getWorldDirection(facing);
      facing.y = 0;
      facing.normalize();
      const right = new THREE.Vector3(-facing.z, 0, facing.x);
      const move = facing.multiplyScalar(forward * speed).add(right.multiplyScalar(sideways * speed));
      const blocked = (x: number, z: number): boolean => this.colliders.some(c => x > c.x0 - BODY && x < c.x1 + BODY && z > c.z0 - BODY && z < c.z1 + BODY);
      const position = this.camera.position;
      // Slide along walls: try each axis on its own.
      if (!blocked(position.x + move.x, position.z)) position.x += move.x;
      if (!blocked(position.x, position.z + move.z)) position.z += move.z;
      position.y = this.walkBase + EYE + this.stepAt(position.x, position.z);
      this.render();
    }
    // A few times a second is enough to name what the dot is on, and spares the ray casts.
    if (this.walker?.isLocked && now - this.aimedAt > 150) {
      this.aimedAt = now;
      const pick = this.pickCentre(), key = pick ? `${pick.kind}:${pick.line}` : '';
      if (key !== this.aimed) { this.aimed = key; this.onAim(pick); }
    }
    const heading = this.camera.getWorldDirection(new THREE.Vector3());
    this.onWalkMove(this.camera.position.x, this.camera.position.z, heading.x, heading.z);
    requestAnimationFrame(next => this.step(next));
  }

  private focusFlight = 0;
  /** Flies to one space and looks straight down on it, north up, the room filling the view. */
  focusSpace(floorIndex: number, line: number): void {
    const compiled = this.compiled;
    const layout = compiled?.floors[floorIndex];
    const placed = layout?.spaces.find(each => each.space.line === line);
    if (!compiled || !layout || !placed) throw new Error(`No space on line ${line + 1} of floor ${floorIndex} in the 3D view.`);
    const { clear } = placed;
    const floorY = levelElevations(compiled)[floorIndex] ?? 0;
    const target = new THREE.Vector3(layout.floor.at.x + clear.x + clear.width / 2, floorY, layout.floor.at.y + clear.y + clear.height / 2);
    const needed = Math.max(clear.height, clear.width / Math.max(this.camera.aspect, 0.2), 8) * 1.3;
    const height = needed / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    // A hair south of straight down: OrbitControls has no heading at the pole.
    const position = new THREE.Vector3(target.x, floorY + height, target.z + height * 0.01);
    const fromPosition = this.camera.position.clone(), fromTarget = this.controls.target.clone();
    const flight = ++this.focusFlight, started = performance.now();
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700;
    const step = (now: number): void => {
      if (flight !== this.focusFlight) return;
      const t = duration ? Math.min(1, (now - started) / duration) : 1, eased = t * t * (3 - 2 * t);
      this.camera.position.lerpVectors(fromPosition, position, eased);
      this.controls.target.lerpVectors(fromTarget, target, eased);
      this.controls.update();
      this.render();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  async exportGlb(): Promise<Blob> {
    const exporter = new GLTFExporter();
    const result = await exporter.parseAsync(this.content, { binary: true });
    if (!(result instanceof ArrayBuffer)) throw new Error('GLB export returned JSON instead of binary.');
    return new Blob([result], { type: 'model/gltf-binary' });
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
