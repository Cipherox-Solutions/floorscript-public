import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { batch, BatchMesh, liftOut, pickOf, putBack } from './batch.ts';
import type { Pick } from './scene.ts';

const paint = new THREE.MeshStandardMaterial({ color: 0xffffff }), brick = new THREE.MeshStandardMaterial({ color: 0xaa5533 }), wood = new THREE.MeshStandardMaterial({ color: 0xb58a5c });

/** A floor: a wall clad outside (two materials), a slab, and a chair turned 90° made of a seat and a back. */
function floor(chair: Pick, slab: Pick): THREE.Group {
  const root = new THREE.Group();
  root.position.set(100, 10, 50);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 0.5), [paint, paint, paint, paint, brick, paint]);
  wall.position.set(5, 4, 0);
  const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 10), paint);
  floorSlab.position.set(5, -0.25, 5);
  floorSlab.userData['pick'] = slab;
  const holder = new THREE.Group(), seat = new THREE.Mesh(new THREE.BoxGeometry(2, 0.3, 2), wood), back = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.2), wood);
  holder.position.set(5, 0, 5);
  holder.rotation.y = Math.PI / 2;
  seat.position.set(0, 1.5, 0);
  back.position.set(0, 2.5, -0.9);
  for (const node of [holder, seat, back]) node.userData['pick'] = chair;
  holder.add(seat, back);
  root.add(wall, floorSlab, holder);
  return root;
}

const hitAt = (root: THREE.Object3D, x: number, z: number): THREE.Intersection | undefined => {
  root.updateMatrixWorld(true);
  return new THREE.Raycaster(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0)).intersectObject(root, true)[0];
};

describe('batch', () => {
  it('draws one mesh per material and still names what a ray hits', () => {
    const chair: Pick = { kind: 'item', floorIndex: 0, line: 7 }, slab: Pick = { kind: 'space', floorIndex: 0, line: 3 };
    const root = floor(chair, slab);
    const before = hitAt(root, 105, 55), slabBefore = hitAt(root, 108, 58);
    batch(root);
    const meshes = root.children.filter(child => child instanceof BatchMesh);
    expect(meshes).toHaveLength(3);
    expect(root.children.every(child => child instanceof BatchMesh)).toBe(true);
    const after = hitAt(root, 105, 55), slabAfter = hitAt(root, 108, 58);
    expect(after && pickOf(after)).toBe(chair);
    expect(slabAfter && pickOf(slabAfter)).toBe(slab);
    expect(after?.point.y).toBeCloseTo(before?.point.y ?? NaN, 5);
    expect(slabAfter?.point.y).toBeCloseTo(slabBefore?.point.y ?? NaN, 5);
  });

  it('lifts a chair out about its centre and puts it back', () => {
    const chair: Pick = { kind: 'item', floorIndex: 0, line: 7 }, slab: Pick = { kind: 'space', floorIndex: 0, line: 3 };
    const root = floor(chair, slab);
    batch(root);
    const lifted = liftOut(root, chair);
    expect(lifted).not.toBeNull();
    if (!lifted) return;
    expect(lifted.pivot.position.toArray()).toEqual([5, 0, 5]);
    // The batch no longer shows it: the ray goes through to the slab; the lifted copy is hit instead.
    const batchedOnly = root.children.filter(child => child instanceof BatchMesh);
    root.updateMatrixWorld(true);
    const down = new THREE.Raycaster(new THREE.Vector3(105, 100, 55), new THREE.Vector3(0, -1, 0));
    expect(pickOf(down.intersectObjects(batchedOnly, true)[0] as THREE.Intersection)).toBe(slab);
    expect(pickOf(hitAt(root, 105, 55) as THREE.Intersection)).toBe(chair);
    // Moved 3ft: the copy follows.
    lifted.pivot.position.x += 3;
    expect(pickOf(hitAt(root, 108, 55) as THREE.Intersection)).toBe(chair);
    putBack(lifted);
    expect(root.children.includes(lifted.pivot)).toBe(false);
    expect(pickOf(hitAt(root, 105, 55) as THREE.Intersection)).toBe(chair);
    expect(pickOf(hitAt(root, 108, 55) as THREE.Intersection)).toBe(slab);
  });
});
