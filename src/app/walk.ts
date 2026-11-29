/**
 * The walk-through's heads-up display: a minimap of the floor being walked with where you are and which way you
 * face, and, at a stair, the floor it leads to (Enter goes up, Backspace down).
 */
import { standsAlone } from '../engine/layout.ts';
import type { Compiled } from '../engine/compile.ts';
import type { FloorLayout } from '../engine/layout.ts';
import type { Point } from '../engine/model.ts';

/** Where taking a stair puts you: plot coordinates and the way you face. */
export interface StairTarget { readonly level: number; readonly floorIndex: number; readonly label: string; readonly x: number; readonly z: number; readonly lookX: number; readonly lookZ: number }

/** How close to a stair (ft) the offer to take it appears. */
const REACH = 2.5;
/** Arrive this far back from the end of the stair, clear of the wall there. */
const STEP_IN = 1.4;
const SIZE = 180;

/** The point STEP_IN in from `end` towards `before`, facing the middle of the floor (not the wall behind the stair). */
function arrive(floor: FloorLayout['floor'], origin: { x: number; y: number }, end: Point, before: Point): { x: number; z: number; lookX: number; lookZ: number } {
  const dx = end[0] - before[0], dz = end[1] - before[1], length = Math.hypot(dx, dz) || 1;
  const x = origin.x + end[0] - dx / length * STEP_IN, z = origin.y + end[1] - dz / length * STEP_IN;
  const toX = floor.at.x + floor.width / 2 - x, toZ = floor.at.y + floor.depth / 2 - z, far = Math.hypot(toX, toZ) || 1;
  return { x, z, lookX: toX / far, lookZ: toZ / far };
}

export class WalkHud {
  private readonly map: HTMLCanvasElement;
  private readonly prompt: HTMLElement;
  up: StairTarget | null = null;
  down: StairTarget | null = null;

  constructor(map: HTMLCanvasElement, prompt: HTMLElement) {
    this.map = map;
    this.prompt = prompt;
  }

  hide(): void {
    this.up = this.down = null;
    this.map.hidden = this.prompt.hidden = true;
  }

  /** x, z: where you stand (plot feet); dirX, dirZ: the way you look. */
  update(compiled: Compiled, floorIndex: number, x: number, z: number, dirX: number, dirZ: number): void {
    const layout = compiled.floors[floorIndex];
    if (!layout) return;
    this.draw(layout, x, z, dirX, dirZ);
    this.findStairs(compiled, layout, x, z);
  }

  private findStairs(compiled: Compiled, layout: FloorLayout, x: number, z: number): void {
    const floor = layout.floor;
    const neighbour = (step: 1 | -1): number => compiled.floors.findIndex(other => other.floor.building === floor.building && other.floor.level === floor.level + step);
    /** The stair of `on` within reach of where you stand. */
    const stairAt = (on: FloorLayout) => on.stairs.find(({ spaceIndex }) => {
      const room = on.spaces[spaceIndex];
      if (!room) return false;
      const left = on.floor.at.x + room.x, top = on.floor.at.y + room.y;
      return x > left - REACH && x < left + room.width + REACH && z > top - REACH && z < top + room.height + REACH;
    });
    this.up = this.down = null;
    const above = neighbour(1), here = stairAt(layout), aboveFloor = compiled.floors[above];
    if (here && aboveFloor) {
      const path = here.plan.path, end = path[path.length - 1], before = path[path.length - 2];
      if (end && before) this.up = { level: aboveFloor.floor.level, floorIndex: above, label: aboveFloor.floor.label, ...arrive(aboveFloor.floor, floor.at, end, before) };
    }
    const below = neighbour(-1), belowLayout = compiled.floors[below], under = belowLayout ? stairAt(belowLayout) : undefined;
    if (belowLayout && under) {
      const start = under.plan.path[0], next = under.plan.path[1];
      if (start && next) this.down = { level: belowLayout.floor.level, floorIndex: below, label: belowLayout.floor.label, ...arrive(belowLayout.floor, belowLayout.floor.at, start, next) };
    }
    const offers = [this.up ? `<kbd>Enter</kbd> go up to ${this.up.label}` : '', this.down ? `<kbd>${this.up ? 'Backspace' : 'Enter'}</kbd> go down to ${this.down.label}` : ''].filter(Boolean);
    this.prompt.hidden = !offers.length;
    const html = offers.join(' · ');
    if (this.prompt.innerHTML !== html) this.prompt.innerHTML = html;
  }

  private draw(layout: FloorLayout, x: number, z: number, dirX: number, dirZ: number): void {
    const context = this.map.getContext('2d');
    if (!context) throw new Error('The minimap needs a 2D canvas.');
    this.map.hidden = false;
    const ratio = window.devicePixelRatio || 1;
    if (this.map.width !== SIZE * ratio) { this.map.width = this.map.height = SIZE * ratio; }
    const floor = layout.floor, scale = (SIZE - 16) / Math.max(floor.width, floor.depth, 1);
    const left = (SIZE - floor.width * scale) / 2, top = (SIZE - floor.depth * scale) / 2;
    const px = (feet: number): number => left + feet * scale, py = (feet: number): number => top + feet * scale;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, SIZE, SIZE);
    context.fillStyle = 'rgba(255,255,255,.92)';
    context.fillRect(0, 0, SIZE, SIZE);
    context.lineWidth = 1;
    context.font = '9px system-ui';
    context.textAlign = 'center';
    for (const placed of layout.spaces.filter(standsAlone)) {
      context.fillStyle = placed.space.kind === 'stair' ? '#d9d4ca' : placed.space.kind === 'void' ? '#e5e7ea' : '#f4efe6';
      context.fillRect(px(placed.x), py(placed.y), placed.width * scale, placed.height * scale);
      context.strokeStyle = '#4a4c52';
      context.strokeRect(px(placed.x), py(placed.y), placed.width * scale, placed.height * scale);
      if (placed.width * scale > 34 && placed.height * scale > 12) {
        context.fillStyle = '#55575e';
        context.fillText(placed.space.label.slice(0, 12), px(placed.x + placed.width / 2), py(placed.y + placed.height / 2) + 3);
      }
    }
    // You: a dot with a wedge the way you face.
    const cx = px(x - floor.at.x), cy = py(z - floor.at.y), heading = Math.atan2(dirZ, dirX);
    context.fillStyle = 'rgba(47,111,222,.28)';
    context.beginPath();
    context.moveTo(cx, cy);
    context.arc(cx, cy, 26, heading - 0.6, heading + 0.6);
    context.closePath();
    context.fill();
    context.fillStyle = '#2f6fde';
    context.beginPath();
    context.arc(cx, cy, 4.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#1c1c1f';
    context.textAlign = 'left';
    context.fillText(floor.label, 6, 12);
  }
}
