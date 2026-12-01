import * as THREE from 'three';
import { MATERIAL_BY_KEYWORD, type Material } from '../engine/catalog.ts';

/** Each canvas covers TILE feet square; textures repeat it over a surface's real size. */
const TILE = 4, PIXELS = 256;
const canvases = new Map<string, HTMLCanvasElement>();

function shade(hex: string, amount: number): string {
  const color = new THREE.Color(hex);
  color.offsetHSL(0, 0, amount);
  return `#${color.getHexString()}`;
}

/** Deterministic noise so the same material looks the same on every render. */
function random(seed: number): () => number {
  let state = seed;
  return () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
}

function draw(material: Material): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PIXELS;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('No 2D canvas context for material textures.');
  const next = random(material.keyword.length * 9973);
  const px = PIXELS / TILE;
  g.fillStyle = material.color;
  g.fillRect(0, 0, PIXELS, PIXELS);
  switch (material.pattern) {
    case 'planks': {
      const plank = px * 0.5;
      for (let row = 0; row * plank < PIXELS; row++) {
        let x = -next() * px * 3;
        while (x < PIXELS) {
          const length = px * (2.5 + next() * 2.5);
          g.fillStyle = shade(material.color, (next() - 0.5) * 0.08);
          g.fillRect(x, row * plank, length, plank);
          g.strokeStyle = shade(material.color, -0.12);
          g.lineWidth = 1;
          g.strokeRect(x + 0.5, row * plank + 0.5, length, plank);
          for (let grain = 0; grain < 3; grain++) {
            g.strokeStyle = shade(material.color, -0.05);
            g.beginPath();
            const y = row * plank + plank * (0.2 + next() * 0.6);
            g.moveTo(x, y); g.bezierCurveTo(x + length / 3, y + 2, x + 2 * length / 3, y - 2, x + length, y);
            g.stroke();
          }
          x += length;
        }
      }
      break;
    }
    case 'tiles': case 'large-tiles': {
      const size = px * (material.pattern === 'tiles' ? 1 : 2);
      for (let x = 0; x < PIXELS; x += size) for (let y = 0; y < PIXELS; y += size) {
        g.fillStyle = shade(material.color, (next() - 0.5) * 0.05);
        g.fillRect(x + 1, y + 1, size - 2, size - 2);
      }
      g.strokeStyle = shade(material.color, -0.15);
      for (let v = 0; v <= PIXELS; v += size) { g.beginPath(); g.moveTo(v, 0); g.lineTo(v, PIXELS); g.moveTo(0, v); g.lineTo(PIXELS, v); g.stroke(); }
      break;
    }
    case 'speckle': {
      for (let i = 0; i < 900; i++) {
        g.fillStyle = shade(material.color, (next() - 0.6) * 0.3);
        g.fillRect(next() * PIXELS, next() * PIXELS, 1 + next() * 2, 1 + next() * 2);
      }
      g.strokeStyle = shade(material.color, -0.18);
      for (let vein = 0; vein < 4; vein++) {
        g.beginPath();
        let x = next() * PIXELS, y = 0;
        g.moveTo(x, y);
        while (y < PIXELS) { x += (next() - 0.5) * 40; y += 20 + next() * 20; g.lineTo(x, y); }
        g.stroke();
      }
      break;
    }
    case 'bricks': {
      const w = px * 0.75, h = px * 0.25;
      g.strokeStyle = shade(material.color, 0.2);
      for (let row = 0; row * h < PIXELS; row++) for (let x = row % 2 ? -w / 2 : 0; x < PIXELS; x += w) {
        g.fillStyle = shade(material.color, (next() - 0.5) * 0.1);
        g.fillRect(x, row * h, w, h);
        g.strokeRect(x, row * h, w, h);
      }
      break;
    }
    case 'plain':
      for (let i = 0; i < 400; i++) { g.fillStyle = shade(material.color, (next() - 0.5) * 0.04); g.fillRect(next() * PIXELS, next() * PIXELS, 3, 3); }
      break;
  }
  return canvas;
}

function grass(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PIXELS;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('No 2D canvas context for the grass texture.');
  const next = random(7);
  g.fillStyle = '#7fae5f';
  g.fillRect(0, 0, PIXELS, PIXELS);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = shade('#7fae5f', (next() - 0.5) * 0.18);
    g.fillRect(next() * PIXELS, next() * PIXELS, 1.5, 3 + next() * 3);
  }
  return canvas;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();
/** A textured material's twin that repeats once per UV unit, and its own repeat: batches share the twin and carry the repeat in their UVs. */
const units = new WeakMap<THREE.Material, { readonly material: THREE.MeshStandardMaterial; readonly repeat: readonly [number, number] }>();

/** The material a batch draws this one with, and the repeat to multiply its UVs by. */
export function unitMaterial(material: THREE.Material): { readonly material: THREE.Material; readonly repeat: readonly [number, number] } {
  return units.get(material) ?? { material, repeat: [1, 1] };
}

/** A textured material for a surface of the given size in feet, the pattern at its real scale. */
export function surfaceMaterial(keyword: string, width: number, depth: number): THREE.MeshStandardMaterial {
  const repeatX = Math.max(0.25, Math.round(width / TILE * 4) / 4), repeatY = Math.max(0.25, Math.round(depth / TILE * 4) / 4);
  const key = `${keyword}|${repeatX}|${repeatY}`;
  const cached = materials.get(key);
  if (cached) return cached;
  let canvas = canvases.get(keyword);
  if (!canvas) {
    const material = MATERIAL_BY_KEYWORD.get(keyword);
    canvas = keyword === 'grass' || !material ? grass() : draw(material);
    canvases.set(keyword, canvas);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const result = new THREE.MeshStandardMaterial({ map: texture, roughness: keyword === 'marble' || keyword === 'porcelain' ? 0.35 : 0.8 });
  materials.set(key, result);
  if (repeatX !== 1 || repeatY !== 1) units.set(result, { material: surfaceMaterial(keyword, TILE, TILE), repeat: [repeatX, repeatY] });
  return result;
}

const tints = new Map<string, THREE.MeshStandardMaterial>();

/** The same textured material with a paint colour over it (multiplied into the texture); unchanged without one. */
export function tinted(base: THREE.MeshStandardMaterial, color: string | null): THREE.MeshStandardMaterial {
  if (!color) return base;
  const key = `${base.uuid}|${color}`;
  let found = tints.get(key);
  if (!found) {
    found = base.clone();
    // The texture carries the material's own colour; lift it to white-ish first so the paint reads true.
    found.color = new THREE.Color(color).multiplyScalar(1.12);
    tints.set(key, found);
    const unit = units.get(base);
    if (unit) units.set(found, { material: tinted(unit.material, color), repeat: unit.repeat });
  }
  return found;
}
