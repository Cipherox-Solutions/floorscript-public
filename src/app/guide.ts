/**
 * Starting a new house step by step, with the mouse: the lot, then the building and its floors, then rooms.
 * Each step writes the plan text, so the drawing grows as you go and everything can be changed afterwards.
 */
import { compile } from '../engine/compile.ts';
import { insertChild, statementAt, type EditResult } from '../engine/edits.ts';
import type { FloorLayout, PlacedSpace } from '../engine/layout.ts';
import { parseSource } from '../engine/parse.ts';
import { GROUND_MATERIALS } from '../engine/schema.ts';
import type { Side } from '../engine/model.ts';
import { formatArea, formatLength } from '../engine/units.ts';

export interface GuideHost {
  source(): string;
  commit(next: string, caretLine: number | null): void;
  toast(message: string): void;
  /** The guide is over: back to the normal panel. */
  done(): void;
}

interface RoomType { readonly label: string; readonly width: number; readonly depth: number; readonly window: 'large' | 'small' | null; readonly keyword?: 'stair' | 'balcony' }
const ROOMS: readonly RoomType[] = [
  { label: 'Living', width: 16, depth: 14, window: 'large' }, { label: 'Kitchen', width: 12, depth: 12, window: 'large' },
  { label: 'Dining', width: 12, depth: 10, window: 'large' }, { label: 'Bedroom', width: 12, depth: 12, window: 'large' },
  { label: 'Bathroom', width: 8, depth: 6, window: 'small' }, { label: 'Study', width: 10, depth: 9, window: 'large' },
  { label: 'Laundry', width: 7, depth: 6, window: 'small' }, { label: 'Hall', width: 6, depth: 10, window: null },
  { label: 'Stair', width: 8, depth: 14, window: null, keyword: 'stair' }, { label: 'Balcony', width: 10, depth: 5, window: null, keyword: 'balcony' },
];
const FLOOR_NAMES = ['Ground', 'First', 'Second', 'Third'];
const SIDE_WORD: Readonly<Record<Side, string>> = { n: 'north', e: 'east', s: 'south', w: 'west' };

const feet = (value: number): string => formatLength(value, 'ft');

export class Guide {
  private readonly panel: HTMLElement;
  private readonly host: GuideHost;
  private step: 1 | 2 | 3 = 1;
  private floor = 0;
  private lot = { width: 50, depth: 70, setback: 5, ground: 'grass' };

  constructor(panel: HTMLElement, host: GuideHost) {
    this.panel = panel;
    this.host = host;
    panel.addEventListener('click', event => this.onClick(event));
    panel.addEventListener('submit', event => { event.preventDefault(); this.onSubmit(event.target as HTMLFormElement); });
  }

  get active(): boolean { return !this.panel.hidden; }

  start(): void {
    this.step = 1;
    this.floor = 0;
    this.panel.hidden = false;
    // A blank sheet: the drawing shows the lot as soon as its size is confirmed.
    this.host.commit(`plot ${feet(this.lot.width)} ${feet(this.lot.depth)}\n  . setback ${feet(this.lot.setback)}\n`, 0);
    this.render();
  }

  close(): void {
    this.panel.hidden = true;
    this.host.done();
  }

  private floors(): readonly FloorLayout[] { return compile(this.host.source()).floors; }

