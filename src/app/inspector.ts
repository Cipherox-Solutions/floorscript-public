import { CABINETS, CATALOG, DOOR_MATERIALS, frontsFor, kindsIn, PAINT_COLORS, ROOM_KINDS, WINDOW_FRAMES, madeFor, offeredIn, defaultFronts, materialsFor, type Front } from '../engine/catalog.ts';
import type { Compiled } from '../engine/compile.ts';
import { insertChild, insertItem, removeBlock, setCeiling, setFloorFinish, setHalfWall, setLabel, setOption, setPositional, setWallFinish, statementAt, setAnchor, writtenValues, type EditResult } from '../engine/edits.ts';
import { sideName, type PlacedItem, type PlacedOpening, type PlacedSpace } from '../engine/layout.ts';
import { DOOR_STYLES, type Corner, type Side } from '../engine/model.ts';
import { ANCHORS } from '../engine/schema.ts';
import { formatArea, formatDimension, formatLength, parseLength } from '../engine/units.ts';
import type { Statement } from '../engine/parse.ts';
import { keywordSpec, valuesSpec, type KeywordSpec } from '../engine/schema.ts';
import type { PlanSelection } from './plan.ts';
import { GROUPING, applyStatementField, nameOf, settingAt, statementFields } from './statementForm.ts';

/** What the inspector needs from the page: the current plan, a way to write it, and the plan's own actions. */
export interface InspectorHost {
  compiled(): Compiled;
  source(): string;
  commit(next: string, caretLine: number | null): void;
  toast(message: string): void;
  addOpening(type: 'window' | 'door' | 'open', side: Side): void;
  addItem(keyword: string): void;
  /** Puts something on the selected wall. */
  hang(what: WallThing): void;
  rotate(): void;
  remove(): void;
  makeRoom(): void;
  addRoomToGroup(): void;
  ungroup(): void;
  close(): void;
}

const escape = (text: string): string => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
export type WallThing = 'painting' | 'light' | 'tv' | 'shelving';
const SIDES: readonly Side[] = ['n', 'e', 's', 'w'];
const options = (values: readonly string[], current: string | null, blank?: string): string =>
  (blank !== undefined ? `<option value=""${current === null ? ' selected' : ''}>${escape(blank)}</option>` : '')
  + values.map(value => `<option value="${escape(value)}"${value === current ? ' selected' : ''}>${escape(value)}</option>`).join('');

/** A paint picker: the named colours, or any colour from the system picker. Its value is a name or #rrggbb. */
function colorField(field: string, label: string, current: string | null): string {
  const named = current ? Object.entries(PAINT_COLORS).find(([, hex]) => hex === current)?.[0] ?? null : null;
  const id = `inspect-${field}`;
  return `<div class="field-row"><label for="${id}">${escape(label)}</label><span class="color-field">
    <select id="${id}" data-field="${field}">${options(Object.keys(PAINT_COLORS), named, current && !named ? 'custom' : 'none')}</select>
    <input type="color" aria-label="${escape(label)}: any colour" data-field="${field}" data-custom value="${current ?? '#f5f3ee'}"></span></div>`;
}
const CORNER_NAMES: Readonly<Record<Corner, string>> = { nw: 'top-left (nw)', ne: 'top-right (ne)', sw: 'bottom-left (sw)', se: 'bottom-right (se)' };
/** Which corner the position is counted from; choosing another keeps the thing where it is. */
const cornerField = (current: Corner): string =>
  `<div class="field-row"><label for="inspect-from">Measured from</label><select id="inspect-from" data-field="from">${ANCHORS.map(corner => `<option value="${corner}"${corner === current ? ' selected' : ''}>${CORNER_NAMES[corner]}</option>`).join('')}</select></div>`;
/** The bays of a cabinet front, left to right, each with what it is. */
function cabinetFields(placed: PlacedItem): string {
  const bays = placed.item.fronts.length ? placed.item.fronts : defaultFronts(placed.width), choices = frontsFor(placed.item.entry.keyword);
  const loft = placed.item.entry.keyword === 'wardrobe' ? selectField('loft', 'Top cupboards', ['1ft', '1ft6in', '2ft', '2ft6in', '3ft'], placed.item.loft === null ? null : formatLength(placed.item.loft, 'ft'), 'none') : '';
  return `${loft}<h3>Front, left to right</h3>${bays.map((bay, index) => `<div class="field-row"><label for="inspect-front-${index}">Bay ${index + 1}</label><select id="inspect-front-${index}" data-field="front-${index}">${choices.map(front => `<option${front === bay ? ' selected' : ''}>${front}</option>`).join('')}</select></div>`).join('')}
    <div class="button-row"><button type="button" class="tool" data-act="bay-add">＋ Bay</button>${bays.length > 1 ? '<button type="button" class="tool" data-act="bay-remove">− Bay</button>' : ''}</div>`;
}
const selectField = (field: string, label: string, values: readonly string[], current: string | null, blank?: string): string =>
  `<div class="field-row"><label for="inspect-${field}">${escape(label)}</label><select id="inspect-${field}" data-field="${field}">${options(values, current, blank)}</select></div>`;
