/**
 * Static geometry, batched: every plain mesh under a root (a floor, the site, the roofs) is baked into one mesh per
 * material and shadow setting, so a floor costs a draw call per material instead of one per wall piece, bar or chair
 * leg. Each batch keeps its source meshes as pieces (an index range, a box and the Pick they were tagged with): a ray
 * tests the boxes before the triangles, a hit's faceIndex names what was clicked, outlines are drawn per piece, and a
 * dragged item is lifted out of its batches into a group of its own (`liftOut`), then put back (`putBack`).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { unitMaterial } from './textures.ts';
import type { Pick } from './scene.ts';

/** One source mesh (or one material of it) inside a batch: index entries start..start+count. */
export interface Piece {
  readonly start: number;
  readonly count: number;
  readonly pick: Pick | undefined;
  /** Where the thing it belongs to stands (an item's centre), in the root's frame: the pivot a drag turns it about. */
  readonly origin: THREE.Vector3 | null;
}

const ATTRIBUTES = ['position', 'normal', 'uv'] as const;
const localRay = new THREE.Ray(), inverse = new THREE.Matrix4(), pieceBox = new THREE.Box3(), sphere = new THREE.Sphere();

/** The meshes a root's static geometry is merged into. */
export class BatchMesh extends THREE.Mesh {
  /** Sorted by start. */
  readonly pieces: readonly Piece[];
  /** Each piece's box in the mesh's frame: min x, y, z, max x, y, z. */
  private readonly boxes: Float32Array;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, pieces: readonly Piece[]) {
    super(geometry, material);
    this.pieces = pieces;
    this.boxes = new Float32Array(pieces.length * 6);
    const position = geometry.getAttribute('position'), index = geometry.index;
    if (!index) throw new Error('A batched mesh is always indexed.');
    pieces.forEach((piece, n) => {
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = piece.start; i < piece.start + piece.count; i++) {
        const vertex = index.getX(i);
        for (let k = 0; k < 3; k++) {
          const value = position.getComponent(vertex, k);
          box[k] = Math.min(box[k] ?? Infinity, value);
          box[k + 3] = Math.max(box[k + 3] ?? -Infinity, value);
        }
      }
      this.boxes.set(box, n * 6);
    });
  }

  /** Only the triangles of pieces whose box the ray crosses are tested; faceIndex stays the batch's own. */
  override raycast(raycaster: THREE.Raycaster, intersects: THREE.Intersection[]): void {
    const geometry = this.geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (!geometry.boundingSphere || !raycaster.ray.intersectsSphere(sphere.copy(geometry.boundingSphere).applyMatrix4(this.matrixWorld))) return;
    localRay.copy(raycaster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert());
    const range = geometry.drawRange, saved = { start: range.start, count: range.count };
    try {
      this.pieces.forEach((piece, n) => {
        const b = this.boxes;
        pieceBox.min.set(b[n * 6] ?? 0, b[n * 6 + 1] ?? 0, b[n * 6 + 2] ?? 0);
        pieceBox.max.set(b[n * 6 + 3] ?? 0, b[n * 6 + 4] ?? 0, b[n * 6 + 5] ?? 0);
        // Thin parts (a glass pane, a finish skin) get a little thickness, so a grazing ray still meets the box.
        pieceBox.expandByScalar(1e-3);
        if (!localRay.intersectsBox(pieceBox)) return;
        geometry.setDrawRange(piece.start, piece.count);
        super.raycast(raycaster, intersects);
      });
    } finally {
      geometry.setDrawRange(saved.start, saved.count);
    }
  }
}

/** What a ray hit stands for: the mesh's own tag, or the tag of the batched piece the hit triangle belongs to. */
export function pickOf(hit: THREE.Intersection): Pick | undefined {
  const own = hit.object.userData['pick'] as Pick | undefined;
  if (own) return own;
  if (!(hit.object instanceof BatchMesh) || hit.faceIndex === undefined || hit.faceIndex === null) return undefined;
  return pieceAt(hit.object.pieces, hit.faceIndex * 3)?.pick;
}

function pieceAt(pieces: readonly Piece[], index: number): Piece | undefined {
  let low = 0, high = pieces.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1, piece = pieces[middle];
    if (!piece) return undefined;
    if (index < piece.start) high = middle - 1;
    else if (index >= piece.start + piece.count) low = middle + 1;
    else return piece;
  }
  return undefined;
}

