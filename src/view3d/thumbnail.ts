/**
 * A small picture of one thing (a sofa, a door, a stair, a tank), drawn by the same code as the 3D view from a
 * tiny plan that holds only it.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { compile, type Compiled } from '../engine/compile.ts';
import { LAYERS } from '../engine/sheets.ts';
import { addItem, addSiteFeature, buildFloor } from './scene.ts';

export type Shown = 'item' | 'site' | 'floor';

const WIDTH = 260, HEIGHT = 180, FIELD_OF_VIEW = 30;
const pictures = new Map<string, string>();
/** One renderer for every picture: browsers allow only a few WebGL contexts. */
let studio: { renderer: THREE.WebGLRenderer; environment: THREE.Texture } | null = null;

function openStudio(): { renderer: THREE.WebGLRenderer; environment: THREE.Texture } {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(WIDTH, HEIGHT, false);
  // Lit like the 3D view, against a backdrop white things show up on.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.setClearColor(0xd5d9de);
  return { renderer, environment: new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture };
}

function subject(compiled: Compiled, shown: Shown): THREE.Group {
  const group = new THREE.Group(), layout = compiled.floors[0];
  if (shown === 'site') {
    const placed = compiled.site[0];
    if (!placed) throw new Error('The picture plan has nothing outdoors.');
    addSiteFeature(group, placed, { kind: 'line', line: 0 });
    return group;
  }
  if (!layout) throw new Error('The picture plan has no floor.');
  if (shown === 'floor') return buildFloor(layout, 0, compiled, { layers: new Set(LAYERS.map(layer => layer.id)), topLevel: 0, cutaway: false, evening: false, ceilings: false, roof: false, frame: false }, []);
  const item = layout.items[0];
  if (!item) throw new Error('The picture plan has no item.');
  addItem(group, item, layout.floor.storeyHeight);
  return group;
}

/** The picture as a data URL. */
export function thumbnail(plan: string, shown: Shown): string {
  const key = `${shown}\n${plan}`, drawn = pictures.get(key);
  if (drawn) return drawn;
  studio ??= openStudio();
  const scene = new THREE.Scene(), group = subject(compile(plan), shown);
  scene.environment = studio.environment;
  scene.environmentIntensity = 0.35;
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(3, 6, 4);
  scene.add(group, sun, new THREE.HemisphereLight(0xffffff, 0x9a8f80, 0.45));
  const sphere = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere());
  if (!(sphere.radius > 0)) throw new Error('There is nothing to draw.');
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, WIDTH / HEIGHT, 0.1, 2000);
  const distance = sphere.radius / Math.sin(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2)) * 1.04;
  // From the south-east and above: fronts face south.
  camera.position.copy(sphere.center).add(new THREE.Vector3(0.55, 0.6, 1).normalize().multiplyScalar(distance));
  camera.lookAt(sphere.center);
  studio.renderer.render(scene, camera);
  group.traverse(node => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
  const url = studio.renderer.domElement.toDataURL();
  pictures.set(key, url);
  return url;
}