/** The kind picker: a family with narrower kinds is a group, the family first in it. */
const kindField = (current: string | null, blank: string): string =>
  `<div class="field-row"><label for="inspect-kind">Kind</label><select id="inspect-kind" data-field="kind"><option value=""${current === null ? ' selected' : ''}>${escape(blank)}</option>${ROOM_KINDS.map(family => {
    const kinds = kindsIn(family);
    return kinds.length > 1 ? `<optgroup label="${escape(family)}">${options(kinds, current)}</optgroup>` : options(kinds, current);
  }).join('')}</select></div>`;
const textField = (field: string, label: string, value: string, hint = ''): string =>
  `<div class="field-row"><label for="inspect-${field}">${escape(label)}</label><input id="inspect-${field}" data-field="${field}" value="${escape(value)}" spellcheck="false" autocomplete="off"${hint ? ` placeholder="${escape(hint)}"` : ''}></div>`;
const checkField = (field: string, label: string, checked: boolean): string =>
  `<div class="field-row"><label class="check"><input type="checkbox" data-field="${field}"${checked ? ' checked' : ''}> ${escape(label)}</label></div>`;

/**
 * The panel on the right: the selected room, wall, door, window, item or outdoor feature, its settings as form
 * fields. Each change is one text edit through the same functions the plan uses, so code and panel never disagree.
 */
export class Inspector {
  private selection: PlanSelection | null = null;
  /** Whether "All options" is folded open; it stays as left while moving from thing to thing. */
  private allOpen = false;
  private readonly panel: HTMLElement;
  private readonly body: HTMLElement;
  private readonly title: HTMLElement;
  private readonly host: InspectorHost;

