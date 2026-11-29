import { belongsIn, CATALOG, FEATURE_HOSTS, ON_FEATURES, SITE_FEATURES } from '../engine/catalog.ts';
import type { Compiled, Extents, Panel } from '../engine/compile.ts';
import {
  applyEdits, insertChild, insertItem, setSiteBox, type EditResult, moveItemTo, moveOpeningTo, moveSibling, moveWallEdits, nextRoomRect, fromCorner, nextGroupRect, addGroup, addRoomToGroup, groupRooms, ungroup, placeItem, removeBlock, roomFromOpenArea, wallLineAt, type WallLine,
  rotateItem, slideOpeningEdit, swapBlocks, hangItem, setOption, setPositional,
} from '../engine/edits.ts';
import { standsAlone, footprintRects, nearestWall, sideName, SITS_ON_TOP, wallBand, type FloorLayout, type Rect, type PlacedItem, type PlacedOpening, type PlacedSpace, type WallBand, type PlacedGroup } from '../engine/layout.ts';
import { hangsOnWall, type Side } from '../engine/model.ts';
import { compile } from '../engine/compile.ts';
import type { Block, Corner, Space } from '../engine/model.ts';
import { ROTATION_OF, spotFor } from '../engine/attach.ts';
import { wallBehind } from '../engine/cuts.ts';
import { ARRANGE_OPS, arrange, type ArrangeOp } from '../engine/arrange.ts';
import { nearestSnap, roomSizes, sizedFrom, snapWall, wallPositions, type Axis, type Snap } from '../engine/snap.ts';
import { keywordSpec } from '../engine/schema.ts';
import type { Layer } from '../engine/sheets.ts';
import { clamp, formatArea, formatDimension, formatLength, nearlyEqual, nudgeStep, type DocUnits, snapFor } from '../engine/units.ts';
import { renderSheet, type DropHint, type Palette } from '../render/svg.ts';
import { isHandHeld } from './hand.ts';

export interface PlanHost {
  compiled(): Compiled;
  source(): string;
  layers(): ReadonlySet<Layer>;
  palette(): Palette;
  preview(next: string): void;
  commit(next: string, caretLine: number | null): void;
  cancelPreview(): void;
  revealLine(line: number): void;
  toast(message: string): void;
  /** The selection changed (a click, a drag, the caret); the inspector follows it. */
  selectionChanged(selection: PlanSelection | null): void;
}

export type PlanSelection = Selection;
type Selection =
  | { readonly kind: 'wall'; readonly floorIndex: number; readonly spaceLine: number; readonly side: Side }
  | { readonly kind: 'room'; readonly floorIndex: number; readonly line: number }
  | { readonly kind: 'group'; readonly floorIndex: number; readonly line: number }
  | { readonly kind: 'opening'; readonly floorIndex: number; readonly line: number }
  | { readonly kind: 'item'; readonly floorIndex: number; readonly line: number }
  | { readonly kind: 'open'; readonly floorIndex: number; readonly index: number }
  | { readonly kind: 'site'; readonly index: number; readonly line: number }
  | { readonly kind: 'line'; readonly line: number };

type Drag =
  | { mode: 'pan'; clientX: number; clientY: number; view: Extents }
  | { mode: 'draw'; panel: Panel; from: { x: number; y: number }; rect: Rect | null; ghost: SVGRectElement }
  | { mode: 'wall'; layout: FloorLayout; line: WallLine; startX: number; startY: number }
  | { mode: 'opening'; panel: Panel; placed: PlacedOpening; grab: number }
  | { mode: 'item'; panel: Panel; placed: PlacedItem; grabX: number; grabY: number }
  /** `spot` is where it lands if released: a free place, in floor coordinates. */
  | { mode: 'room'; panel: Panel; placed: PlacedSpace; spot: readonly [number, number] | null; ghost: SVGRectElement | null }
  | { mode: 'group'; panel: Panel; group: PlacedGroup; spot: readonly [number, number] | null; ghost: SVGRectElement | null }
  | { mode: 'site'; panel: Panel; index: number; edge: Side | null; start: Rect; startX: number; startY: number }
  | { mode: 'site-car'; panel: Panel; siteIndex: number; car: PlacedItem; grabX: number; grabY: number };

interface PointerState { constrain?: boolean; drag: Drag; source: string; compiled: Compiled; clientX: number; clientY: number; moved: boolean; changed: boolean; target: Element; x: number; y: number; resultLine: number | null }

const SIDES: readonly Side[] = ['n', 'e', 's', 'w'];

/** Every room a group holds, those of its inner groups too. */
const roomsOf = (block: Block): Space[] => block.members.flatMap(member => (member.type === 'block' ? roomsOf(member) : [member]));

interface Pick { readonly kind: 'room' | 'item'; readonly floorIndex: number; readonly line: number }

/** The bar shown while several things are picked. */
function arrangeBar(picked: readonly Pick[]): string {
  const rooms = picked[0]?.kind === 'room', inside = rooms ? 'floor' : 'room';
  const button = (op: ArrangeOp, icon: string, label: string): string => `<button type="button" class="tool icon" data-arrange="${op}" title="${label}" aria-label="${label}">${icon}</button>`;
  const group = (name: string, buttons: string): string => `<span class="arrange-group" role="group" aria-label="${name}"><span class="arrange-name">${name}</span>${buttons}</span>`;
  return `<span class="what">${picked.length} ${rooms ? 'rooms' : 'items'}</span>
    ${rooms ? '<button type="button" class="tool" data-act="group" title="Wrap them in a group">▦ Group</button>' : ''}
    ${group('Align', button('left', '⇤', 'Align left edges') + button('centerX', '↔', 'Align centres across') + button('right', '⇥', 'Align right edges') + button('top', '⤒', 'Align top edges') + button('centerY', '↕', 'Align centres down') + button('bottom', '⤓', 'Align bottom edges'))}
    ${group('Space', button('distributeX', '⫼', 'Equal gaps across') + button('distributeY', '☰', 'Equal gaps down') + button('evenX', '⇿', `Space evenly across the ${inside}`) + button('evenY', '⇳', `Space evenly down the ${inside}`))}
    ${group('Pack', button('rowX', '▥', 'Side by side, no gap') + button('columnY', '▤', 'One under another, no gap'))}
    ${group('Centre', button('centerInX', '⊟', `Centre in the ${inside} across`) + button('centerInY', '⊞', `Centre in the ${inside} down`))}
    ${group('Same', '<button type="button" class="tool" data-act="same-width" title="Give all the first one\'s width">Width</button><button type="button" class="tool" data-act="same-height" title="Give all the first one\'s depth">Height</button>')}
    <span class="spacer"></span><button type="button" class="icon-btn" data-act="unpick" title="Clear (Esc)" aria-label="Clear the selection">✕</button>`;
}

export class PlanView {
  private panels: readonly Panel[] = [];
  private extents: Extents = { x: 0, y: 0, width: 60, height: 40 };
  private view: Extents | null = null;
  private selection: Selection | null = null;
  private activeLine = -1;
  private pointer: PointerState | null = null;
  private dropTarget: DropHint | null = null;
  private readonly svg: SVGSVGElement;
  private readonly bar: HTMLElement;
  private readonly host: PlanHost;

  constructor(svg: SVGSVGElement, bar: HTMLElement, host: PlanHost) {
    this.svg = svg;
    this.bar = bar;
    this.host = host;
    svg.addEventListener('pointerdown', event => this.onPointerDown(event));
    svg.addEventListener('pointermove', event => this.onPointerMove(event));
    svg.addEventListener('pointerup', () => this.onPointerUp());
    svg.addEventListener('pointercancel', () => this.cancelPointer());
    svg.addEventListener('wheel', event => { event.preventDefault(); const p = this.toSheet(event); this.zoom(Math.pow(1.0015, event.deltaY), p.x, p.y); }, { passive: false });
    svg.addEventListener('keydown', event => this.onKey(event));
    // Esc clears the picked set wherever the focus is: the arrange buttons sit outside the drawing.
    bar.addEventListener('keydown', event => { if (event.key === 'Escape' && this.picked.length) { this.picked = []; this.render(); } });
    bar.addEventListener('click', event => this.onBarClick(event));
    bar.addEventListener('change', event => this.onBarChange(event));
    new ResizeObserver(() => this.applyView()).observe(svg);
  }

  // ------------------------------------------------------------------ rendering

  render(): void {
    const sheet = renderSheet(this.host.compiled(), {
      layers: this.host.layers(), palette: this.host.palette(), interactive: true,
      selection: wallSelectionOrNull(this.wallSelection()), dropTarget: this.dropTarget,
      openArea: this.selection?.kind === 'open' ? { floorIndex: this.selection.floorIndex, index: this.selection.index } : null,
    });
    this.panels = sheet.panels;
    this.extents = sheet.extents;
    this.svg.innerHTML = sheet.svg;
    if (!this.view) this.fit(); else this.applyView();
    this.paintActive();
    this.renderBar();
  }

  private wallSelection(): { floorIndex: number; spaceIndex: number; side: Side } | null {
    const selection = this.selection;
    if (selection?.kind !== 'wall') return null;
    const spaceIndex = this.panelFor(selection.floorIndex)?.layout.spaces.findIndex(placed => placed.space.line === selection.spaceLine) ?? -1;
    return spaceIndex >= 0 ? { floorIndex: selection.floorIndex, spaceIndex, side: selection.side } : null;
  }

  private paintActive(): void {
    for (const element of this.svg.querySelectorAll('.active, .picked')) element.classList.remove('active', 'picked');
    for (const pick of this.picked) for (const element of this.svg.querySelectorAll(`[data-line="${pick.line}"]`)) element.classList.add('picked');
    if (this.activeLine >= 0) for (const element of this.svg.querySelectorAll(`[data-line="${this.activeLine}"]`)) element.classList.add('active');
  }

  /** The editor caret moved: highlight what that line draws. */
  showLine(line: number): void {
    this.activeLine = line;
    const found = this.selectionForLine(line);
    const changed = JSON.stringify(found) !== JSON.stringify(this.selection);
    this.selection = found;
    if (changed) { this.host.selectionChanged(found); this.render(); } else this.paintActive();
  }

  private selectionForLine(line: number): Selection | null {
    // One line can draw on several floors (a preset's items, the void over a double-height room): the floor already
    // selected wins, so clicking upstairs stays upstairs.
    const current = this.selection && 'floorIndex' in this.selection ? this.selection.floorIndex : null;
    for (const panel of [...this.panels].sort((a, b) => Number(b.floorIndex === current) - Number(a.floorIndex === current))) {
      const layout = panel.layout;
      if (layout.spaces.some(placed => placed.space.line === line)) return this.selection?.kind === 'wall' && this.selection.spaceLine === line ? this.selection : { kind: 'room', floorIndex: panel.floorIndex, line };
      if (layout.groups.some(group => group.block.line === line)) return { kind: 'group', floorIndex: panel.floorIndex, line };
      if (layout.openings.some(placed => placed.opening.line === line)) return { kind: 'opening', floorIndex: panel.floorIndex, line };
      if (layout.items.some(placed => placed.item.line === line)) return { kind: 'item', floorIndex: panel.floorIndex, line };
    }
    return line >= 0 ? { kind: 'line', line } : null;
  }