/** A view of one piece's triangles, sharing the batch's vertex data (for outlines). */
export function pieceGeometry(mesh: BatchMesh, piece: Piece): THREE.BufferGeometry {
  const index = mesh.geometry.index;
  if (!index) throw new Error('A batched mesh is always indexed.');
  const view = new THREE.BufferGeometry();
  view.setAttribute('position', mesh.geometry.getAttribute('position'));
  view.setIndex(new THREE.BufferAttribute(index.array.slice(piece.start, piece.start + piece.count), 1));
  return view;
}

/** Copies index entries start..start+count of a geometry, baked into another frame, indexed, texture repeat in its UVs. */
function baked(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, repeat: readonly [number, number], start: number, count: number): THREE.BufferGeometry {
  const index = geometry.index, position = geometry.getAttribute('position');
  const whole = index ? index.count : position.count, from = Math.max(0, start), to = Math.min(whole, start + count);
  const result = new THREE.BufferGeometry();
  let indices: number[];
  if (from === 0 && to === whole) {
    // The whole geometry: keep its vertices as they are.
    indices = index ? Array.from(index.array) : Array.from({ length: whole }, (_, i) => i);
    for (const name of ATTRIBUTES) {
      const source = geometry.getAttribute(name), size = name === 'uv' ? 2 : 3;
      const plain = source instanceof THREE.BufferAttribute && source.array instanceof Float32Array && source.itemSize === size && !source.normalized;
      const values = plain ? source.array.slice(0, position.count * size)
        : source ? Float32Array.from({ length: position.count * size }, (_, i) => source.getComponent(Math.floor(i / size), i % size)) : new Float32Array(position.count * size);
      if (name === 'uv' && (repeat[0] !== 1 || repeat[1] !== 1)) for (let i = 0; i < values.length; i++) values[i] = (values[i] ?? 0) * (repeat[i % 2] ?? 1);
      result.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
  } else {
    // Part of it (one material of a box): only the vertices those triangles use, numbered afresh.
    const renumber = new Map<number, number>();
    indices = [];
    for (let i = from; i < to; i++) {
      const vertex = index ? index.getX(i) : i;
      let n = renumber.get(vertex);
      if (n === undefined) { n = renumber.size; renumber.set(vertex, n); }
      indices.push(n);
    }
    for (const name of ATTRIBUTES) {
      const size = name === 'uv' ? 2 : 3, source = geometry.getAttribute(name), values = new Float32Array(renumber.size * size);
      if (source) for (const [vertex, n] of renumber) for (let k = 0; k < size; k++) values[n * size + k] = source.getComponent(vertex, k) * (name === 'uv' ? repeat[k] ?? 1 : 1);
      result.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
  }
  // A mirrored transform turns faces inside out: flip their winding back.
  if (matrix.determinant() < 0) for (let i = 0; i + 2 < indices.length; i += 3) { const b = indices[i + 1] ?? 0; indices[i + 1] = indices[i + 2] ?? 0; indices[i + 2] = b; }
  result.setIndex(indices);
  if (!geometry.getAttribute('normal')) result.computeVertexNormals();
  result.applyMatrix4(matrix);
  return result;
}

interface Bucket { readonly material: THREE.Material; readonly castShadow: boolean; readonly receiveShadow: boolean; readonly parts: { geometry: THREE.BufferGeometry; pick: Pick | undefined; origin: THREE.Vector3 | null }[] }

/** A plain, visible mesh: not instanced, not already a batch. */
function batchable(node: THREE.Object3D): node is THREE.Mesh {
  return node instanceof THREE.Mesh && Object.getPrototypeOf(node) === THREE.Mesh.prototype && node.visible;
}

/** The outermost object carrying the same tag: the item holder a drag moves. */
function holderOf(node: THREE.Object3D, root: THREE.Object3D, pick: Pick): THREE.Object3D {
  let holder = node;
  while (holder.parent && holder.parent !== root && holder.parent.userData['pick'] === pick) holder = holder.parent;
  return holder;
}

/** Replaces every batchable mesh under root by one BatchMesh per material and shadow setting. */
export function batch(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const buckets = new Map<string, Bucket>(), origins = new Map<THREE.Object3D, THREE.Vector3>(), done: THREE.Mesh[] = [];
  root.traverse(node => {
    if (!batchable(node)) return;
    const matrix = toRoot.clone().multiply(node.matrixWorld), pick = node.userData['pick'] as Pick | undefined;
    let origin: THREE.Vector3 | null = null;
    if (pick && (pick.kind === 'item' || pick.kind === 'car')) {
      const holder = holderOf(node, root, pick);
      origin = origins.get(holder) ?? null;
      if (!origin) { origin = new THREE.Vector3().setFromMatrixPosition(toRoot.clone().multiply(holder.matrixWorld)); origins.set(holder, origin); }
    }
    const geometry = node.geometry, whole = geometry.index ? geometry.index.count : geometry.getAttribute('position').count;
    const groups = Array.isArray(node.material)
      ? geometry.groups.map(group => ({ material: (node.material as THREE.Material[])[group.materialIndex ?? 0], start: group.start, count: group.count }))
      : [{ material: node.material, start: 0, count: whole }];
    for (const { material, start, count } of groups) {
      if (!material || count <= 0) continue;
      const unit = unitMaterial(material), key = `${unit.material.uuid}|${node.castShadow}|${node.receiveShadow}`;
      let bucket = buckets.get(key);
      if (!bucket) { bucket = { material: unit.material, castShadow: node.castShadow, receiveShadow: node.receiveShadow, parts: [] }; buckets.set(key, bucket); }
      bucket.parts.push({ geometry: baked(geometry, matrix, unit.repeat, start, count), pick, origin });
    }
    done.push(node);
  });
  for (const mesh of done) { mesh.removeFromParent(); mesh.geometry.dispose(); }
  for (const bucket of buckets.values()) {
    const pieces: Piece[] = [];
    let start = 0;
    for (const part of bucket.parts) {
      const count = part.geometry.index?.count ?? 0;
      pieces.push({ start, count, pick: part.pick, origin: part.origin });
      start += count;
    }
    const merged = mergeGeometries(bucket.parts.map(part => part.geometry));
    if (!merged) throw new Error('Could not merge the meshes of a batch: their attributes differ.');
    for (const part of bucket.parts) part.geometry.dispose();
    const mesh = new BatchMesh(merged, bucket.material, pieces);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    root.add(mesh);
  }
  // Groups left empty (item holders) would only cost a matrix update each frame.
  const empty: THREE.Object3D[] = [];
  root.traverse(node => { if (node !== root && node.type === 'Group' && !node.children.length) empty.push(node); });
  for (const node of empty) node.removeFromParent();
}

/** A thing lifted out of its batches for a drag; `putBack` undoes it. */
export interface Lifted { readonly pivot: THREE.Group; readonly hidden: readonly { readonly mesh: BatchMesh; readonly piece: Piece; readonly indices: ArrayLike<number> }[] }

/**
 * Takes every piece tagged `pick` out of the batches under root into a group standing at the thing's origin, so it
 * can be moved and turned about its centre. The pieces left in the batches collapse to nothing until put back.
 */
export function liftOut(root: THREE.Object3D, pick: Pick): Lifted | null {
  const pivot = new THREE.Group(), hidden: Lifted['hidden'][number][] = [], meshes: BatchMesh[] = [];
  let origin: THREE.Vector3 | null = null;
  root.traverse(node => { if (node instanceof BatchMesh) meshes.push(node); });
  for (const mesh of meshes) {
    const index = mesh.geometry.index;
    if (!index) continue;
    for (const piece of mesh.pieces) {
      if (piece.pick !== pick) continue;
      origin ??= piece.origin ?? new THREE.Vector3();
      const part = new THREE.Mesh(baked(mesh.geometry, new THREE.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z), [1, 1], piece.start, piece.count), mesh.material);
      part.castShadow = mesh.castShadow;
      part.receiveShadow = mesh.receiveShadow;
      part.userData['pick'] = pick;
      pivot.add(part);
      const indices = index.array.slice(piece.start, piece.start + piece.count), first = index.getX(piece.start);
      for (let i = piece.start; i < piece.start + piece.count; i++) index.setX(i, first);
      index.needsUpdate = true;
      hidden.push({ mesh, piece, indices });
    }
  }
  if (!origin) return null;
  pivot.position.copy(origin);
  pivot.userData['pick'] = pick;
  root.add(pivot);
  return { pivot, hidden };
}

/** Puts a lifted thing back into its batches. */
export function putBack(lifted: Lifted): void {
  for (const { mesh, piece, indices } of lifted.hidden) {
    const index = mesh.geometry.index;
    if (!index) continue;
    for (let i = 0; i < piece.count; i++) index.setX(piece.start + i, indices[i] ?? 0);
    index.needsUpdate = true;
  }
  lifted.pivot.removeFromParent();
  lifted.pivot.traverse(node => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
}