  render(): void {
    if (this.panel.hidden) return;
    const steps = ['Lot', 'Building', 'Rooms'].map((name, i) => `<li class="${i + 1 === this.step ? 'current' : i + 1 < this.step ? 'done' : ''}"><span>${i + 1}</span>${name}</li>`).join('');
    const number = (name: string, label: string, value: number, min: number, max: number): string =>
      `<div class="field-row"><label for="guide-${name}">${label}</label><input type="number" id="guide-${name}" name="${name}" value="${value}" min="${min}" max="${max}" step="1" required></div>`;
    const select = (name: string, label: string, values: readonly string[], current: string): string =>
      `<div class="field-row"><label for="guide-${name}">${label}</label><select id="guide-${name}" name="${name}">${values.map(value => `<option${value === current ? ' selected' : ''}>${value}</option>`).join('')}</select></div>`;
    let body = '';
    if (this.step === 1) {
      body = `<h2>How big is your lot?</h2><p class="inspect-hint">Feet. The setback is the strip kept free around it.</p>
        <form data-form="lot">${number('width', 'Width', this.lot.width, 16, 500)}${number('depth', 'Depth', this.lot.depth, 16, 500)}${number('setback', 'Setback', this.lot.setback, 0, 60)}${select('ground', 'Ground', GROUND_MATERIALS, this.lot.ground)}
        <div class="button-row end"><button type="submit" class="primary">Next: building</button></div></form>`;
    } else if (this.step === 2) {
      const width = Math.min(40, this.lot.width - 2 * this.lot.setback), depth = Math.min(36, this.lot.depth - 2 * this.lot.setback);
      body = `<h2>Your building</h2><p class="inspect-hint">Its outer size and how many floors. Every floor can be changed later.</p>
        <form data-form="building"><div class="field-row"><label for="guide-name">Name</label><input id="guide-name" name="name" value="Home" required></div>
        ${number('width', 'Width', width, 8, this.lot.width)}${number('depth', 'Depth', depth, 8, this.lot.depth)}${select('floors', 'Floors', ['1', '2', '3', '4'], '2')}${select('roof', 'Roof', ['flat', 'gable', 'hip'], 'flat')}
        <div class="button-row end"><button type="submit" class="primary">Next: rooms</button></div></form>`;
    } else {
      const floors = this.floors(), layout = floors[this.floor];
      const free = layout ? layout.openAreas.reduce((sum, area) => sum + area.width * area.height, 0) : 0;
      body = `<h2>Add rooms</h2><div class="guide-floors" role="tablist">${floors.map((each, i) => `<button type="button" role="tab" data-floor="${i}" aria-selected="${i === this.floor}">${each.floor.label}</button>`).join('')}</div>
        <p class="inspect-hint">${formatArea(free, 'ft')} free on this floor. Rooms fill it from the top-left; drag walls on the plan to resize, or drag a room to move it (onto another to swap).</p>
        <div class="palette-grid">${ROOMS.map((room, i) => `<button type="button" class="palette-item" data-room="${i}">＋ ${room.label}</button>`).join('')}<button type="button" class="palette-item" data-act="rest">＋ Fill the rest</button></div>
        ${this.floor === 0 ? '<div class="button-row"><button type="button" class="tool" data-act="front-door">🚪 Front door</button></div>' : ''}
        <ul class="guide-rooms">${(layout?.spaces ?? []).map(placed => `<li><span>${placed.space.label}</span><button type="button" class="icon-btn" data-remove="${placed.space.line}" aria-label="Remove ${placed.space.label}" title="Remove">✕</button></li>`).join('')}</ul>
        <div class="button-row end"><button type="button" class="primary" data-act="finish">Finish</button></div>`;
    }
    this.panel.innerHTML = `<ol class="guide-steps">${steps}</ol>${body}<button type="button" class="text-btn" data-act="leave">Leave the guide</button>`;
  }

  private onSubmit(form: HTMLFormElement): void {
    const data = new FormData(form), value = (name: string): string => String(data.get(name) ?? ''), num = (name: string): number => Number(data.get(name));
    if (form.dataset['form'] === 'lot') {
      this.lot = { width: num('width'), depth: num('depth'), setback: num('setback'), ground: value('ground') };
      this.host.commit(`plot ${feet(this.lot.width)} ${feet(this.lot.depth)}\n  . setback ${feet(this.lot.setback)}\n  . ground ${this.lot.ground}\n`, 0);
      this.step = 2;
    } else {
      const width = num('width'), depth = num('depth'), count = num('floors');
      const roof = value('roof') === 'flat' ? 'roof flat parapet 3ft' : `roof ${value('roof')} pitch 6/12`;
      const floors = Array.from({ length: count }, (_, i) => `    floor "${FLOOR_NAMES[i]}" ${feet(width)} ${feet(depth)}`);
      const source = `${this.host.source().replace(/\n*$/, '')}\n  building "${value('name').replace(/"/g, "'")}"\n    ${roof}\n${floors.join('\n')}\n`;
      this.host.commit(source, null);
      this.floor = 0;
      this.step = 3;
    }
    this.render();
  }