  get current(): Selection | null { return this.selection; }

  /** A click in the 3D view: select the same thing here. */
  selectPick(pick: { kind: string; floorIndex?: number; index?: number; line: number; side?: Side } | null): void {
    if (!pick) { this.select(null); return; }
    const floorIndex = pick.floorIndex ?? 0;
    if (pick.kind === 'wall' && pick.side) this.select({ kind: 'wall', floorIndex, spaceLine: pick.line, side: pick.side });
    else if (pick.kind === 'space') this.select({ kind: 'room', floorIndex, line: pick.line });
    else if (pick.kind === 'opening') this.select({ kind: 'opening', floorIndex, line: pick.line });
    else if (pick.kind === 'item') this.select({ kind: 'item', floorIndex, line: pick.line });
    else if (pick.kind === 'site') this.select({ kind: 'site', index: pick.index ?? 0, line: pick.line });
    else this.select({ kind: 'line', line: pick.line });
  }

  clearSelection(): void { this.select(null); }

  private select(selection: Selection | null): void {
    this.selection = selection;
    this.host.selectionChanged(selection);
    const line = !selection || selection.kind === 'open' ? -1 : selection.kind === 'wall' ? selection.spaceLine : selection.line;
    this.activeLine = line;
    if (line >= 0) this.host.revealLine(line);
    this.render();
  }

  // ------------------------------------------------------------------ view

  fit(): void { this.view = { ...this.extents }; this.applyView(); }
  /** Slides the view a step across the drawing. */
  pan(dx: number, dy: number, far: boolean): void {
    const view = this.view ?? this.extents, step = Math.max(view.width, view.height) * (far ? 0.25 : 0.08);
    this.view = { ...view, x: view.x + dx * step, y: view.y + dy * step };
    this.applyView();
  }
  zoom(factor: number, cx?: number, cy?: number): void {
    const view = this.view ?? this.extents;
    const x = cx ?? view.x + view.width / 2, y = cy ?? view.y + view.height / 2;
    const width = clamp(view.width * factor, 4, 4000), k = width / view.width;
    this.view = { x: x - (x - view.x) * k, y: y - (y - view.y) * k, width, height: view.height * k };
    this.applyView();
  }
  private applyView(): void {
    const view = this.view ?? this.extents;
    this.svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
  }
  private toSheet(event: { clientX: number; clientY: number }): { x: number; y: number } {
    const matrix = this.svg.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  }
  private unitsPerPixel(): number {
    const box = this.svg.getBoundingClientRect(), view = this.view ?? this.extents;
    return Math.max(view.width / box.width, view.height / box.height);
  }

  // ------------------------------------------------------------------ hit testing

  private panelFor(floorIndex: number): Panel | undefined { return this.panels.find(panel => panel.floorIndex === floorIndex); }

  private wallAt(x: number, y: number): { panel: Panel; placed: PlacedSpace; side: Side; band: WallBand } | null {
    for (const panel of this.panels) {
      const lx = x - panel.floorX, ly = y - panel.floorY;
      let best: { panel: Panel; placed: PlacedSpace; side: Side; band: WallBand; into: number } | null = null;
      for (const placed of panel.layout.spaces) for (const side of SIDES) {
        const band = wallBand(placed, side, panel.layout.floor);
        const along = band.horizontal ? lx : ly, across = band.horizontal ? ly : lx, tolerance = 0.3;
        if (along < band.start || along > band.end || across < band.near - tolerance || across > band.far + tolerance) continue;
        const into = (across - band.line) * band.inward;
        if (!best || into > best.into) best = { panel, placed, side, band, into };
      }
      if (best) return best;
    }
    return null;
  }
  private spaceAt(x: number, y: number, only?: Panel): { panel: Panel; placed: PlacedSpace; index: number } | null {
    for (const panel of only ? [only] : this.panels) {
      const lx = x - panel.floorX, ly = y - panel.floorY;
      const index = panel.layout.spaces.findLastIndex(placed => lx >= placed.x && lx <= placed.x + placed.width && ly >= placed.y && ly <= placed.y + placed.height);
      const placed = panel.layout.spaces[index];
      if (placed) return { panel, placed, index };
    }
    return null;
  }

