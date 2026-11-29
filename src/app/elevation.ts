import type { Compiled } from '../engine/compile.ts';
import { renderElevations, type ElevationStyle } from '../render/elevation.ts';
import { LIGHT_PALETTE } from '../render/svg.ts';
import { clamp } from '../engine/units.ts';
import { isHandHeld } from './hand.ts';

interface View { x: number; y: number; width: number; height: number }

/** The elevations sheet: drawn from the plan, read-only; drag (or Space+drag) pans, the wheel zooms, F fits. */
export class ElevationView {
  private view: View | null = null;
  private extents: View = { x: 0, y: 0, width: 100, height: 30 };
  private drag: { x: number; y: number; view: View } | null = null;
  private readonly svg: SVGSVGElement;

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    svg.addEventListener('wheel', event => {
      event.preventDefault();
      const view = this.view ?? this.extents, box = svg.getBoundingClientRect();
      const k = Math.max(view.width / box.width, view.height / box.height);
      const cx = view.x + (event.clientX - box.left) * k, cy = view.y + (event.clientY - box.top) * k;
      const factor = Math.pow(1.0015, event.deltaY), width = clamp(view.width * factor, 10, 4000), scale = width / view.width;
      this.view = { x: cx - (cx - view.x) * scale, y: cy - (cy - view.y) * scale, width, height: view.height * scale };
      this.apply();
    }, { passive: false });
    svg.addEventListener('pointerdown', event => {
      svg.focus({ preventScroll: true });
      if (event.button !== 0 && event.button !== 1 && !isHandHeld()) return;
      this.drag = { x: event.clientX, y: event.clientY, view: { ...(this.view ?? this.extents) } };
      svg.setPointerCapture(event.pointerId);
    });
    svg.addEventListener('pointermove', event => {
      const drag = this.drag;
      if (!drag) return;
      const box = svg.getBoundingClientRect(), k = Math.max(drag.view.width / box.width, drag.view.height / box.height);
      this.view = { ...drag.view, x: drag.view.x - (event.clientX - drag.x) * k, y: drag.view.y - (event.clientY - drag.y) * k };
      this.apply();
    });
    svg.addEventListener('pointerup', () => { this.drag = null; });
    svg.addEventListener('keydown', event => {
      if (event.key.toLowerCase() === 'f') this.fit();
      else if (event.key === '+' || event.key === '=') this.zoomBy(1 / 1.25);
      else if (event.key === '-') this.zoomBy(1.25);
    });
  }

  render(compiled: Compiled, style: ElevationStyle = { render: false, evening: false }): void {
    const sheet = renderElevations(compiled, LIGHT_PALETTE, undefined, style);
    this.svg.innerHTML = sheet.svg;
    const changed = JSON.stringify(sheet.extents) !== JSON.stringify(this.extents);
    this.extents = sheet.extents;
    if (!this.view || changed) this.fit(); else this.apply();
  }

  fit(): void { this.view = { ...this.extents }; this.apply(); }
  zoomBy(factor: number): void {
    const view = this.view ?? this.extents, cx = view.x + view.width / 2, cy = view.y + view.height / 2;
    this.view = { x: cx - view.width * factor / 2, y: cy - view.height * factor / 2, width: view.width * factor, height: view.height * factor };
    this.apply();
  }
  private apply(): void {
    const view = this.view ?? this.extents;
    this.svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
  }
}