  private onClick(event: Event): void {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-room],[data-floor],[data-act],[data-remove]') : null;
    if (!target) return;
    const { room, floor, act, remove } = target.dataset;
    if (room !== undefined) { const type = ROOMS[Number(room)]; if (type) this.addRoom(type); }
    else if (floor !== undefined) this.floor = Number(floor);
    else if (remove !== undefined) {
      const statement = statementAt(parseSource(this.host.source()).statements, Number(remove));
      if (statement) {
        const lines = this.host.source().split('\n');
        lines.splice(statement.line, statement.lastLine - statement.line + 1);
        this.host.commit(lines.join('\n'), null);
      }
    } else if (act === 'rest') this.fillRest();
    else if (act === 'front-door') this.frontDoor();
    else if (act === 'finish' || act === 'leave') { this.close(); if (act === 'finish') this.host.toast('Your plan is ready: click any part to change it'); return; }
    this.render();
  }

  /** A room name not used yet: Bedroom, Bedroom 2, … */
  private nameFor(label: string): string {
    const used = new Set(this.floors().flatMap(layout => layout.spaces.map(placed => placed.space.label)));
    let name = label;
    for (let n = 2; used.has(name); n++) name = `${label} ${n}`;
    return name;
  }

  /** Writes a room on the current floor if it fits there; returns where it landed. */
  private tryRoom(body: string): { result: EditResult; placed: PlacedSpace } | null {
    const statement = this.floors()[this.floor]?.floor.statement;
    if (!statement) return null;
    const result = insertChild(this.host.source(), statement, body);
    const compiled = compile(result.source);
    const placed = compiled.floors[this.floor]?.spaces.find(each => each.space.line === result.line);
    const failed = compiled.diagnostics.some(d => d.severity === 'error' && d.line === result.line);
    return placed && !failed ? { result, placed } : null;
  }

  private addRoom(type: RoomType): void {
    const keyword = type.keyword ?? 'space', name = this.nameFor(type.label);
    const sized = (w: number, d: number): string => `${keyword} "${name}" ${feet(w)} ${feet(d)}`;
    // As usual, turned, or squeezed into the free space that is left.
    const largest = [...(this.floors()[this.floor]?.openAreas ?? [])].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const found = this.tryRoom(sized(type.width, type.depth)) ?? this.tryRoom(sized(type.depth, type.width))
      ?? (largest && largest.width >= 5 && largest.height >= 5 ? this.tryRoom(sized(Math.min(type.width, largest.width), Math.min(type.depth, largest.height))) : null);
    if (!found) { this.host.toast(`No space left for a ${type.label.toLowerCase()} on this floor: remove a room or make the building bigger`); return; }
    let source = found.result.source;
    const statement = statementAt(parseSource(source).statements, found.result.line);
    if (statement && type.window) {
      const { placed } = found, side = (['n', 's', 'e', 'w'] as const).find(each => placed.exterior[each] && (each === 'n' || each === 's' ? placed.clear.width : placed.clear.height) >= 5);
      if (side) source = insertChild(source, statement, type.window === 'large' ? `window ${side} 4ft` : `window ${side} 2ft sill 4ft height 2ft`).source;
    }
    // A stair needs its opening in the floor above, in the same place.
    const above = this.floors()[this.floor + 1];
    if (type.keyword === 'stair' && above) {
      const current = compile(source), upper = current.floors[this.floor + 1]?.floor.statement, stair = current.floors[this.floor]?.spaces.find(each => each.space.line === found.result.line);
      if (upper && stair) source = insertChild(source, upper, `void "Stairwell" ${feet(stair.width)} ${feet(stair.height)} at ${feet(stair.x)} ${feet(stair.y)}`).source;
    }
    this.host.commit(source, found.result.line);
  }

  /** A room over the largest free area of the floor. */
  private fillRest(): void {
    const largest = [...(this.floors()[this.floor]?.openAreas ?? [])].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!largest || largest.width < 4 || largest.height < 4) { this.host.toast('Nothing left to fill on this floor'); return; }
    const name = this.nameFor('Room'), sized = `space "${name}" ${feet(largest.width)} ${feet(largest.height)}`;
    // Where it would not flow to that spot by itself, it is pinned there.
    const flowing = this.tryRoom(sized);
    const found = flowing && Math.abs(flowing.placed.x - largest.x) < 0.1 && Math.abs(flowing.placed.y - largest.y) < 0.1 ? flowing : this.tryRoom(`${sized} at ${feet(largest.x)} ${feet(largest.y)}`);
    if (!found) { this.host.toast('Nothing left to fill on this floor'); return; }
    this.host.commit(found.result.source, found.result.line);
  }

  private frontDoor(): void {
    const layout = this.floors()[0];
    const fits = (placed: PlacedSpace, side: Side): boolean => placed.exterior[side] && (side === 'n' || side === 's' ? placed.clear.width : placed.clear.height) >= 5;
    const rooms = layout?.spaces.filter(placed => placed.space.kind === 'room') ?? [];
    // The street is south: an entrance hall or living room there first.
    const order = [...rooms].sort((a, b) => Number(/hall|living|foyer/i.test(b.space.label)) - Number(/hall|living|foyer/i.test(a.space.label)));
    for (const side of ['s', 'n', 'w', 'e'] as const) {
      const room = order.find(placed => fits(placed, side));
      const statement = room ? statementAt(parseSource(this.host.source()).statements, room.space.line) : null;
      if (!room || !statement) continue;
      const result = insertChild(this.host.source(), statement, `door ${side} 3ft6in at 1ft entrance`);
      this.host.commit(result.source, result.line);
      this.host.toast(`Front door on the ${SIDE_WORD[side]} wall of ${room.space.label}`);
      return;
    }
    this.host.toast('Add a room on the ground floor first');
  }
}