  // ------------------------------------------------------------------ pointer

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 && event.button !== 1) return;
    this.svg.focus({ preventScroll: true });
    const p = this.toSheet(event);
    const target = event.target instanceof Element ? event.target : this.svg;
    // Ctrl or Cmd click picks several rooms or items to arrange together.
    if (event.button === 0 && (event.ctrlKey || event.metaKey) && !this.drawing) { event.preventDefault(); this.togglePick(p, target); return; }
    if (this.picked.length) { this.picked = []; this.render(); }
    const handle = target.closest('[data-group],[data-wall],[data-opening],[data-item],[data-site],[data-site-car]');
    let drag: Drag;
    const pan = (): Drag => ({ mode: 'pan', clientX: event.clientX, clientY: event.clientY, view: { ...(this.view ?? this.extents) } });
    const drawOn = this.drawing && event.button === 0 && !isHandHeld() ? this.panelAt(p.x, p.y) : undefined;
    if (drawOn) {
      const ghost = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      ghost.setAttribute('class', 'draw-ghost');
      this.svg.append(ghost);
      drag = { mode: 'draw', panel: drawOn, from: { x: p.x - drawOn.floorX, y: p.y - drawOn.floorY }, rect: null, ghost };
    } else if (event.button === 1 || isHandHeld()) drag = pan();
    else if (handle instanceof SVGElement && handle.dataset['group']) {
      const [floorIndex = 0, line = 0] = handle.dataset['group'].split(':').map(Number);
      const panel = this.panelFor(floorIndex), group = panel?.layout.groups.find(each => each.block.line === line);
      drag = panel && group ? { mode: 'group', panel, group, spot: null, ghost: null } : pan();
    } else if (handle instanceof SVGElement && handle.dataset['wall'] !== undefined) {
      const panel = this.panelFor(Number(handle.dataset['wall']));
      const axis = handle.dataset['axis'] === 'y' ? 'y' : 'x', position = Number(handle.dataset['position']);
      const along = panel ? (axis === 'x' ? p.y - panel.floorY : p.x - panel.floorX) : 0;
      const wallLine = panel ? wallLineAt(panel.layout, axis, position, along) : null;
      drag = panel && wallLine ? { mode: 'wall', layout: panel.layout, line: wallLine, startX: p.x, startY: p.y } : pan();
    } else if (handle instanceof SVGElement && handle.dataset['opening']) {
      const [floorIndex = 0, index = 0] = handle.dataset['opening'].split(':').map(Number);
      const panel = this.panelFor(floorIndex), placed = panel?.layout.openings[index];
      drag = panel && placed ? { mode: 'opening', panel, placed, grab: (placed.band.horizontal ? p.x - panel.floorX : p.y - panel.floorY) - placed.start } : pan();
    } else if (handle instanceof SVGElement && handle.dataset['item']) {
      const [floorIndex = 0, index = 0] = handle.dataset['item'].split(':').map(Number);
      const panel = this.panelFor(floorIndex), placed = panel?.layout.items[index];
      drag = panel && placed
        ? { mode: 'item', panel, placed, grabX: p.x - panel.floorX - placed.rect.x, grabY: p.y - panel.floorY - placed.rect.y }
        : pan();
    } else if (handle instanceof SVGElement && handle.dataset['siteCar']) {
      const [siteIndex = 0, carIndex = 0] = handle.dataset['siteCar'].split(':').map(Number);
      const panel = this.panelFor(Number(handle.dataset['panel'])), car = this.host.compiled().site[siteIndex]?.items[carIndex];
      drag = panel && car ? { mode: 'site-car', panel, siteIndex, car, grabX: p.x - panel.plotX - car.rect.x, grabY: p.y - panel.plotY - car.rect.y } : pan();
    } else if (handle instanceof SVGElement && handle.dataset['site']) {
      const index = Number(handle.dataset['site']), panel = this.panelFor(Number(handle.dataset['panel'])), placed = this.host.compiled().site[index];
      const edge = handle.dataset['edge'];
      drag = panel && placed ? { mode: 'site', panel, index, edge: edge === 'n' || edge === 's' || edge === 'e' || edge === 'w' ? edge : null, start: placed.rect, startX: p.x, startY: p.y } : pan();
    } else {
      const hit = this.spaceAt(p.x, p.y);
      // A room under a stair stays where the steps are high enough.
      drag = hit && standsAlone(hit.placed) && !this.wallAt(p.x, p.y) ? { mode: 'room', panel: hit.panel, placed: hit.placed, spot: null, ghost: null } : pan();
    }
    // Only what is selected moves when dragged (or anything with Shift, which slides it along); a drag on the
    // rest pans, so nothing is moved by accident.
    if (drag.mode !== 'pan' && drag.mode !== 'draw' && !event.shiftKey && !this.isSelected(this.targetOf(target, p.x, p.y))) drag = pan();
    this.pointer = { constrain: event.shiftKey, drag, source: this.host.source(), compiled: this.host.compiled(), clientX: event.clientX, clientY: event.clientY, moved: false, changed: false, target, x: p.x, y: p.y, resultLine: null };
    this.svg.setPointerCapture(event.pointerId);
  }

  private onPointerMove(event: PointerEvent): void {
    const state = this.pointer;
    if (!state) return;
    if (!state.moved && Math.hypot(event.clientX - state.clientX, event.clientY - state.clientY) < 4) return;
    state.moved = true;
    const drag = state.drag, units = state.compiled.document.units;
    if (drag.mode === 'pan') {
      const k = this.unitsPerPixel();
      this.view = { ...drag.view, x: drag.view.x - (event.clientX - drag.clientX) * k, y: drag.view.y - (event.clientY - drag.clientY) * k };
      this.applyView();
      return;
    }
    const p = this.toSheet(event);
    if (drag.mode === 'draw') {
      // Half-foot steps, kept on the floor; with snapping, onto walls and the sizes other rooms have.
      const floor = drag.panel.layout.floor, step = (value: number, most: number): number => clamp(Math.round(value * 2) / 2, 0, most);
      const on = this.snapping && !event.altKey, reach = this.snapReach(), found: { axis: Axis; snap: Snap }[] = [];
      const corner = (axis: Axis, value: number, most: number): number => {
        const snap = on ? nearestSnap(value, wallPositions(drag.panel.layout, axis), reach) : null;
        return snap ? snap.position : step(value, most);
      };
      const ax = corner('x', drag.from.x, floor.width), ay = corner('y', drag.from.y, floor.depth);
      const end = (axis: Axis, from: number, value: number, most: number): number => {
        if (!on) return step(value, most);
        const sizes = sizedFrom(from, value >= from ? 1 : -1, roomSizes(state.compiled.floors, axis, units));
        const snap = nearestSnap(value, [...sizes, ...wallPositions(drag.panel.layout, axis)].filter(each => each.position >= 0 && each.position <= most), reach);
        if (snap) found.push({ axis, snap });
        return snap ? snap.position : step(value, most);
      };
      const bx = end('x', ax, p.x - drag.panel.floorX, floor.width), by = end('y', ay, p.y - drag.panel.floorY, floor.depth);
      drag.rect = { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
      for (const [name, value] of [['x', drag.panel.floorX + drag.rect.x], ['y', drag.panel.floorY + drag.rect.y], ['width', drag.rect.width], ['height', drag.rect.height]] as const) drag.ghost.setAttribute(name, String(value));
      this.clearSnap();
      for (const each of found) this.showSnap(drag.panel.floorIndex, each.axis, each.snap);
      return;
    }
    // Shift keeps a move to one direction.
    const straight = (dx: number, dy: number): [number, number] => (!state.constrain ? [dx, dy] : Math.abs(dx) >= Math.abs(dy) ? [dx, 0] : [0, dy]);
    if (drag.mode === 'room' || drag.mode === 'group') { this.dragArea(drag, ...straight(p.x - state.x, p.y - state.y), p, event.altKey); return; }
    let next: string | null = null;
    let guide: (() => void) | null = null;
    if (drag.mode === 'wall') {
      const { line } = drag, moved = line.axis === 'x' ? p.x - drag.startX : p.y - drag.startY;
      const snap = this.snapping && !event.altKey ? snapWall(drag.layout, state.compiled.floors, line.axis, line.position, line.position + moved, units, this.snapReach()) : null;
      const edits = moveWallEdits(drag.layout, line, snap ? snap.position - line.position : moved, units, !!snap);
      if (!edits) return;
      next = applyEdits(state.source, edits);
      const floorIndex = state.compiled.floors.indexOf(drag.layout);
      if (snap) guide = () => this.showSnap(floorIndex, line.axis, snap);
    } else if (drag.mode === 'opening' || drag.mode === 'item') {
      // With Shift a door or window stays on its wall.
      const result = drag.mode === 'opening'
        ? this.openingDragSource(state, drag, state.constrain && !drag.placed.band.horizontal ? state.x : p.x, state.constrain && drag.placed.band.horizontal ? state.y : p.y)
        : this.itemDragSource(state, drag, p.x, p.y);
      next = result.source;
      state.resultLine = result.line;
    } else if (drag.mode === 'site') {
      const box = this.siteBox(state, drag, p.x - drag.startX, p.y - drag.startY);
      const item = state.compiled.site[drag.index]?.item;
      if (!box || !item) return;
      const area = state.compiled.site[drag.index]?.area;
      if (!area) return;
      next = setSiteBox(state.source, item, box, units, area).source;
      state.resultLine = item.line;
    } else if (drag.mode === 'site-car') {
      // A car stays on its driveway or bay: clamp it inside.
      const host = state.compiled.site[drag.siteIndex];
      if (!host) return;
      const car = drag.car;
      const x = clamp(p.x - drag.panel.plotX - drag.grabX - host.rect.x, 0, Math.max(0, host.rect.width - car.rect.width));
      const y = clamp(p.y - drag.panel.plotY - drag.grabY - host.rect.y, 0, Math.max(0, host.rect.height - car.rect.height));
      const result = placeItem(state.source, car.item, x, y, units, { item: car.rect, area: host.rect });
      next = result.source;
      state.resultLine = result.line;
    }
    if (next !== null && next !== this.host.source()) { state.changed = true; this.host.preview(next); }
    if (drag.mode === 'wall') { this.clearSnap(); guide?.(); }
  }

  /**
   * The site feature's new box while it is dragged or resized. It stays on the plot and out of the buildings
   * (planting may stand on other features, never in a building); a box that would go there is refused.
   */
  private siteBox(state: PointerState, drag: Extract<Drag, { mode: 'site' }>, dx: number, dy: number): Rect | null {
    const { x, y, width, height } = drag.start, MIN = 1;
    let box: Rect;
    if (drag.edge === 'e') box = { x, y, width: Math.max(MIN, width + dx), height };
    else if (drag.edge === 'w') box = { x: Math.min(x + dx, x + width - MIN), y, width: Math.max(MIN, width - dx), height };
    else if (drag.edge === 's') box = { x, y, width, height: Math.max(MIN, height + dy) };
    else if (drag.edge === 'n') box = { x, y: Math.min(y + dy, y + height - MIN), width, height: Math.max(MIN, height - dy) };
    else box = { x: x + dx, y: y + dy, width, height };
    // A feature standing on another (a tree on the lawn) stays on it.
    const parent = state.compiled.site[state.compiled.site[drag.index]?.parent ?? -1];
    if (parent) {
      const p = parent.rect;
      if (!drag.edge) return { ...box, x: clamp(box.x, p.x, p.x + p.width - box.width), y: clamp(box.y, p.y, p.y + p.height - box.height) };
      return box.x < p.x - 1e-6 || box.y < p.y - 1e-6 || box.x + box.width > p.x + p.width + 1e-6 || box.y + box.height > p.y + p.height + 1e-6 ? null : box;
    }
    const polygon = state.compiled.document.plot?.polygon ?? [];
    const xs = polygon.map(point => point[0]), ys = polygon.map(point => point[1]);
    if (xs.length) {
      if (!drag.edge) box = { ...box, x: clamp(box.x, Math.min(...xs), Math.max(...xs) - box.width), y: clamp(box.y, Math.min(...ys), Math.max(...ys) - box.height) };
      else if (box.x < Math.min(...xs) - 1e-6 || box.y < Math.min(...ys) - 1e-6 || box.x + box.width > Math.max(...xs) + 1e-6 || box.y + box.height > Math.max(...ys) + 1e-6) return null;
    }
    // Only the ground floors are in the way: an upper floor may roof a carport.
    const inBuilding = state.compiled.floors.filter(layout => layout.floor.level === 0 && layout.floor.width > 0).flatMap(footprintRects)
      .some(r => box.x < r.x + r.width - 1e-6 && r.x < box.x + box.width - 1e-6 && box.y < r.y + r.height - 1e-6 && r.y < box.y + box.height - 1e-6);
    return inBuilding ? null : box;
  }

  /** The room under the pointer, as it was when the drag started: the live preview has moved line numbers. */
  private startSpace(state: PointerState, panel: Panel, placed: PlacedSpace): PlacedSpace | undefined {
    return state.compiled.floors[panel.floorIndex]?.spaces[panel.layout.spaces.indexOf(placed)];
  }

  private openingDragSource(state: PointerState, drag: Extract<Drag, { mode: 'opening' }>, x: number, y: number): EditResult {
    const units = state.compiled.document.units, placed = drag.placed;
    const wall = this.wallAt(x, y);
    const target = wall && wall.panel.floorIndex === drag.panel.floorIndex ? this.startSpace(state, wall.panel, wall.placed) : undefined;
    if (wall && target) {
      const sameWall = target.space.openings.includes(placed.opening) && wall.side === placed.opening.side;
      const clear = target.clear, horizontal = wall.side === 'n' || wall.side === 's';
      const clearStart = horizontal ? clear.x : clear.y, clearLength = horizontal ? clear.width : clear.height;
      const along = (horizontal ? x - wall.panel.floorX : y - wall.panel.floorY) - drag.grab - clearStart;
      if (sameWall) return { source: applyEdits(state.source, [slideOpeningEdit(placed, along, units)]), line: placed.opening.line };
      if (placed.width <= clearLength + 0.01) {
        return moveOpeningTo(state.source, placed, target.space.statement, wall.side, clamp(along, 0, clearLength - placed.width), units);
      }
    }
    const along = (placed.band.horizontal ? x - drag.panel.floorX : y - drag.panel.floorY) - drag.grab - placed.clearStart;
    return { source: applyEdits(state.source, [slideOpeningEdit(placed, along, units)]), line: placed.opening.line };
  }

  private itemDragSource(state: PointerState, drag: Extract<Drag, { mode: 'item' }>, x: number, y: number): EditResult {
    const units = state.compiled.document.units, placed = drag.placed, layout = state.compiled.floors[drag.panel.floorIndex];
    const own = layout?.spaces[placed.spaceIndex];
    if (!layout || !own) return { source: state.source, line: placed.item.line };
    const constrain = !!state.constrain;
    if (constrain && !wallBehind(placed, own)) { if (Math.abs(x - state.x) >= Math.abs(y - state.y)) y = state.y; else x = state.x; }
    const left = x - drag.panel.floorX - drag.grabX, top = y - drag.panel.floorY - drag.grabY;
    const hit = this.spaceAt(drag.panel.floorX + left + placed.rect.width / 2, drag.panel.floorY + top + placed.rect.height / 2, drag.panel);
    // An item only moves into a room it belongs in (a stove stays in kitchens, a car in its garage).
    const target = hit ? this.startSpace(state, hit.panel, hit.placed) : undefined;
    const room = target && belongsIn(placed.item.entry, target.space.roomKind) ? target : own;
    return this.dropItem(state.source, layout, placed, room, left, top, units, constrain);
  }

  /** Writes an item moved so its rect would start at (left, top), keeping it to what holds it (see attach.ts). */
  private dropItem(source: string, layout: FloorLayout, placed: PlacedItem, room: PlacedSpace, left: number, top: number, units: DocUnits, keepWall = false): EditResult {
    const spot = spotFor(layout, placed, room, left, top, keepWall);
    const held = spot.bond.kind === 'host' || spot.bond.kind === 'top';
    const into = (held ? layout.spaces[placed.spaceIndex] : room) ?? room;
    const x = spot.rect.x - into.clear.x, y = spot.rect.y - into.clear.y, same = into.space.items.includes(placed.item) || held;
    const across = spot.side === 'n' || spot.side === 's';
    // A wall device is placed by its centre, furniture by its start.
    const along = (across ? x : y) + (placed.item.entry.mount === 'wall' ? (across ? spot.rect.width : spot.rect.height) / 2 : 0);
    if (spot.side) {
      const inHost = spot.bond.kind === 'host' && spot.bond.host.item.placement.mode === 'against' && !placed.item.placementTokens.some(token => token.text.toLowerCase() === 'against');
      if (same) return hangItem(source, placed.item, spot.side, along, units, inHost);
      // Into another room first, then onto its wall.
      const moved = moveItemTo(source, placed.item, into.space.statement, x, y, units);
      const item = compile(moved.source).floors.flatMap(floor => floor.items).find(each => each.item.line === moved.line)?.item;
      return item ? hangItem(moved.source, item, spot.side, along, units) : moved;
    }
    if (held) return placeItem(source, placed.item, x, y, units);
    const result = same ? placeItem(source, placed.item, x, y, units, { item: spot.rect, area: into.clear }) : moveItemTo(source, placed.item, into.space.statement, x, y, units);
    // Pulled off its wall it keeps facing the way it did.
    if (placed.item.placement.mode !== 'against' || placed.item.rotation !== null || !placed.rotation) return result;
    const item = compile(result.source).floors.flatMap(floor => floor.items).find(each => each.item.line === result.line)?.item;
    return item ? setOption(result.source, item.statement, 'rotate', String(placed.rotation), units) : result;
  }

  /** Where a move of (dx, dy) takes an item: into another room if its middle lands in one it belongs in; with Shift, along its wall or one direction only. */
  private aim(layout: FloorLayout, placed: PlacedItem, dx: number, dy: number, constrain: boolean): { room: PlacedSpace; left: number; top: number; keepWall: boolean } | null {
    const own = layout.spaces[placed.spaceIndex];
    if (!own) return null;
    if (constrain && !wallBehind(placed, own)) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
    const left = placed.rect.x + dx, top = placed.rect.y + dy, centreX = left + placed.rect.width / 2, centreY = top + placed.rect.height / 2;
    const under = layout.spaces.findLast(space => centreX >= space.x && centreX <= space.x + space.width && centreY >= space.y && centreY <= space.y + space.height);
    return { room: under && belongsIn(placed.item.entry, under.space.roomKind) ? under : own, left, top, keepWall: constrain };
  }

  /** What a drag of (dx, dy) in 3D would really do, for its preview: the move of the item's middle and how far it turns. */
  dragSpot(floorIndex: number, line: number, dx: number, dy: number, constrain: boolean): { dx: number; dy: number; turn: number } | null {
    const layout = this.host.compiled().floors[floorIndex], placed = layout?.items.find(each => each.item.line === line);
    const aim = layout && placed ? this.aim(layout, placed, dx, dy, constrain) : null;
    if (!layout || !placed || !aim) return null;
    const spot = spotFor(layout, placed, aim.room, aim.left, aim.top, aim.keepWall);
    return {
      dx: spot.rect.x + spot.rect.width / 2 - (placed.rect.x + placed.rect.width / 2),
      dy: spot.rect.y + spot.rect.height / 2 - (placed.rect.y + placed.rect.height / 2),
      turn: spot.side ? ROTATION_OF[spot.side] - placed.rotation : 0,
    };
  }

  private onPointerUp(): void {
    const state = this.pointer;
    this.pointer = null;
    this.svg.style.cursor = '';
    this.clearSnap();
    if (!state) return;
    const drag = state.drag;
    if (drag.mode === 'draw') { drag.ghost.remove(); if (drag.rect) this.drawRoom(drag.panel, drag.rect); return; }
    if (!state.moved) { this.press(state); return; }
    if (drag.mode === 'room') {
      const target = this.dropTarget;
      this.dropTarget = null;
      drag.ghost?.remove();
      if (drag.spot) {
        this.moveRooms(drag.panel.floorIndex, drag.panel.layout, [drag.placed], [drag.spot]);
        this.select({ kind: 'room', floorIndex: drag.panel.floorIndex, line: drag.placed.space.line });
        return;
      }
      const other = target ? this.panelFor(target.floorIndex)?.layout.spaces[target.spaceIndex] : undefined;
      if (other && (drag.placed.space.at || other.space.at)) {
        // A pinned room stays where its `at` says, so the two exchange places instead of order.
        const spots = [[other.x, other.y], [drag.placed.x, drag.placed.y]] as const;
        if (this.moveRooms(drag.panel.floorIndex, drag.panel.layout, [drag.placed, other], spots)) this.host.toast(`Swapped "${drag.placed.space.label}" and "${other.space.label}"`);
      } else if (other) {
        const result = swapBlocks(state.source, drag.placed.space.statement, other.space.statement);
        this.host.commit(result.source, result.line);
        this.host.toast(`Swapped "${drag.placed.space.label}" and "${other.space.label}"`);
        this.select({ kind: 'room', floorIndex: drag.panel.floorIndex, line: result.line });
      } else this.render();
      return;
    }
    if (drag.mode === 'group') {
      drag.ghost?.remove();
      if (drag.spot) this.moveGroup(drag.panel.floorIndex, drag.panel.layout, drag.group, drag.spot);
      this.select({ kind: 'group', floorIndex: drag.panel.floorIndex, line: drag.group.block.line });
      return;
    }
    if (drag.mode === 'pan' || !state.changed) return;
    const line = drag.mode === 'wall' ? (this.activeLine >= 0 ? this.activeLine : null) : state.resultLine;
    this.host.commit(this.host.source(), line);
    if (drag.mode === 'site') { this.select({ kind: 'site', index: drag.index, line: line ?? -1 }); return; }
    if (drag.mode === 'site-car') { if (line !== null) this.select({ kind: 'line', line }); return; }
    if (line !== null && drag.mode !== 'wall') this.select(drag.mode === 'opening' ? { kind: 'opening', floorIndex: drag.panel.floorIndex, line } : { kind: 'item', floorIndex: drag.panel.floorIndex, line });
  }

  /**
   * A room or group follows the pointer to any free place, snapping to walls; a room dragged onto another
   * swaps with it.
   */
  private dragArea(drag: Extract<Drag, { mode: 'room' | 'group' }>, dx: number, dy: number, pointer: { x: number; y: number }, free: boolean): void {
    const { panel } = drag, layout = panel.layout;
    const placed = drag.mode === 'room' ? drag.placed : drag.group.rect, area = drag.mode === 'room' ? drag.placed.area : drag.group.area;
    // What travels with it does not stand in its way.
    const own = new Set(drag.mode === 'room' ? [drag.placed.space] : roomsOf(drag.group.block));
    const step = snapFor(this.host.compiled().document.units === 'm' ? 'm' : 'ft');
    const snapping = this.snapping && !free, reach = this.snapReach();
    const found: { axis: Axis; snap: Snap }[] = [];
    // Either edge of the room may meet a wall line.
    const settle = (axis: Axis, start: number, size: number, low: number, high: number): number => {
      const lines = snapping ? wallPositions(layout, axis) : [];
      const near = nearestSnap(start, lines, reach), far = nearestSnap(start + size, lines, reach);
      const useFar = far && (!near || Math.abs(far.position - start - size) < Math.abs(near.position - start));
      const snap = useFar ? far : near;
      if (snap) found.push({ axis, snap });
      const value = snap ? snap.position - (useFar ? size : 0) : step(start);
      return Math.min(Math.max(value, low), Math.max(low, high - size));
    };
    const x = settle('x', placed.x + dx, placed.width, area.x, area.x + area.width);
    const y = settle('y', placed.y + dy, placed.height, area.y, area.y + area.height);
    const clash = layout.spaces.some(other => !own.has(other.space) && !other.space.outside && standsAlone(other) && other.x < x + placed.width - 0.05 && x < other.x + other.width - 0.05 && other.y < y + placed.height - 0.05 && y < other.y + other.height - 0.05);
    // In a flowing group, or hung outside the floor, it has no place of its own to set.
    const member = drag.mode === 'room' ? drag.placed.space : drag.group.block;
    const fixed = (member.type !== 'block' && !!member.outside) || layout.groups.some(group => group.block.flow && group.block.members.includes(member));
    drag.spot = !clash && !fixed ? [x, y] : null;
    const hit = drag.spot || drag.mode === 'group' ? null : this.spaceAt(pointer.x, pointer.y, panel);
    const target = hit && hit.placed !== placed ? { floorIndex: hit.panel.floorIndex, spaceIndex: hit.index } : null;
    if (JSON.stringify(target) !== JSON.stringify(this.dropTarget)) { this.dropTarget = target; this.render(); }
    if (!drag.ghost) drag.ghost = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    drag.ghost.setAttribute('class', drag.spot ? 'draw-ghost' : target ? 'draw-ghost swapping' : 'draw-ghost blocked');
    for (const [name, value] of [['x', panel.floorX + x], ['y', panel.floorY + y], ['width', placed.width], ['height', placed.height]] as const) drag.ghost.setAttribute(name, String(value));
    this.svg.append(drag.ghost);
    this.clearSnap();
    if (drag.spot) for (const each of found) this.showSnap(panel.floorIndex, each.axis, each.snap);
    this.svg.style.cursor = drag.spot || target ? 'grabbing' : 'not-allowed';
  }

  private cancelPointer(): void {
    if (this.pointer?.drag.mode === 'room' || this.pointer?.drag.mode === 'group') { this.pointer.drag.ghost?.remove(); this.clearSnap(); }
    if (this.pointer?.changed) this.host.cancelPreview();
    this.pointer = null;
    this.dropTarget = null;
  }

  /** The last click and what it was on: letting go of a selection can resize the view before the second click. */
  private lastPress: { at: number; x: number; y: number; target: Selection | null } | null = null;

  /** One click lets go of the selection (unless on it); a double click selects what is under the pointer. */
  private press(state: PointerState): void {
    const now = performance.now(), last = this.lastPress;
    const again = !!last && now - last.at < 450 && Math.hypot(state.clientX - last.x, state.clientY - last.y) < 8;
    const target = again ? last.target : this.targetOf(state.target, state.x, state.y);
    this.lastPress = again ? null : { at: now, x: state.clientX, y: state.clientY, target };
    if (again) this.select(target);
    else if (this.selection && !this.isSelected(target)) this.select(null);
  }

  /** Whether what is under the pointer is the selection (a selected room includes its walls). */
  private isSelected(target: Selection | null): boolean {
    const selection = this.selection;
    if (!target) return false;
    if ((target.kind === 'room' || target.kind === 'item') && this.picked.some(pick => pick.line === target.line)) return true;
    if (!selection) return false;
    if (target.kind === 'wall') return (selection.kind === 'room' && selection.line === target.spaceLine && selection.floorIndex === target.floorIndex) || (selection.kind === 'wall' && selection.spaceLine === target.spaceLine && selection.side === target.side && selection.floorIndex === target.floorIndex);
    if (target.kind === 'open') return selection.kind === 'open' && selection.index === target.index;
    if (selection.kind !== target.kind) return false;
    return selection.line === target.line;
  }

  /** What a press on the drawing is on. */
  private targetOf(target: Element, x: number, y: number): Selection | null {
    const group = target.closest('[data-group]');
    if (group instanceof SVGElement && group.dataset['group']) {
      const [floorIndex = 0, line = 0] = group.dataset['group'].split(':').map(Number);
      return ({ kind: 'group', floorIndex, line });
    }
    const opening = target.closest('[data-opening]'), item = target.closest('[data-item]');
    if (opening instanceof SVGElement && opening.dataset['opening']) {
      const [floorIndex = 0] = opening.dataset['opening'].split(':').map(Number);
      return ({ kind: 'opening', floorIndex, line: Number(opening.dataset['line']) });
    }
    if (item instanceof SVGElement && item.dataset['item']) {
      const [floorIndex = 0] = item.dataset['item'].split(':').map(Number);
      return ({ kind: 'item', floorIndex, line: Number(item.dataset['line']) });
    }
    const siteCar = target.closest('[data-site-car]');
    if (siteCar instanceof SVGElement && siteCar.dataset['line']) { return ({ kind: 'line', line: Number(siteCar.dataset['line']) }); }
    const site = target.closest('[data-site]');
    if (site instanceof SVGElement && site.dataset['site']) { return ({ kind: 'site', index: Number(site.dataset['site']), line: Number(site.dataset['line']) }); }
    const open = target.closest('[data-open]');
    if (open instanceof SVGElement && open.dataset['open']) {
      const [floorIndex = 0, index = 0] = open.dataset['open'].split(':').map(Number);
      if (!this.wallAt(x, y)) { return ({ kind: 'open', floorIndex, index }); }
    }
    const wall = this.wallAt(x, y);
    if (wall) { return ({ kind: 'wall', floorIndex: wall.panel.floorIndex, spaceLine: wall.placed.space.line, side: wall.side }); }
    const space = this.spaceAt(x, y);
    if (space) { return ({ kind: 'room', floorIndex: space.panel.floorIndex, line: space.placed.space.line }); }
    const lined = target.closest('[data-line]');
    return lined instanceof SVGElement && lined.dataset['line'] ? { kind: 'line', line: Number(lined.dataset['line']) } : null;
  }

  // ------------------------------------------------------------------ selection lookups

  private selectedSpace(): { panel: Panel; placed: PlacedSpace } | null {
    const selection = this.selection;
    if (selection?.kind !== 'wall' && selection?.kind !== 'room') return null;
    const panel = this.panelFor(selection.floorIndex);
    const line = selection.kind === 'wall' ? selection.spaceLine : selection.line;
    const placed = panel?.layout.spaces.find(candidate => candidate.space.line === line);
    return panel && placed ? { panel, placed } : null;
  }
  private selectedOpening(): { panel: Panel; placed: PlacedOpening } | null {
    const selection = this.selection;
    if (selection?.kind !== 'opening') return null;
    const panel = this.panelFor(selection.floorIndex), placed = panel?.layout.openings.find(candidate => candidate.opening.line === selection.line);
    return panel && placed ? { panel, placed } : null;
  }
  private selectedItem(): { panel: Panel; placed: PlacedItem } | null {
    const selection = this.selection;
    if (selection?.kind !== 'item') return null;
    const panel = this.panelFor(selection.floorIndex), placed = panel?.layout.items.find(candidate => candidate.item.line === selection.line);
    return panel && placed ? { panel, placed } : null;
  }

  // ------------------------------------------------------------------ actions (each one a text edit)

  addOpening(type: 'window' | 'door' | 'open', onSide?: Side): void {
    const found = this.selectedSpace();
    const selection = this.selection?.kind === 'room' && onSide && found ? { kind: 'wall' as const, floorIndex: this.selection.floorIndex, spaceLine: found.placed.space.line, side: onSide } : this.selection;
    if (selection?.kind !== 'wall' || !found) { this.host.toast('Click a wall first.'); return; }
    const metric = this.host.compiled().document.units === 'm';
    const width = type === 'door' ? (metric ? ' 0.9m' : ' 3ft') : type === 'window' ? (metric ? ' 1.2m' : ' 4ft') : '';
    const result = insertChild(this.host.source(), found.placed.space.statement, `${type} ${selection.side}${width}`);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'opening', floorIndex: selection.floorIndex, line: result.line });
    this.host.toast(`Added a ${type === 'open' ? 'wall opening' : type} on the ${sideName(selection.side)} wall of ${found.placed.space.label}`);
  }

  addItem(keyword: string): void {
    const found = this.selectedSpace();
    if (!found) { this.host.toast('Select a room first.'); return; }
    const entry = CATALOG.find(candidate => candidate.keyword === keyword);
    if (!entry) throw new Error(`Unknown catalog item "${keyword}"`);
    const body = entry.mount === 'wall' ? `${keyword} n at 1ft` : entry.mount === 'ceiling' ? keyword : `${keyword} center`;
    const result = insertItem(this.host.source(), found.placed.space.statement, entry.layer, body);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'item', floorIndex: found.panel.floorIndex, line: result.line });
    this.host.toast(`Added ${entry.name.toLowerCase()} to ${found.placed.space.label}: drag it into place`);
  }

  /** An item dragged from the palette: into the room under the pointer, at that spot (or on its nearest wall). */
  dropNewItem(keyword: string, point: { clientX: number; clientY: number }): void {
    const entry = CATALOG.find(candidate => candidate.keyword === keyword);
    if (!entry) throw new Error(`Unknown catalog item "${keyword}"`);
    const at = this.toSheet(point), found = this.spaceAt(at.x, at.y);
    if (!found) { this.host.toast('Drop it inside a room.'); return; }
    const { panel, placed } = found, units = this.host.compiled().document.units, unit = units === 'm' ? 'm' : 'ft';
    const x = at.x - panel.floorX - placed.clear.x, y = at.y - panel.floorY - placed.clear.y;
    const length = (feet: number): string => formatLength(Math.round(Math.max(0, feet) * 4) / 4, unit);
    const wall = nearestWall(placed.clear, at.x - panel.floorX, at.y - panel.floorY);
    const body = entry.mount === 'wall' ? `${keyword} ${wall.side} at ${length(wall.along)}`
      : entry.onWall ? `${keyword} against ${wall.side} at ${length(wall.along - entry.width / 2)}`
        : entry.mount === 'ceiling' ? `${keyword} at ${length(x)} ${length(y)}`
          : `${keyword} at ${length(x - entry.width / 2)} ${length(y - entry.depth / 2)}`;
    const result = insertItem(this.host.source(), placed.space.statement, entry.layer, body);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'item', floorIndex: panel.floorIndex, line: result.line });
  }

  /** Adds an outdoor feature to the plot: where it was dropped, or wherever it first fits. */
  addSiteFeature(keyword: string, point?: { clientX: number; clientY: number }): void {
    const feature = SITE_FEATURES.find(candidate => candidate.keyword === keyword);
    if (!feature) throw new Error(`Unknown outdoor feature "${keyword}"`);
    const compiled = this.host.compiled(), units = compiled.document.units, unit = units === 'm' ? 'm' : 'ft';
    const plot = compiled.tree.statements.find(statement => keywordSpec(statement.keyword)?.name === 'plot');
    if (!plot) { this.host.toast('Add a plot first'); return; }
    const length = (feet: number): string => formatLength(Math.round(Math.max(0, feet) * 2) / 2, unit);
    let target = plot, body = keyword;
    if (point) {
      const at = this.toSheet(point), panel = this.panels.find(each => at.x >= each.plotX - 2 && at.x <= each.right + 2 && at.y >= each.plotY - 2 && at.y <= each.bottom + 2) ?? this.panels[0];
      if (!panel) return;
      const x = at.x - panel.plotX, y = at.y - panel.plotY;
      if (this.spaceAt(at.x, at.y, panel)) { this.host.toast('Drop it outside the house'); return; }
      // A tree or chair dropped on a lawn or patio stands on it.
      const under = ON_FEATURES.includes(keyword) ? [...compiled.site].reverse().find(placed => FEATURE_HOSTS.has(placed.item.feature.keyword) && x >= placed.rect.x && x <= placed.rect.x + placed.rect.width && y >= placed.rect.y && y <= placed.rect.y + placed.rect.height) : undefined;
      const origin = under ? under.rect : { x: 0, y: 0 };
      if (under) target = under.item.statement;
      body = `${keyword} at ${length(x - origin.x - feature.width / 2)} ${length(y - origin.y - feature.depth / 2)}`;
    }
    const result = insertChild(this.host.source(), target, body);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'line', line: result.line });
    this.host.toast(`Added ${feature.name.toLowerCase()}: drag it, or its edges, to fit`);
  }

  /** Puts a painting, light, TV or shelves on the selected wall. */
  hang(what: 'painting' | 'light' | 'tv' | 'shelving'): void {
    const found = this.selectedSpace();
    if (!found || this.selection?.kind !== 'wall') { this.host.toast('Click a wall first.'); return; }
    const side = this.selection.side;
    const thing = { painting: ['furniture', `painting against ${side}`], light: ['electrical', `sconce ${side}`], tv: ['furniture', `tv style wall against ${side}`], shelving: ['furniture', `shelving against ${side}`] } as const;
    const [layer, body] = thing[what];
    const result = insertItem(this.host.source(), found.placed.space.statement, layer, body);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'item', floorIndex: found.panel.floorIndex, line: result.line });
  }

  rotateSelected(): void {
    const item = this.selectedItem();
    if (item) { const result = rotateItem(this.host.source(), item.placed.item, item.placed.rotation); this.host.commit(result.source, result.line); this.render(); }
  }

  makeRoom(): void {
    const selection = this.selection;
    if (selection?.kind !== 'open') return;
    const panel = this.panelFor(selection.floorIndex), area = panel?.layout.openAreas[selection.index];
    if (!panel || !area) return;
    const result = roomFromOpenArea(this.host.source(), panel.layout.floor.statement, area, panel.layout.spaces.length + 1, this.host.compiled().document.units);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'room', floorIndex: selection.floorIndex, line: result.line });
    this.host.toast('Added a room in that open area: rename it in the text');
  }

  /** Several things picked to arrange together; the first is the one the others are matched to. */
  private picked: Pick[] = [];

  private togglePick(p: { x: number; y: number }, target: Element): void {
    const itemElement = target.closest('[data-item]');
    let pick: Pick | null = null;
    if (itemElement instanceof SVGElement && itemElement.dataset['item']) pick = { kind: 'item', floorIndex: Number(itemElement.dataset['item'].split(':')[0]), line: Number(itemElement.dataset['line']) };
    else { const hit = this.spaceAt(p.x, p.y); if (hit) pick = { kind: 'room', floorIndex: hit.panel.floorIndex, line: hit.placed.space.line }; }
    if (!pick) return;
    // What was already selected by a plain click starts the set.
    const selected = this.selection;
    if (!this.picked.length && selected && (selected.kind === 'room' || selected.kind === 'item')) this.picked = [{ kind: selected.kind, floorIndex: selected.floorIndex, line: selected.line }];
    const first = this.picked[0];
    if (first && first.kind !== pick.kind) { this.host.toast('Pick rooms or furniture, not both'); return; }
    if (first && first.floorIndex !== pick.floorIndex) { this.host.toast('Pick things on one floor'); return; }
    const already = this.picked.findIndex(each => each.line === pick.line);
    if (already >= 0) this.picked.splice(already, 1); else this.picked.push(pick);
    this.selection = null;
    this.activeLine = -1;
    this.host.selectionChanged(null);
    this.render();
  }

  /** The picked things as placed now: their rects (floor coordinates) and what they sit in. */
  private pickedPlaces(): { layout: FloorLayout; rects: Rect[]; spaces: PlacedSpace[]; items: PlacedItem[]; container: Rect | null } | null {
    const first = this.picked[0], layout = first ? this.host.compiled().floors[first.floorIndex] : undefined;
    if (!first || !layout) return null;
    if (first.kind === 'room') {
      const spaces = this.picked.flatMap(pick => layout.spaces.find(placed => placed.space.line === pick.line) ?? []);
      return { layout, rects: spaces, spaces, items: [], container: { x: 0, y: 0, width: layout.floor.width, height: layout.floor.depth } };
    }
    const items = this.picked.flatMap(pick => layout.items.find(placed => placed.item.line === pick.line) ?? []);
    const room = items[0] ? layout.spaces[items[0].spaceIndex] : undefined;
    return { layout, rects: items.map(item => item.rect), spaces: [], items, container: room && items.every(item => item.spaceIndex === items[0]?.spaceIndex) ? room.clear : null };
  }

  private arrangePicked(op: ArrangeOp): void {
    const places = this.pickedPlaces();
    if (!places) return;
    const inContainer = op.startsWith('even') || op.startsWith('centerIn');
    if (inContainer && !places.container) { this.host.toast('Those are in different rooms: pick things in one room'); return; }
    if (op.startsWith('distribute') && places.rects.length < 3) { this.host.toast('Pick three or more to space them apart'); return; }
    const spots = arrange(places.rects, op, places.container ?? places.rects[0] as Rect);
    if (places.spaces.length) this.moveRooms(this.picked[0]?.floorIndex ?? 0, places.layout, places.spaces, spots);
    else this.moveItems(places.items, spots);
  }

  /**
   * Pins rooms at their new places; rooms that would flow elsewhere because of it are pinned where they were.
   * Writing `at` keeps line numbers, and each line is edited once, so the original statements stay valid.
   */
  private moveRooms(floorIndex: number, layout: FloorLayout, rooms: readonly PlacedSpace[], spots: readonly (readonly [number, number])[]): boolean {
    const units = this.host.compiled().document.units, unit = units === 'm' ? 'm' : 'ft';
    const length = (feet: number): string => formatLength(Math.max(0, Math.round(feet * 12) / 12), unit);
    let source = this.host.source();
    const pinned = new Set<number>();
    const pin = (placed: PlacedSpace, spot: readonly [number, number]): void => {
      pinned.add(placed.space.line);
      const [across, down] = fromCorner(placed.space.at?.from ?? 'nw', spot[0] - placed.area.x, spot[1] - placed.area.y, placed, placed.area);
      source = setOption(source, placed.space.statement, 'at', `${length(across)} ${length(down)}`, units).source;
    };
    rooms.forEach((placed, i) => pin(placed, spots[i] ?? [placed.x, placed.y]));
    for (let pass = 0; pass < 3; pass++) {
      const now = new Map(compile(source).floors[floorIndex]?.spaces.map(placed => [placed.space.line, placed]));
      const strayed = layout.spaces.filter(placed => {
        if (placed.space.outside || pinned.has(placed.space.line)) return false;
        const after = now.get(placed.space.line);
        return !after || Math.abs(after.x - placed.x) > 0.1 || Math.abs(after.y - placed.y) > 0.1;
      });
      if (!strayed.length) break;
      for (const placed of strayed) pin(placed, [placed.x, placed.y]);
    }
    return this.commitArranged(source, 'Those rooms would overlap there');
  }

  private moveItems(items: readonly PlacedItem[], spots: readonly (readonly [number, number])[]): void {
    const units = this.host.compiled().document.units, floorIndex = this.picked[0]?.floorIndex ?? 0;
    let source = this.host.source();
    // From the bottom of the text up, so the lines above stay where they are.
    for (const { item, spot } of items.map((item, i) => ({ item, spot: spots[i] ?? [item.rect.x, item.rect.y] })).sort((a, b) => b.item.item.line - a.item.item.line)) {
      const layout = compile(source).floors[floorIndex], now = layout?.items.find(each => each.item.line === item.item.line), room = now ? layout?.spaces[now.spaceIndex] : undefined;
      if (layout && now && room) source = this.dropItem(source, layout, now, room, spot[0], spot[1], units).source;
    }
    this.commitArranged(source, 'That does not fit');
  }

  /** Gives every picked thing the first one's width or height. */
  private matchPicked(dimension: 'width' | 'height'): void {
    const places = this.pickedPlaces();
    if (!places) return;
    const units = this.host.compiled().document.units, unit = units === 'm' ? 'm' : 'ft';
    let source = this.host.source();
    const reference = places.spaces[0], first = places.items[0];
    // One edit per line, none adding lines, so the statements read before editing stay valid.
    if (reference) {
      const value = formatLength(dimension === 'width' ? reference.width : reference.height, unit);
      for (const placed of places.spaces.slice(1)) source = setPositional(source, placed.space.statement, dimension === 'width' ? 0 : 1, value, units).source;
    } else if (first) {
      // Its own width and depth, before any turn.
      for (const placed of places.items.slice(1)) {
        if (placed.item.entry.mount !== 'floor') continue;
        const width = dimension === 'width' ? first.width : placed.width, depth = dimension === 'height' ? first.depth : placed.depth;
        source = setOption(source, placed.item.statement, 'size', `${formatLength(width, unit)} ${formatLength(depth, unit)}`, units).source;
      }
    }
    this.commitArranged(source, 'That does not fit at that size');
  }

  /** Commits unless it breaks the plan; the same things stay picked. */
  private commitArranged(source: string, refusal: string): boolean {
    const errors = (text: string): number => compile(text).diagnostics.filter(d => d.severity === 'error').length;
    if (errors(source) > errors(this.host.source())) { this.host.toast(refusal); this.render(); return false; }
    this.host.commit(source, null);
    this.render();
    // The pressed button was redrawn away; keep the keyboard on the drawing.
    this.svg.focus({ preventScroll: true });
    return true;
  }

  /** Snap resized and drawn rooms to other rooms' sizes and wall lines; Alt turns it off for one drag. */
  snapping = true;
  /** How near (ft) a drag must come to settle: about 10 screen pixels, never more than a foot. */
  private snapReach(): number { return Math.min(1, Math.max(0.25, this.unitsPerPixel() * 10)); }

  /** A line where the drag settled, and why. */
  private showSnap(floorIndex: number, axis: Axis, snap: Snap): void {
    const panel = this.panelFor(floorIndex);
    if (!panel) return;
    const across = axis === 'x', at = (across ? panel.floorX : panel.floorY) + snap.position;
    const [x1, y1, x2, y2] = across ? [at, panel.floorY - 1, at, panel.floorY + panel.layout.floor.depth + 1] : [panel.floorX - 1, at, panel.floorX + panel.layout.floor.width + 1, at];
    const svg = 'http://www.w3.org/2000/svg', group = document.createElementNS(svg, 'g');
    group.setAttribute('class', 'snap-guide');
    const line = document.createElementNS(svg, 'line'), label = document.createElementNS(svg, 'text');
    for (const [name, value] of [['x1', x1], ['y1', y1], ['x2', x2], ['y2', y2]] as const) line.setAttribute(name, String(value));
    const size = Math.max(0.5, this.unitsPerPixel() * 12);
    label.setAttribute('x', String(across ? at + size * 0.4 : panel.floorX));
    label.setAttribute('y', String(across ? panel.floorY - 1.2 : at - size * 0.4));
    label.setAttribute('font-size', String(size));
    label.textContent = snap.label;
    group.append(line, label);
    this.svg.append(group);
  }
  private clearSnap(): void { for (const guide of this.svg.querySelectorAll('.snap-guide')) guide.remove(); }

  private drawing = false;
  /** While on, a drag on a floor draws a new room there. */
  setDrawing(on: boolean): void {
    this.drawing = on;
    this.svg.classList.toggle('drawing', on);
    this.onDrawingChange(on);
  }
  get isDrawing(): boolean { return this.drawing; }
  onDrawingChange: (on: boolean) => void = () => undefined;

  private panelAt(x: number, y: number): Panel | undefined {
    return this.panels.find(panel => x >= panel.floorX && x <= panel.floorX + panel.layout.floor.width && y >= panel.floorY && y <= panel.floorY + panel.layout.floor.depth);
  }

  private drawRoom(panel: Panel, rect: Rect): void {
    if (rect.width < 3 || rect.height < 3) { this.host.toast('Drag out a room at least 3′ × 3′'); return; }
    const compiled = this.host.compiled(), layout = panel.layout;
    const taken = layout.spaces.find(placed => !placed.space.outside && standsAlone(placed) && placed.x < rect.x + rect.width - 0.05 && rect.x < placed.x + placed.width - 0.05 && placed.y < rect.y + rect.height - 0.05 && rect.y < placed.y + placed.height - 0.05);
    if (taken) { this.host.toast(`That overlaps ${taken.space.label}: draw in a free area`); return; }
    const result = roomFromOpenArea(this.host.source(), layout.floor.statement, rect, layout.spaces.length + 1, compiled.document.units);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'room', floorIndex: panel.floorIndex, line: result.line });
    this.setDrawing(false);
    this.host.toast('Room drawn: name it in the panel');
  }

  /** Moves the wall on one side of a room by delta feet (a drag in 3D). */
  moveRoomWall(floorIndex: number, line: number, side: Side, delta: number): void {
    const compiled = this.host.compiled(), layout = compiled.floors[floorIndex], placed = layout?.spaces.find(each => each.space.line === line);
    if (!layout || !placed) return;
    const axis = side === 'w' || side === 'e' ? 'x' : 'y';
    const position = side === 'w' ? placed.x : side === 'e' ? placed.x + placed.width : side === 'n' ? placed.y : placed.y + placed.height;
    const along = axis === 'x' ? placed.y + placed.height / 2 : placed.x + placed.width / 2;
    const wall = wallLineAt(layout, axis, position, along);
    const snap = this.snapping ? snapWall(layout, compiled.floors, axis, position, position + delta, compiled.document.units, 0.75) : null;
    const edits = wall ? moveWallEdits(layout, wall, snap ? snap.position - position : delta, compiled.document.units, !!snap) : null;
    if (!edits) { this.host.toast('That wall cannot move: it is the outside of the floor, or a fixed size'); return; }
    this.host.commit(applyEdits(this.host.source(), edits), line);
    this.select({ kind: 'wall', floorIndex, spaceLine: line, side });
    if (snap) this.host.toast(`Snapped: ${snap.label}`);
  }

  /** Pins a group where it was let go; rooms outside it that would reflow are pinned where they were. */
  private moveGroup(floorIndex: number, layout: FloorLayout, group: PlacedGroup, spot: readonly [number, number]): void {
    const units = this.host.compiled().document.units, unit = units === 'm' ? 'm' : 'ft';
    const length = (feet: number): string => formatLength(Math.max(0, Math.round(feet * 12) / 12), unit);
    const own = new Set(roomsOf(group.block));
    const written = (corner: Corner, x: number, y: number, size: Rect, area: Rect): string => fromCorner(corner, x - area.x, y - area.y, size, area).map(length).join(' ');
    let source = setOption(this.host.source(), group.block.statement, 'at', written(group.block.at?.from ?? 'nw', spot[0], spot[1], group.rect, group.area), units).source;
    const now = new Map(compile(source).floors[floorIndex]?.spaces.map(placed => [placed.space.line, placed]));
    for (const placed of layout.spaces.filter(standsAlone)) {
      const after = now.get(placed.space.line);
      if (own.has(placed.space) || placed.space.outside || (after && Math.abs(after.x - placed.x) < 0.1 && Math.abs(after.y - placed.y) < 0.1)) continue;
      source = setOption(source, placed.space.statement, 'at', written(placed.space.at?.from ?? 'nw', placed.x, placed.y, placed, placed.area), units).source;
    }
    this.commitArranged(source, 'The group would overlap there');
  }

  private selectedGroup(): { floorIndex: number; layout: FloorLayout; group: PlacedGroup } | null {
    const selection = this.selection;
    if (selection?.kind !== 'group') return null;
    const layout = this.host.compiled().floors[selection.floorIndex], group = layout?.groups.find(each => each.block.line === selection.line);
    return layout && group ? { floorIndex: selection.floorIndex, layout, group } : null;
  }

  /** A new group in the first open area of the selected floor (or the first floor with space). */
  addGroup(): void {
    const compiled = this.host.compiled(), selected = this.selection && 'floorIndex' in this.selection ? this.selection.floorIndex : null;
    const spots = compiled.floors.map(nextGroupRect);
    const floorIndex = selected !== null && spots[selected] ? selected : spots.findIndex(spot => spot !== null);
    const layout = compiled.floors[floorIndex], spot = spots[floorIndex];
    if (!layout || !spot) { this.host.toast('No free space for a group: shrink a room, or enlarge the floor'); return; }
    const result = addGroup(this.host.source(), layout.floor.statement, spot, layout.groups.length + 1, layout.spaces.length + 1, compiled.document.units);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'group', floorIndex, line: result.line ?? -1 });
    this.host.toast('Added a group: Room inside puts more rooms in it and they share it');
  }

  addRoomToSelectedGroup(): void {
    const found = this.selectedGroup();
    if (!found) return;
    const result = addRoomToGroup(this.host.source(), found.layout, found.group, found.layout.spaces.length + 1);
    if (!result) { this.host.toast('No space left in the group: make it bigger (Width or Depth in the panel)'); return; }
    const errors = compile(result.source).diagnostics.filter(d => d.severity === 'error').length;
    if (errors > this.host.compiled().diagnostics.filter(d => d.severity === 'error').length) { this.host.toast('The group is full: enlarge it, or let its rooms fill'); return; }
    this.host.commit(result.source, result.line);
    this.select({ kind: 'group', floorIndex: found.floorIndex, line: found.group.block.line });
  }

  ungroupSelected(): void {
    const found = this.selectedGroup();
    if (!found) return;
    const result = ungroup(this.host.source(), found.floorIndex, found.group.block.line);
    this.host.commit(result.source, null);
    this.select(null);
    this.host.toast('Ungrouped: the rooms stay where they were');
  }

  private groupPicked(): void {
    const floorIndex = this.picked[0]?.floorIndex ?? 0, layout = this.host.compiled().floors[floorIndex];
    try {
      const result = groupRooms(this.host.source(), floorIndex, this.picked.map(pick => pick.line), `Group ${(layout?.groups.length ?? 0) + 1}`);
      this.picked = [];
      this.host.commit(result.source, result.line);
      this.select({ kind: 'group', floorIndex, line: result.line ?? -1 });
    } catch (error) {
      this.host.toast(error instanceof Error ? error.message : String(error));
    }
  }

  /** Adds a room of a kind: in the first open area it fits at its size, else after the last room, smaller. */
  addPreset(preset: { readonly label: string; readonly keyword: string; readonly width: number; readonly depth: number }): void {
    const compiled = this.host.compiled(), selected = this.selection && 'floorIndex' in this.selection ? this.selection.floorIndex : null;
    const spotOn = (layout: FloorLayout): Rect | null => {
      const roomy = [...layout.openAreas].sort((a, b) => a.y - b.y || a.x - b.x).find(area => area.width >= preset.width - 0.01 && area.height >= preset.depth - 0.01);
      if (roomy) return { x: roomy.x, y: roomy.y, width: preset.width, height: preset.depth };
      const next = nextRoomRect(layout);
      return next ? { ...next, width: Math.min(next.width, preset.width), height: Math.min(next.height, preset.depth) } : null;
    };
    const spots = compiled.floors.map(spotOn);
    const floorIndex = selected !== null && spots[selected] ? selected : spots.findIndex(spot => spot !== null);
    const layout = compiled.floors[floorIndex], spot = spots[floorIndex];
    if (!layout || !spot) { this.host.toast('No free space on a floor: shrink a room, or enlarge the floor'); return; }
    // "Bedroom", then "Bedroom 2".
    const same = layout.spaces.filter(placed => placed.space.label === preset.label || placed.space.label.startsWith(`${preset.label} `)).length;
    const label = same ? `${preset.label} ${same + 1}` : preset.label;
    const result = roomFromOpenArea(this.host.source(), layout.floor.statement, spot, layout.spaces.length + 1, compiled.document.units, { keyword: preset.keyword, label });
    this.host.commit(result.source, result.line);
    this.select({ kind: 'room', floorIndex, line: result.line });
    this.host.toast(`Added ${label} on ${layout.floor.label}`);
  }

  /** The room things would go into: the selected room, or the room of the selected wall, door or item. */
  targetRoom(): PlacedSpace | null {
    const selection = this.selection;
    if (!selection) return null;
    if (selection.kind === 'room' || selection.kind === 'wall') return this.selectedSpace()?.placed ?? null;
    if (selection.kind !== 'opening' && selection.kind !== 'item') return null;
    const layout = this.host.compiled().floors[selection.floorIndex];
    const index = selection.kind === 'item' ? layout?.items.find(each => each.item.line === selection.line)?.spaceIndex : layout?.openings.find(each => each.opening.line === selection.line)?.spaceIndex;
    return index === undefined ? null : layout?.spaces[index] ?? null;
  }

  /** From the add panel: on the selected wall, else on an outside wall of the room in hand. */
  addOpeningHere(type: 'window' | 'door' | 'open'): void {
    if (this.selection?.kind === 'wall') { this.addOpening(type); return; }
    const room = this.targetRoom(), floorIndex = this.selection && 'floorIndex' in this.selection ? this.selection.floorIndex : null;
    if (!room || floorIndex === null) { this.host.toast('Select a room or a wall first.'); return; }
    const side = (['s', 'n', 'e', 'w'] as const).find(each => room.exterior[each]) ?? 's';
    this.select({ kind: 'room', floorIndex, line: room.space.line });
    this.addOpening(type, side);
  }

  /** Puts an item in the room in hand (selecting it first when a door or item is selected). */
  addItemHere(keyword: string): void {
    const room = this.targetRoom(), floorIndex = this.selection && 'floorIndex' in this.selection ? this.selection.floorIndex : null;
    if (room && floorIndex !== null && this.selection?.kind !== 'room' && this.selection?.kind !== 'wall') this.select({ kind: 'room', floorIndex, line: room.space.line });
    this.addItem(keyword);
  }

  /** Moves a car by a distance in feet (a drag in 3D), staying on its driveway or bay. */
  private moveCarBy(line: number, dx: number, dy: number): void {
    const compiled = this.host.compiled(), host = compiled.site.find(feature => feature.items.some(car => car.item.line === line));
    const car = host?.items.find(each => each.item.line === line);
    if (!host || !car) return;
    const x = clamp(car.rect.x + dx - host.rect.x, 0, Math.max(0, host.rect.width - car.rect.width));
    const y = clamp(car.rect.y + dy - host.rect.y, 0, Math.max(0, host.rect.height - car.rect.height));
    const result = placeItem(this.host.source(), car.item, x, y, compiled.document.units, { item: car.rect, area: host.rect });
    this.host.commit(result.source, result.line);
    this.select({ kind: 'line', line: result.line });
  }

  /** Moves an item by a distance in feet (a drag in 3D). A floor of -1 is a car outside. */
  moveItemBy(floorIndex: number, line: number, dx: number, dy: number, constrain = false): void {
    if (floorIndex < 0) { this.moveCarBy(line, dx, dy); return; }
    const compiled = this.host.compiled(), layout = compiled.floors[floorIndex];
    const placed = layout?.items.find(each => each.item.line === line);
    const aim = layout && placed ? this.aim(layout, placed, dx, dy, constrain) : null;
    if (!layout || !placed || !aim) return;
    const result = this.dropItem(this.host.source(), layout, placed, aim.room, aim.left, aim.top, compiled.document.units, aim.keepWall);
    this.host.commit(result.source, result.line);
    this.select({ kind: 'item', floorIndex, line: result.line });
  }

  removeSelected(): void {
    if (this.selection?.kind === 'site') {
      const placed = this.host.compiled().site[this.selection.index];
      if (!placed) return;
      this.host.commit(removeBlock(this.host.source(), placed.item.statement), null);
      this.select(null);
      this.host.toast(`Removed ${placed.item.label} · Ctrl+Z brings it back`);
      return;
    }
    const found = this.selectedGroup();
    if (found) {
      this.host.commit(removeBlock(this.host.source(), found.group.block.statement), null);
      this.select(null);
      this.host.toast(`Removed ${found.group.block.label} and its rooms · Ctrl+Z brings it back`);
      return;
    }
    const opening = this.selectedOpening(), item = this.selectedItem(), space = this.selection?.kind === 'room' ? this.selectedSpace() : null;
    const statement = opening?.placed.opening.statement ?? item?.placed.item.statement ?? space?.placed.space.statement;
    if (!statement) return;
    const name = opening ? opening.placed.opening.type : item ? item.placed.item.label : space?.placed.space.label ?? '';
    this.host.commit(removeBlock(this.host.source(), statement), null);
    this.select(null);
    this.host.toast(`Removed ${name} · Ctrl+Z brings it back`);
  }

  /** Moves the selection one step with an arrow key. */
  nudge(dx: number, dy: number, big: boolean): void {
    const units = this.host.compiled().document.units, step = nudgeStep(units === 'm' ? 'm' : 'ft', big);
    const source = this.host.source(), current = this.selection;
    if (current?.kind === 'room') {
      const found = this.selectedSpace();
      if (found && !standsAlone(found.placed)) { this.host.toast('A room under a stair stays where the steps are high enough'); return; }
      if (found && this.moveRooms(found.panel.floorIndex, found.panel.layout, [found.placed], [[found.placed.x + dx * step, found.placed.y + dy * step]])) this.select(current);
      return;
    }
    if (current?.kind === 'site') {
      const placed = this.host.compiled().site[current.index];
      if (!placed) return;
      this.host.commit(setSiteBox(source, placed.item, { ...placed.rect, x: placed.rect.x + dx * step, y: placed.rect.y + dy * step }, units, placed.area).source, placed.item.line);
      this.render();
      return;
    }
    if (current?.kind === 'line') { this.moveCarBy(current.line, dx * step, dy * step); return; }
    const opening = this.selectedOpening();
    if (opening) {
      const delta = (opening.placed.band.horizontal ? dx : dy) * step;
      if (delta) this.host.commit(applyEdits(source, [slideOpeningEdit(opening.placed, opening.placed.at + delta, units)]), opening.placed.opening.line);
      this.render();
      return;
    }
    const item = this.selectedItem();
    if (item) {
      const layout = item.panel.layout, room = layout.spaces[item.placed.spaceIndex];
      if (!room) return;
      // What hangs stays on its wall under the arrows; the rest moves any way.
      const keepWall = hangsOnWall(item.placed.item) || SITS_ON_TOP.has(item.placed.item.entry.keyword);
      const result = this.dropItem(source, layout, item.placed, room, item.placed.rect.x + dx * step, item.placed.rect.y + dy * step, units, keepWall);
      this.host.commit(result.source, result.line);
      this.select({ kind: 'item', floorIndex: item.panel.floorIndex, line: result.line });
      return;
    }
    const selection = this.selection, space = this.selectedSpace();
    if (selection?.kind === 'wall' && space) {
      const band = wallBand(space.placed, selection.side, space.panel.layout.floor);
      const axis = band.horizontal ? 'y' : 'x';
      const delta = (axis === 'x' ? dx : dy) * step;
      if (!delta) return;
      const wallLine = wallLineAt(space.panel.layout, axis, band.line, (band.start + band.end) / 2);
      const edits = wallLine ? moveWallEdits(space.panel.layout, wallLine, delta, units) : null;
      if (!edits) { this.host.toast('Nothing to resize here: the rooms on this wall have no fixed size.'); return; }
      this.host.commit(applyEdits(source, edits), space.placed.space.line);
      this.render();
    }
  }

  private onKey(event: KeyboardEvent): void {
    const key = event.key, lower = key.toLowerCase();
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const arrow = arrows[key];
    if (arrow && event.altKey && this.selection?.kind === 'room') {
      event.preventDefault();
      const space = this.selectedSpace();
      if (!space) return;
      const result = moveSibling(this.host.source(), this.host.compiled().tree.statements, space.placed.space.statement, arrow[0] + arrow[1] < 0 ? -1 : 1);
      if (!result) { this.host.toast('Already at the end of its row or col.'); return; }
      this.host.commit(result.source, result.line);
      this.select({ kind: 'room', floorIndex: space.panel.floorIndex, line: result.line });
      return;
    }
    if (arrow && this.selection) { event.preventDefault(); this.nudge(arrow[0], arrow[1], event.shiftKey); return; }
    if (arrow) { event.preventDefault(); this.pan(arrow[0], arrow[1], event.shiftKey); return; }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.selection?.kind === 'wall' && (lower === 'w' || lower === 'd' || lower === 'o')) { event.preventDefault(); this.addOpening(lower === 'w' ? 'window' : lower === 'd' ? 'door' : 'open'); return; }
    if ((key === '[' || key === ']') && (this.selection?.kind === 'wall' || this.selection?.kind === 'room')) {
      event.preventDefault();
      const space = this.selectedSpace();
      if (!space) return;
      const current = this.selection.kind === 'wall' ? SIDES.indexOf(this.selection.side) : -1;
      const side = SIDES[(current + (key === ']' ? 1 : 3) + 4) % 4] ?? 'n';
      this.select({ kind: 'wall', floorIndex: space.panel.floorIndex, spaceLine: space.placed.space.line, side });
      return;
    }
    if (lower === 'r' && this.selection?.kind === 'item') {
      const item = this.selectedItem();
      if (item) { const result = rotateItem(this.host.source(), item.placed.item, item.placed.rotation); this.host.commit(result.source, result.line); this.render(); }
      return;
    }
    if (key === 'Enter' && this.selection?.kind === 'open') { event.preventDefault(); this.makeRoom(); return; }
    if (key === 'Delete' || key === 'Backspace') { event.preventDefault(); this.removeSelected(); return; }
    if (key === 'Escape') { if (this.drawing) this.setDrawing(false); else if (this.picked.length) { this.picked = []; this.render(); } else this.select(null); return; }
    if (lower === 'f') this.fit();
    else if (key === '+' || key === '=') this.zoom(1 / 1.25);
    else if (key === '-') this.zoom(1.25);
  }

  // ------------------------------------------------------------------ context bar

  private renderBar(): void {
    if (this.picked.length > 1) { this.bar.innerHTML = arrangeBar(this.picked); return; }
    const units = this.host.compiled().document.units, dim = (feet: number): string => formatDimension(feet, units);
    const escape = (text: string): string => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
    const addMenu = `<label class="add-item"><span class="visually-hidden">Add to room</span><select data-add-item aria-label="Add furniture or a fixture to this room"><option value="">＋ Add to room…</option>${(['furniture', 'fixtures', 'electrical'] as const).map(layer => `<optgroup label="${layer[0]?.toUpperCase()}${layer.slice(1)}">${CATALOG.filter(e => e.layer === layer).map(e => `<option value="${e.keyword}">${escape(e.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
    const selection = this.selection;
    const space = this.selectedSpace(), opening = this.selectedOpening(), item = this.selectedItem();
    if (selection?.kind === 'wall' && space) {
      const band = wallBand(space.placed, selection.side, space.panel.layout.floor);
      this.bar.innerHTML = `<span class="what">${escape(space.placed.space.label)} · ${sideName(selection.side)} wall</span><span class="hint">${band.exterior ? 'exterior' : 'partition'} · <kbd>[</kbd> <kbd>]</kbd> next wall · arrows move it</span><span class="spacer"></span>
        <button type="button" class="tool" data-act="window" title="Add a window (W)">▭ Window <kbd>W</kbd></button><button type="button" class="tool" data-act="door" title="Add a door (D)">◜ Door <kbd>D</kbd></button><button type="button" class="tool" data-act="open" title="Remove this wall (O)">┆ Opening <kbd>O</kbd></button>`;
    } else if (selection?.kind === 'site') {
      const placed = this.host.compiled().site[selection.index];
      this.bar.innerHTML = placed
        ? `<span class="what">${escape(placed.item.label)}</span><span class="hint">${dim(placed.rect.width)} × ${dim(placed.rect.height)} · drag to move, drag an edge to resize · it stays out of buildings</span><span class="spacer"></span><button type="button" class="icon-btn" data-act="remove" title="Remove (Del)" aria-label="Remove">🗑</button>`
        : '';
    } else if (selection?.kind === 'open') {
      const area = this.panelFor(selection.floorIndex)?.layout.openAreas[selection.index];
      this.bar.innerHTML = area
        ? `<span class="what">Open area</span><span class="hint">${dim(area.width)} × ${dim(area.height)} · ${formatArea(area.width * area.height, units)} · left over by the rooms; resize them and it follows</span><span class="spacer"></span><button type="button" class="tool" data-act="make-room" title="Turn this open area into a room (Enter)">＋ Make it a room</button>`
        : '';
    } else if (selection?.kind === 'group') {
      const found = this.selectedGroup();
      this.bar.innerHTML = found
        ? `<span class="what">▦ ${escape(found.group.block.label)}</span><span class="hint">${dim(found.group.rect.width)} × ${dim(found.group.rect.height)} · ${roomsOf(found.group.block).length} rooms · no walls of its own · drag its name to move it</span><span class="spacer"></span><button type="button" class="tool" data-act="room-in-group">＋ Room inside</button><button type="button" class="tool" data-act="ungroup">Ungroup</button><button type="button" class="icon-btn" data-act="remove" title="Remove the group and its rooms (Del)" aria-label="Remove group">🗑</button>`
        : '';
    } else if (selection?.kind === 'room' && space) {
      const clear = space.placed.clear;
      this.bar.innerHTML = `<span class="what">${escape(space.placed.space.label)}</span><span class="hint">${dim(clear.width)} × ${dim(clear.height)} · ${formatArea(clear.width * clear.height, units)} · drag to move, or onto a room to swap · <kbd>Alt</kbd>+arrows reorder</span><span class="spacer"></span>${addMenu}<button type="button" class="icon-btn" data-act="remove" title="Remove room (Del)" aria-label="Remove room">🗑</button>`;
    } else if (opening) {
      const placed = opening.placed;
      this.bar.innerHTML = `<span class="what">${placed.opening.type === 'open' ? 'Opening' : placed.opening.type === 'door' ? 'Door' : 'Window'}</span><span class="hint">${dim(placed.width)} on the ${sideName(placed.band.side)} wall, ${dim(placed.at)} from the corner · drag along or onto another wall</span><span class="spacer"></span><button type="button" class="icon-btn" data-act="remove" title="Remove (Del)" aria-label="Remove">🗑</button>`;
    } else if (item) {
      const placed = item.placed;
      this.bar.innerHTML = `<span class="what">${escape(placed.item.label)}</span><span class="hint">${dim(placed.width)} × ${dim(placed.depth)} · drag to move, into another room too · arrows nudge</span><span class="spacer"></span>${placed.item.entry.mount === 'floor' ? '<button type="button" class="icon-btn" data-act="rotate" title="Rotate 90° (R)" aria-label="Rotate">↻</button>' : ''}<button type="button" class="icon-btn" data-act="remove" title="Remove (Del)" aria-label="Remove">🗑</button>`;
    } else {
      this.bar.innerHTML = '<span class="hint">Double-click to select, then drag or use the arrows · Shift-drag slides along a wall · Ctrl-click several · Space+drag or arrows to pan</span>';
    }
  }

  private onBarClick(event: Event): void {
    const button = event.target instanceof Element ? event.target.closest('[data-act],[data-arrange]') : null;
    if (!(button instanceof HTMLElement)) return;
    const action = button.dataset['act'];
    const op = button.dataset['arrange'] ?? '';
    if ((ARRANGE_OPS as readonly string[]).includes(op)) { this.arrangePicked(op as ArrangeOp); return; }
    if (action === 'same-width' || action === 'same-height') { this.matchPicked(action === 'same-width' ? 'width' : 'height'); return; }
    if (action === 'group') { this.groupPicked(); return; }
    if (action === 'room-in-group') { this.addRoomToSelectedGroup(); return; }
    if (action === 'ungroup') { this.ungroupSelected(); return; }
    if (action === 'unpick') { this.picked = []; this.render(); return; }
    if (action === 'window' || action === 'door' || action === 'open') this.addOpening(action);
    else if (action === 'remove') this.removeSelected();
    else if (action === 'make-room') this.makeRoom();
    else if (action === 'rotate') {
      const item = this.selectedItem();
      if (item) { const result = rotateItem(this.host.source(), item.placed.item, item.placed.rotation); this.host.commit(result.source, result.line); this.render(); }
    }
  }
  private onBarChange(event: Event): void {
    const select = event.target;
    if (select instanceof HTMLSelectElement && select.dataset['addItem'] !== undefined && select.value) this.addItem(select.value);
  }
}

function wallSelectionOrNull(wall: { floorIndex: number; spaceIndex: number; side: Side } | null): { wall: { floorIndex: number; spaceIndex: number; side: Side } } | null {
  return wall ? { wall } : null;
}