  constructor(panel: HTMLElement, host: InspectorHost) {
    this.panel = panel;
    this.host = host;
    const body = panel.querySelector<HTMLElement>('.inspector-body'), title = panel.querySelector<HTMLElement>('.inspector-title');
    if (!body || !title) throw new Error('The inspector needs .inspector-body and .inspector-title.');
    this.body = body;
    this.title = title;
    panel.addEventListener('change', event => this.onChange(event));
    panel.addEventListener('click', event => this.onClick(event));
    panel.addEventListener('toggle', event => { if (event.target instanceof HTMLDetailsElement) this.allOpen = event.target.open; }, true);
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); this.host.close(); }
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'text') event.target.blur();
    });
  }

  show(selection: PlanSelection | null): void {
    this.selection = selection;
    this.render();
  }

  render(): void {
    const selection = this.selection;
    const html = selection ? this.panelFor(selection) : null;
    this.panel.hidden = !html;
    if (!html) return;
    // Keep focus and caret in the field being typed in across a re-render.
    const focused = document.activeElement instanceof HTMLElement && this.panel.contains(document.activeElement) ? document.activeElement : null;
    const active = focused?.dataset['field'], option = focused?.dataset['option'];
    this.title.textContent = html.title;
    this.body.innerHTML = html.body;
    if (active) this.body.querySelector<HTMLElement>(`[data-field="${active}"]:not([data-custom])`)?.focus();
    if (option) this.body.querySelector<HTMLElement>(`[data-option="${option}"]`)?.focus();
  }

  /** The statement a selection stands for. */
  private statementOf(selection: PlanSelection): { statement: Statement; spec: KeywordSpec } | null {
    if (selection.kind === 'open') return null;
    const line = selection.kind === 'wall' ? selection.spaceLine : selection.line;
    const statement = line >= 0 ? statementAt(this.host.compiled().tree.statements, line) : null;
    // A floor's `wall` line is a setting of the floor, not a room's wall: its form is its own values.
    const setting = statement ? settingAt(this.host.compiled().tree.statements, statement) : null;
    const spec = setting ? valuesSpec(setting) : statement ? keywordSpec(statement.keyword) : null;
    return statement && spec && !(GROUPING.has(spec.name) && !statement.args.length) ? { statement, spec } : null;
  }

  /** The quick settings for what is selected, then every option its line can take. */
  private panelFor(selection: PlanSelection): { title: string; body: string } | null {
    const found = this.statementOf(selection), units = this.host.compiled().document.units;
    const quick = selection.kind === 'line' ? null : this.content(selection);
    if (quick) {
      if (!found || selection.kind === 'wall') return quick;
      return { title: quick.title, body: `${quick.body}<details class="all-options"${this.allOpen ? ' open' : ''}><summary>All options</summary><div class="all-options-body">${statementFields(found.statement, found.spec, units)}</div></details>` };
    }
    if (!found) return null;
    const { statement, spec } = found;
    return {
      title: statement.label && spec.label !== 'none' ? statement.label : nameOf(spec),
      body: `<p class="inspect-hint">${escape((spec.doc.split('. ')[0] ?? spec.doc).replace(/\.$/, ''))}.</p>${statementFields(statement, spec, units)}
        <div class="button-row end"><button type="button" class="icon-btn" data-act="delete-line" title="Delete" aria-label="Delete">🗑</button></div>`,
    };
  }

  // ------------------------------------------------------------------ finding the selected thing in the current plan

  private space(floorIndex: number, line: number): PlacedSpace | undefined {
    return this.host.compiled().floors[floorIndex]?.spaces.find(placed => placed.space.line === line);
  }
  private opening(floorIndex: number, line: number): PlacedOpening | undefined {
    return this.host.compiled().floors[floorIndex]?.openings.find(placed => placed.opening.line === line);
  }
  private item(floorIndex: number, line: number): PlacedItem | undefined {
    return this.host.compiled().floors[floorIndex]?.items.find(placed => placed.item.line === line);
  }

  private content(selection: PlanSelection): { title: string; body: string } | null {
    const compiled = this.host.compiled(), units = compiled.document.units, dim = (feet: number): string => formatDimension(feet, units);
    const sizeText = (size: { kind: string; tokens?: readonly { text: string }[] } | null): string => (size?.kind === 'fixed' || size?.kind === 'percent' ? size.tokens?.[0]?.text ?? '' : 'fill');
    if (selection.kind === 'room') {
      const placed = this.space(selection.floorIndex, selection.line);
      if (!placed) return null;
      const space = placed.space;
      if (space.kind === 'stair') return this.stairPanel(placed);
      const wallAll = space.wallFinishes.find(finish => finish.width === null && space.wallFinishes.filter(other => other.line === finish.line).length === 4);
      const items = CATALOG.filter(entry => offeredIn(entry, space.roomKind)).sort((a, b) => Number(madeFor(b, space.roomKind)) - Number(madeFor(a, space.roomKind)));
      return {
        title: space.label,
        body: `<p class="inspect-hint">${dim(placed.clear.width)} × ${dim(placed.clear.height)} inside · ${formatArea(placed.clear.width * placed.clear.height, units)}</p>
          ${textField('label', 'Name', space.label)}
          ${kindField(space.statement.children.some(c => c.keyword === 'kind') || /\bkind\b/.test(this.lineText(space.line)) ? space.subkind : null, `auto (${space.subkind})`)}
          ${textField('width', 'Width', sizeText(space.width), 'fill')}
          ${textField('depth', 'Depth', sizeText(space.depth), 'fill')}
          ${textField('level', 'Floor level', space.floorLevel ? `${space.floorLevel < 0 ? '-' : ''}${formatLength(Math.abs(space.floorLevel), units === 'm' ? 'm' : 'ft')}` : '', '6in up, -6in down')}
          ${cornerField(space.at?.from ?? 'nw')}
          <h3>Finishes</h3>
          ${selectField('floor', 'Floor', materialsFor('floor'), space.finish, 'none')}
          ${selectField('walls', 'Walls', materialsFor('wall'), wallAll?.material ?? null, 'as built')}
          ${colorField('walls-color', 'Wall paint', wallAll?.color ?? null)}
          ${selectField('ceiling', 'Ceiling', materialsFor('ceiling'), space.ceiling?.material ?? null, 'plain')}
          ${space.ceiling ? colorField('ceiling-color', 'Ceiling paint', space.ceiling.color) : ''}
          <h3>Add</h3>
          <div class="field-row"><label for="inspect-add-side">On wall</label><select id="inspect-add-side" data-local="side">${SIDES.map(side => `<option value="${side}">${sideName(side)}</option>`).join('')}</select></div>
          <div class="button-row"><button type="button" class="tool" data-act="window">▭ Window</button><button type="button" class="tool" data-act="door">◜ Door</button><button type="button" class="tool" data-act="open">┆ Opening</button></div>
          <div class="field-row"><label for="inspect-add-item">Item</label><select id="inspect-add-item" data-field="add-item"><option value="">＋ fits a ${escape(space.roomKind === 'other' ? 'room' : space.roomKind)}…</option>${(['furniture', 'fixtures', 'electrical'] as const).map(layer => `<optgroup label="${layer}">${items.filter(e => e.layer === layer).map(e => `<option value="${e.keyword}">${escape(e.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>
          <div class="button-row end"><button type="button" class="icon-btn" data-act="remove" title="Remove room (Del)" aria-label="Remove room">🗑</button></div>`,
      };
    }
    if (selection.kind === 'group') {
      const group = compiled.floors[selection.floorIndex]?.groups.find(each => each.block.line === selection.line);
      if (!group) return null;
      const block = group.block;
      return {
        title: block.label,
        body: `<p class="inspect-hint">${dim(group.rect.width)} × ${dim(group.rect.height)} · a group draws no walls; its rooms are placed inside it, and their percentages are of it.</p>
          ${textField('label', 'Name', block.label)}
          ${textField('width', 'Width', sizeText(block.width), 'fill or 50%')}
          ${textField('depth', 'Depth', sizeText(block.depth), 'fill or 50%')}
          <div class="field-row"><span>Width of space</span><span class="button-row">${['25%', '33%', '50%', '100%'].map(share => `<button type="button" class="tool" data-act="share-${share}">${share}</button>`).join('')}</span></div>
          ${cornerField(block.at?.from ?? 'nw')}
          ${selectField('flow', 'Rooms go', ['across', 'down'], block.flow, 'packed like on a floor')}
          <div class="button-row"><button type="button" class="tool" data-act="room-in-group">＋ Room inside</button><button type="button" class="tool" data-act="ungroup">Ungroup</button></div>
          <div class="button-row end"><button type="button" class="icon-btn" data-act="remove" title="Remove the group and its rooms (Del)" aria-label="Remove group">🗑</button></div>`,
      };
    }
    if (selection.kind === 'wall') {
      const placed = this.space(selection.floorIndex, selection.spaceLine);
      if (!placed) return null;
      const finish = [...placed.space.wallFinishes].reverse().find(each => each.side === selection.side && each.width === null);
      const half = placed.space.halfWalls.find(each => each.side === selection.side);
      return {
        title: `${placed.space.label} · ${sideName(selection.side)} wall`,
        body: `<p class="inspect-hint">Inside face of the ${sideName(selection.side)} wall. Arrow keys move the wall in the plan.</p>
          ${selectField('wall-material', 'Finish', materialsFor('wall'), finish?.material ?? null, 'as built')}
          ${colorField('wall-color', 'Paint', finish?.color ?? null)}
          ${textField('wall-height', 'Panel height', finish?.height ? dim(finish.height) : '', 'full wall')}
          ${checkField('wall-slats', 'Slats (a slatted feature wall)', !!finish?.slats)}
          ${selectField('half-height', 'Half wall', ['2ft6in', '3ft', '3ft6in', '4ft', '5ft'], half ? formatLength(half.height, 'ft') : null, 'full wall')}
          ${half ? selectField('half-above', 'Above it', ['grill', 'glass'], half.above, 'open') : ''}
          <h3>Put on this wall</h3>
          <div class="button-row"><button type="button" class="tool" data-act="hang-painting">🖼 Painting</button><button type="button" class="tool" data-act="hang-light">💡 Light</button><button type="button" class="tool" data-act="hang-tv">📺 TV</button><button type="button" class="tool" data-act="hang-shelving">📚 Shelves</button></div>
          <h3>Openings</h3>
          <div class="button-row"><button type="button" class="tool" data-act="window">▭ Window <kbd>W</kbd></button><button type="button" class="tool" data-act="door">◜ Door <kbd>D</kbd></button><button type="button" class="tool" data-act="open">┆ Opening <kbd>O</kbd></button></div>`,
      };
    }
    if (selection.kind === 'opening') {
      const placed = this.opening(selection.floorIndex, selection.line);
      if (!placed) return null;
      const opening = placed.opening;
      const kind = opening.type === 'door' ? 'Door' : opening.type === 'window' ? 'Window' : opening.type === 'glass' ? 'Glass wall' : 'Opening';
      const common = `${textField('width', 'Width', formatLength(placed.width, units === 'm' ? 'm' : 'ft'))}${textField('at', 'From corner', opening.atToken?.text ?? '', 'centred')}`;
      const door = opening.type === 'door' ? `
          ${selectField('style', 'Type', DOOR_STYLES, opening.style)}
          ${selectField('material', 'Leaf', DOOR_MATERIALS, opening.material)}
          ${colorField('color', 'Paint', opening.color)}
          ${selectField('hinge', 'Hinge', ['l', 'r'], opening.hinge)}
          ${selectField('swing', 'Swings', ['in', 'out'], opening.swing)}
          ${checkField('entrance', 'Entrance (the way in)', opening.entrance)}
          ${opening.entrance ? selectField('access', 'Way up', ['steps', 'ramp'], opening.access?.way ?? null, 'steps') : ''}` : '';
      const window = opening.type === 'window' ? `
          ${textField('sill', 'Sill height', opening.sill === null ? '' : dim(opening.sill), '3ft')}
          ${textField('height', 'Height', opening.height === null ? '' : dim(opening.height), '4ft')}
          ${selectField('frame', 'Frame', WINDOW_FRAMES, opening.frame)}
          ${selectField('grill', 'Grill', ['bars', 'grid'], opening.grill, 'none')}` : '';
      return {
        title: `${kind} · ${sideName(placed.band.side)} wall`,
        body: `<p class="inspect-hint">${dim(placed.width)} on the ${sideName(placed.band.side)} wall of "${escape(this.space(selection.floorIndex, this.host.compiled().floors[selection.floorIndex]?.spaces[placed.spaceIndex]?.space.line ?? -1)?.space.label ?? '')}".</p>
          ${common}${door}${window}
          <div class="button-row end"><button type="button" class="icon-btn" data-act="remove" title="Remove (Del)" aria-label="Remove">🗑</button></div>`,
      };
    }
    if (selection.kind === 'item') {
      const placed = this.item(selection.floorIndex, selection.line);
      if (!placed) return null;
      const entry = placed.item.entry, presets = entry.presets ? Object.keys(entry.presets) : [];
      const size = presets.length
        ? selectField('preset', 'Size', presets, placed.item.variant, 'custom')
        : `${textField('item-width', 'Width', placed.item.fillWidth ? 'fill' : dim(placed.width), 'fill')}${textField('item-depth', 'Depth', dim(placed.depth))}`;
      return {
        title: placed.item.label,
        body: `<p class="inspect-hint">${escape(entry.doc)}</p>${CABINETS.has(entry.keyword) ? cabinetFields(placed) : ''}${entry.keyword === 'counter' ? '<div class="button-row"><button type="button" class="tool" data-act="above-cabinets">＋ Cupboards above</button></div>' : entry.keyword === 'stove' ? '<div class="button-row"><button type="button" class="tool" data-act="above-hood">＋ Exhaust above</button></div>' : ''}${entry.styles ? selectField('item-style', 'Style', Object.keys(entry.styles), placed.item.style) : ''}${entry.mount === 'floor' ? size : ''}${entry.mount === 'floor' ? colorField('item-color', 'Colour', placed.item.color) + cornerField(placed.item.placement.mode === 'at' ? placed.item.placement.from : 'nw') : ''}
          <div class="button-row end">${entry.mount === 'floor' ? '<button type="button" class="icon-btn" data-act="rotate" title="Rotate 90° (R)" aria-label="Rotate">↻</button>' : ''}<button type="button" class="icon-btn" data-act="remove" title="Remove (Del)" aria-label="Remove">🗑</button></div>`,
      };
    }
    if (selection.kind === 'site') {
      const placed = compiled.site[selection.index];
      if (!placed) return null;
      return {
        title: placed.item.label,
        body: `<p class="inspect-hint">${escape(placed.item.feature.doc)} Drag it in the plan to move it; drag an edge to resize.</p>
          ${textField('width', 'Width', dim(placed.rect.width))}${textField('depth', 'Depth', dim(placed.rect.height))}${cornerField(placed.item.at?.from ?? 'nw')}
          <div class="button-row end"><button type="button" class="icon-btn" data-act="remove" title="Remove (Del)" aria-label="Remove">🗑</button></div>`,
      };
    }
    if (selection.kind === 'open') {
      const area = compiled.floors[selection.floorIndex]?.openAreas[selection.index];
      if (!area) return null;
      return {
        title: 'Open area',
        body: `<p class="inspect-hint">${dim(area.width)} × ${dim(area.height)} · ${formatArea(area.width * area.height, units)}, left over by the rooms.</p>
          <div class="button-row"><button type="button" class="tool" data-act="make-room">＋ Make it a room</button></div>`,
      };
    }
    return null;
  }

  /** A stair's shape and finish; rarer settings are under All options. */
  private stairPanel(placed: PlacedSpace): { title: string; body: string } {
    const space = placed.space, units = this.host.compiled().document.units, dim = (feet: number): string => formatDimension(feet, units);
    const written = writtenValues(space.statement, units).props, value = (name: string): string | null => written.get(name) ?? null;
    const spec = keywordSpec('stair');
    const setting = (name: string, label: string, blank: string): string => {
      const choices = spec?.props.find(prop => prop.name === name)?.values[0]?.choices ?? [];
      return selectField(`stair-${name}`, label, choices, value(name), blank);
    };
    const size = (given: typeof space.width, actual: number): string => (given?.kind === 'fixed' || given?.kind === 'percent' ? given.tokens[0]?.text ?? dim(actual) : 'fill');
    return {
      title: space.label,
      body: `<p class="inspect-hint">${dim(placed.clear.width)} × ${dim(placed.clear.height)} inside</p>
        ${textField('label', 'Name', space.label)}
        ${textField('width', 'Width', size(space.width, placed.width), 'fill')}
        ${textField('depth', 'Depth', size(space.depth, placed.height), 'fill')}
        <h3>Shape</h3>
        ${setting('type', 'Type', 'straight')}
        ${setting('up', 'Climbs to', 'automatic')}
        ${setting('curve', 'Curve', 'none')}
        ${space.stairOptions.curve ? setting('winders', 'Steps per turn', '3') : ''}
        ${setting('hand', 'Turns', 'right')}
        <h3>Build</h3>
        ${setting('under', 'Under it', 'solid')}
        ${setting('material', 'Material', 'as painted')}
        ${setting('risers', 'Risers', 'closed')}
        ${setting('rail', 'Railing', 'none')}
        ${space.below ? `<p class="inspect-hint">“${escape(space.below.label)}” is built under it: double-click that room to set it up.</p>` : '<div class="button-row"><button type="button" class="tool" data-act="room-under">＋ Room under it</button></div>'}
        <div class="button-row end"><button type="button" class="icon-btn" data-act="remove" title="Remove stair (Del)" aria-label="Remove stair">🗑</button></div>`,
    };
  }

  private cabinetAction(selection: { readonly floorIndex: number; readonly line: number }, action: 'bay-add' | 'bay-remove' | 'above-cabinets' | 'above-hood'): void {
    const placed = this.item(selection.floorIndex, selection.line), compiled = this.host.compiled();
    const room = placed ? compiled.floors[selection.floorIndex]?.spaces[placed.spaceIndex] : undefined;
    if (!placed || !room) return;
    const units = compiled.document.units, source = this.host.source(), unit = units === 'm' ? 'm' : 'ft';
    if (action === 'bay-add' || action === 'bay-remove') {
      const bays = placed.item.fronts.length ? [...placed.item.fronts] : defaultFronts(placed.width);
      if (action === 'bay-add') bays.push('door'); else bays.pop();
      this.commit(setOption(source, placed.item.statement, 'fronts', bays.join(' '), units));
      return;
    }
    const placement = placed.item.placement;
    if (placement.mode !== 'against') { this.host.toast('Put it against a wall first.'); return; }
    const across = placement.side === 'n' || placement.side === 's';
    const start = across ? placed.rect.x - room.clear.x : placed.rect.y - room.clear.y, length = across ? placed.rect.width : placed.rect.height;
    const written = (feet: number): string => formatLength(Math.max(0, Math.round(feet * 12) / 12), unit);
    const body = action === 'above-hood' ? `hood against ${placement.side} at ${written(start + (length - 3) / 2)}`
      : placed.item.fillWidth ? `uppercabinet fill against ${placement.side}` : `uppercabinet ${written(length)} against ${placement.side} at ${written(start)}`;
    this.commit(insertItem(source, room.space.statement, 'fixtures', body));
  }

  private lineText(line: number): string { return this.host.source().split('\n')[line] ?? ''; }

  // ------------------------------------------------------------------ changes → text edits

  private commit(result: EditResult): void { this.host.commit(result.source, result.line); }

  private length(text: string, allowFill: boolean, allowShare = false): string | null {
    const value = text.trim();
    if (allowFill && (value === 'fill' || value === '_')) return value;
    if (allowShare && /^\d*\.?\d+%$/.test(value)) return value;
    if (parseLength(value, this.host.compiled().document.units)) return value;
    this.host.toast(`"${value}" is not a length; try 12ft, 3'6" or 3.5m${allowFill ? ', or fill' : ''}.`);
    this.render();
    return null;
  }

  private onChange(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    if (target.dataset['option']) {
      const found = this.selection ? this.statementOf(this.selection) : null;
      if (!found) return;
      try {
        const result = applyStatementField(this.host.source(), found.statement, target, this.host.compiled().document.units);
        if (result) this.commit(result);
      } catch (error) {
        this.host.toast(error instanceof Error ? error.message : String(error));
        this.render();
      }
      return;
    }
    if (target.dataset['field'] === 'from' && this.selection) {
      const found = this.statementOf(this.selection);
      if (!found) return;
      try { this.commit(setAnchor(this.host.source(), found.statement.line, target.value as Corner)); } catch (error) { this.host.toast(error instanceof Error ? error.message : String(error)); this.render(); }
      return;
    }
    if (!target.dataset['field']) return;
    const field = target.dataset['field'], selection = this.selection;
    if (!selection) return;
    const compiled = this.host.compiled(), units = compiled.document.units, source = this.host.source();
    // A colour from the system picker, or a name from the list ("" clears it).
    const value = target instanceof HTMLInputElement && target.type === 'checkbox' ? (target.checked ? '' : null) : target.value;
    try {
      if (selection.kind === 'room' && field.startsWith('stair-')) {
        const stair = this.space(selection.floorIndex, selection.line);
        if (stair) this.commit(setOption(source, stair.space.statement, field.slice(6), value || null, units));
        return;
      }
      if (selection.kind === 'room') {
        const placed = this.space(selection.floorIndex, selection.line);
        if (!placed) return;
        const statement = placed.space.statement, line = placed.space.line;
        const wallAll = placed.space.wallFinishes.find(finish => finish.width === null && placed.space.wallFinishes.filter(other => other.line === finish.line).length === 4);
        if (field === 'label' && value) this.commit(setLabel(source, statement, value));
        else if (field === 'kind') this.commit(setOption(source, statement, 'kind', value || null, units));
        else if (field === 'width' || field === 'depth') { const length = this.length(value ?? '', true, true); if (length) this.commit(setPositional(source, statement, field === 'width' ? 0 : 1, length, units)); }
        else if (field === 'level') {
          const text = (value ?? '').trim();
          if (!text) this.commit(setOption(source, statement, 'level', null, units));
          else if (this.length(text.replace(/^[+-]/, ''), false)) this.commit(setOption(source, statement, 'level', text, units));
        }
        else if (field === 'floor') this.commit(setFloorFinish(source, line, value || null));
        else if (field === 'walls') this.commit(setWallFinish(source, line, 'all', value || null, wallAll?.color ?? null));
        else if (field === 'walls-color') this.commit(setWallFinish(source, line, 'all', wallAll?.material ?? 'paint', value || null));
        else if (field === 'ceiling') this.commit(setCeiling(source, line, value || null, placed.space.ceiling?.color ?? null));
        else if (field === 'ceiling-color') this.commit(setCeiling(source, line, placed.space.ceiling?.material ?? 'gypsum', value || null));
        else if (field === 'add-item' && value) this.host.addItem(value);
        return;
      }
      if (selection.kind === 'group') {
        const block = compiled.floors[selection.floorIndex]?.groups.find(each => each.block.line === selection.line)?.block;
        if (!block) return;
        if (field === 'label' && value) this.commit(setLabel(source, block.statement, value));
        else if (field === 'flow') this.commit(setOption(source, block.statement, 'flow', value || null, units));
        else if (field === 'width' || field === 'depth') { const length = this.length(value ?? '', true, true); if (length) this.commit(setPositional(source, block.statement, field === 'width' ? 0 : 1, length, units)); }
        return;
      }
      if (selection.kind === 'wall') {
        const placed = this.space(selection.floorIndex, selection.spaceLine);
        if (!placed) return;
        const finish = [...placed.space.wallFinishes].reverse().find(each => each.side === selection.side && each.width === null);
        const line = placed.space.line, side = selection.side, half = placed.space.halfWalls.find(each => each.side === side);
        if (field === 'wall-material') this.commit(setWallFinish(source, line, side, value || null, finish?.color ?? null));
        if (field === 'wall-color') this.commit(setWallFinish(source, line, side, finish?.material ?? 'paint', value || null));
        if (field === 'wall-height' || field === 'wall-slats') {
          const height = field === 'wall-height' ? (value ? this.length(value, false) : null) : finish?.height ? formatLength(finish.height, 'ft') : null;
          if (field === 'wall-height' && value && !height) return;
          const slats = field === 'wall-slats' ? value !== null : !!finish?.slats;
          this.commit(setWallFinish(source, line, side, finish?.material ?? (slats ? 'wood' : 'paint'), finish?.color ?? null, { height, slats }));
        }
        if (field === 'half-height') this.commit(setHalfWall(source, line, side, value || null, half?.above ?? null));
        if (field === 'half-above' && half) this.commit(setHalfWall(source, line, side, formatLength(half.height, 'ft'), value === 'grill' || value === 'glass' ? value : null));
        return;
      }
      if (selection.kind === 'opening') {
        const placed = this.opening(selection.floorIndex, selection.line);
        if (!placed) return;
        const statement = placed.opening.statement;
        if (field === 'width') { const length = this.length(value ?? '', false); if (length) this.commit(setPositional(source, statement, 1, length, units)); return; }
        if (field === 'at' || field === 'sill' || field === 'height') {
          if (!value) { this.commit(setOption(source, statement, field, null, units)); return; }
          const length = this.length(value, false);
          if (length) this.commit(setOption(source, statement, field, length, units));
          return;
        }
        // Defaults are not written: choosing the default removes the option.
        const defaults: Record<string, string> = { style: 'hinged', material: placed.opening.style === 'glass' ? 'glass' : 'wood', hinge: 'l', swing: 'in', frame: 'white' };
        this.commit(setOption(source, statement, field, value !== null && value === defaults[field] ? null : value === '' && field !== 'entrance' ? null : value, units));
        return;
      }
      if (selection.kind === 'item') {
        const placed = this.item(selection.floorIndex, selection.line);
        if (!placed) return;
        const statement = placed.item.statement;
        if (field.startsWith('front-') && value) {
          const bays = placed.item.fronts.length ? [...placed.item.fronts] : defaultFronts(placed.width);
          bays[Number(field.slice(6))] = value as Front;
          this.commit(setOption(source, statement, 'fronts', bays.join(' '), units));
        }
        if (field === 'loft') this.commit(setOption(source, statement, 'loft', value || null, units));
        if (field === 'item-style' && value) this.commit(setOption(source, statement, 'style', value === Object.keys(placed.item.entry.styles ?? {})[0] ? null : value, units));
        if (field === 'item-color') this.commit(setOption(source, statement, 'color', value || null, units));
        if (field === 'preset' && value) this.commit(setPositional(source, statement, 0, value, units));
        if (field === 'item-width' || field === 'item-depth') {
          const length = this.length(value ?? '', field === 'item-width');
          if (!length) return;
          // Depth is the second value after a written width (or fill); otherwise both go in as  size W D.
          const first = this.lineText(statement.line).trim().split(/\s+/)[1] ?? '';
          if (field === 'item-width') this.commit(setPositional(source, statement, 0, length, units));
          else if (first === 'fill' || parseLength(first, units)) this.commit(setPositional(source, statement, 1, length, units));
          else this.commit(setOption(source, statement, 'size', `${formatLength(placed.width, units === 'm' ? 'm' : 'ft')} ${length}`, units));
        }
        return;
      }
      if (selection.kind === 'site') {
        const placed = compiled.site[selection.index];
        if (!placed) return;
        const length = this.length(value ?? '', true);
        if (length) this.commit(setPositional(source, placed.item.statement, field === 'width' ? 0 : 1, length, units));
      }
    } catch (error) {
      this.host.toast(error instanceof Error ? error.message : String(error));
      this.render();
    }
  }

  private onClick(event: Event): void {
    const button = event.target instanceof Element ? event.target.closest('[data-act]') : null;
    if (!(button instanceof HTMLElement)) return;
    const action = button.dataset['act'];
    if (action?.startsWith('hang-')) { this.host.hang(action.slice(5) as WallThing); return; }
    const selection = this.selection;
    if (action === 'close') { this.host.close(); return; }
    if (action === 'delete-line') {
      const found = selection ? this.statementOf(selection) : null;
      if (!found) return;
      this.host.commit(removeBlock(this.host.source(), found.statement), null);
      this.host.close();
      this.host.toast('Deleted · Ctrl+Z brings it back');
      return;
    }
    if (action === 'window' || action === 'door' || action === 'open') {
      const side = selection?.kind === 'wall' ? selection.side : (this.body.querySelector<HTMLSelectElement>('[data-local="side"]')?.value as Side | undefined) ?? 'n';
      this.host.addOpening(action, side);
    } else if (action === 'remove') this.host.remove();
    else if (action === 'rotate') this.host.rotate();
    else if (action === 'make-room') this.host.makeRoom();
    else if (action === 'room-under' && selection) {
      const found = this.statementOf(selection);
      if (!found) return;
      const result = insertChild(this.host.source(), found.statement, 'space "Under stair"');
      this.host.commit(result.source, result.line);
      this.host.toast('Built a room under the stair: name what it is, then add its door and fixtures');
    }
    else if (selection?.kind === 'item' && (action === 'bay-add' || action === 'bay-remove' || action === 'above-cabinets' || action === 'above-hood')) this.cabinetAction(selection, action);
    else if (action === 'room-in-group') this.host.addRoomToGroup();
    else if (action === 'ungroup') this.host.ungroup();
    else if (action?.startsWith('share-') && selection?.kind === 'group') {
      const block = this.host.compiled().floors[selection.floorIndex]?.groups.find(each => each.block.line === selection.line)?.block;
      if (block) this.commit(setPositional(this.host.source(), block.statement, 0, action.slice(6), this.host.compiled().document.units));
    }
  }
}

