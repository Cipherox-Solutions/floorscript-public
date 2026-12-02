import '../styles.css';
import { CATALOG } from '../engine/catalog.ts';
import { compile, type Compiled } from '../engine/compile.ts';
import { beautify } from '../engine/format.ts';
import { KEYWORD_GROUP_TITLES, KEYWORDS, signatureOf, type KeywordGroup } from '../engine/schema.ts';
import { decodeSource, encodeSource, SHARE_PREFIX } from '../engine/share.ts';
import { LAYERS, SHEETS, sheetMatching, type Layer } from '../engine/sheets.ts';
import { formatArea, formatDimension } from '../engine/units.ts';
import { signatureAt } from '../editor/assist.ts';
import { PlanSource } from './planSource.ts';
import { RULE_SET_TEXT } from '../engine/ruleSets.ts';
import { LIGHT_PALETTE, renderStandalone } from '../render/svg.ts';
import { DEFAULT_TEMPLATE_ID, TEMPLATE_GROUPS, TEMPLATES, type Template } from '../templates.ts';
import type { PlanScene } from '../view3d/scene.ts';
import { Inspector } from './inspector.ts';
import { Builder } from './builder.ts';
import { WalkHud, type StairTarget } from './walk.ts';
import { Guide } from './guide.ts';
import { ElevationView } from './elevation.ts';
import { onHandLocked, setHandLocked } from './hand.ts';
import { renderElevationsStandalone } from '../render/elevation.ts';
import { PlanView, type PlanSelection } from './plan.ts';
import { typing } from './hand.ts';
import { nameOf } from './statementForm.ts';
import { statementAt } from '../engine/edits.ts';
import { keywordSpec } from '../engine/schema.ts';
import { splitter } from './splitter.ts';
import { AddPanel, ITEM_DRAG, SITE_DRAG } from './addPanel.ts';
import { compass } from './compass.ts';
import * as desktop from './desktop.ts';

const FILE_EXTENSION = '.pac';
const STORE = { source: 'floorscript.source.v2', layers: 'floorscript.layers.v1', mode: 'floorscript.mode.v1', sidebar: 'floorscript.sidebar.v1', code: 'floorscript.code.v1', look: 'floorscript.look.v1', snap: 'floorscript.snap.v1', codeWidth: 'floorscript.code-width.v1', builderWidth: 'floorscript.builder-width.v1', adding: 'floorscript.adding.v1' } as const;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id} in index.html`);
  return found as T;
}
const escapeHtml = (text: string): string => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
function readStore(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function writeStore(key: string, value: string): void { try { localStorage.setItem(key, value); } catch { /* private mode: settings just do not persist */ } }

// ------------------------------------------------------------------ state

const defaultTemplate = TEMPLATES.find(template => template.id === DEFAULT_TEMPLATE_ID) ?? TEMPLATES[0];
if (!defaultTemplate) throw new Error('No templates defined');

function initialSource(): string {
  if (location.hash.startsWith(SHARE_PREFIX)) {
    try { return decodeSource(location.hash.slice(SHARE_PREFIX.length)); } catch { toast('That link could not be read; opened the example instead.'); }
  }
  return readStore(STORE.source) ?? defaultTemplate?.source ?? '';
}
function initialLayers(): Set<Layer> {
  const saved = readStore(STORE.layers);
  const known = new Set<string>(LAYERS.map(layer => layer.id));
  const parsed = saved ? (JSON.parse(saved) as unknown) : null;
  if (Array.isArray(parsed)) return new Set(parsed.filter((id): id is Layer => typeof id === 'string' && known.has(id)));
  return new Set(SHEETS.find(sheet => sheet.id === 'presentation')?.layers ?? []);
}

let compiled: Compiled = compile(initialSource());
const layers = initialLayers();
type Mode = '2d' | 'elev' | '3d';
const storedMode = readStore(STORE.mode);
let mode: Mode = storedMode === '3d' || storedMode === 'elev' ? storedMode : '2d';
let scene: PlanScene | null = null;

// ------------------------------------------------------------------ editor + plan

/** Typing on a plan that takes long to compile and draw waits for a pause; small plans and plan drags redraw at once. */
const recompile = (() => {
  const SLOW_MS = 40, PAUSE_MS = 250;
  let lastCost = 0, timer: ReturnType<typeof setTimeout> | null = null, pending: string | null = null;
  const run = (source: string): void => {
    pending = null;
    const started = performance.now();
    compiled = compile(source);
    refresh().catch(failed);
    lastCost = performance.now() - started;
  };
  return {
    request(source: string, typed: boolean): void {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (!typed || lastCost < SLOW_MS) { run(source); return; }
      pending = source;
      timer = setTimeout(() => { timer = null; if (pending !== null) run(pending); }, PAUSE_MS);
    },
  };
})();

const editor = new PlanSource({
  tabs: { code: element<HTMLButtonElement>('tab-code'), rules: element<HTMLButtonElement>('tab-rules') },
  panels: { code: element('code-panel'), rules: element('rules-panel') },
  editors: { code: element('editor'), rules: element('rules-editor') },
  initial: compiled.source,
  getCompiled: () => compiled,
  onChange: (source, typed) => {
    writeStore(STORE.source, source);
    recompile.request(source, typed);
  },
  onCaretLine: line => { plan.showLine(line); builder.show(line); renderSignature(); },
  onTab: tab => { document.body.dataset['sourceTab'] = tab; },
});
// A file whose rules sat inside the plan opens with them moved to the end.
if (editor.source !== compiled.source) compiled = compile(editor.source);

const elevationSvg = document.getElementById('elevation');
if (!(elevationSvg instanceof SVGSVGElement)) throw new Error('Missing <svg id="elevation"> in index.html');
const elevations = new ElevationView(elevationSvg);

const planSvg = document.getElementById('plan');
if (!(planSvg instanceof SVGSVGElement)) throw new Error('Missing <svg id="plan"> in index.html');
const plan = new PlanView(planSvg, element('contextbar'), {
  compiled: () => compiled,
  source: () => editor.source,
  layers: () => layers,
  palette: () => LIGHT_PALETTE,
  preview: next => editor.preview(next),
  commit: (next, caretLine) => editor.commit(next, caretLine),
  cancelPreview: () => editor.cancelPreview(),
  revealLine: line => editor.revealLine(line),
  toast,
  selectionChanged: selection => {
    inspector.show(selection);
    addPanel.render();
    highlightSelection();
    if (selection && selection.kind !== 'open') builder.show(selection.kind === 'wall' ? selection.spaceLine : selection.line);
  },
});

const builder = new Builder(element('builder'), {
  compiled: () => compiled,
  source: () => editor.source,
  commit: (next, caretLine) => editor.commit(next, caretLine),
  select: line => { editor.revealLine(line); plan.showLine(line); },
});

const addElement = element('add-panel'), addToggle = element<HTMLButtonElement>('add-toggle');
const addPanel = new AddPanel(addElement, {
  context: () => {
    const selection = plan.current;
    if (selection?.kind === 'group') {
      const block = compiled.floors[selection.floorIndex]?.groups.find(each => each.block.line === selection.line)?.block;
      if (block) return { kind: 'group', name: block.label };
    }
    const room = plan.targetRoom();
    if (room) return { kind: 'room', name: room.space.label, roomKind: room.space.roomKind };
    const floorIndex = selection && 'floorIndex' in selection ? selection.floorIndex : 0;
    return { kind: 'floor', name: compiled.floors[floorIndex]?.floor.label ?? 'the plan' };
  },
  addItem: keyword => plan.addItemHere(keyword),
  addSiteFeature: keyword => plan.addSiteFeature(keyword),
  addRoom: preset => plan.addPreset(preset),
  addGroup: () => plan.addGroup(),
  addRoomToGroup: () => plan.addRoomToSelectedGroup(),
  addOpening: type => plan.addOpeningHere(type),
  close: () => setAdding(false),
});
function setAdding(open: boolean): void {
  addElement.hidden = !open;
  if (!open) addPanel.hidePreview();
  addToggle.setAttribute('aria-pressed', String(open));
  writeStore(STORE.adding, open ? '1' : '0');
  if (open) addPanel.render();
}
addToggle.addEventListener('click', () => { setAdding(addElement.hidden !== false); if (!addElement.hidden) addPanel.focusSearch(); });
document.addEventListener('keydown', event => {
  if (event.code !== 'KeyA' || event.ctrlKey || event.metaKey || event.altKey || typing() || walking) return;
  event.preventDefault();
  addToggle.click();
});
// Items dragged from the palette land where they are dropped on the plan.
planSvg.addEventListener('dragover', event => { if (event.dataTransfer?.types.some(type => type === ITEM_DRAG || type === SITE_DRAG)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } });
planSvg.addEventListener('drop', event => {
  const item = event.dataTransfer?.getData(ITEM_DRAG), feature = event.dataTransfer?.getData(SITE_DRAG);
  if (!item && !feature) return;
  event.preventDefault();
  if (item) plan.dropNewItem(item, event); else if (feature) plan.addSiteFeature(feature, event);
});

const guide = new Guide(element('guide'), {
  source: () => editor.source,
  commit: (next, caretLine) => { editor.commit(next, caretLine); plan.fit(); },
  toast,
  done: () => builder.render(),
});

const compassElement = document.querySelector<SVGSVGElement>('#compass');
if (!compassElement) throw new Error('index.html needs svg#compass.');
const northArrow = compass(compassElement);

const codeToggle = element<HTMLButtonElement>('code-toggle');
// The code and the builder each remember their own width.
const widthKey = (): string => (document.body.dataset['code'] === 'shown' ? STORE.codeWidth : STORE.builderWidth);
const leftPane = document.querySelector<HTMLElement>('.editor-pane'), workspace = document.querySelector<HTMLElement>('.workspace');
if (!leftPane || !workspace) throw new Error('index.html needs .workspace and .editor-pane.');
const leftSplitter = splitter(element('splitter'), workspace, leftPane, {
  read: () => Number(readStore(widthKey())) || null,
  write: width => writeStore(widthKey(), width === null ? '' : String(width)),
});
function setCode(shown: boolean): void {
  document.body.dataset['code'] = shown ? 'shown' : 'hidden';
  codeToggle.setAttribute('aria-pressed', String(shown));
  writeStore(STORE.code, shown ? 'shown' : 'hidden');
  leftSplitter.apply();
  if (shown) editor.shown.view.requestMeasure();
}
codeToggle.addEventListener('click', () => setCode(document.body.dataset['code'] !== 'shown'));
setCode(readStore(STORE.code) === 'shown');

const inspector = new Inspector(element('inspector'), {
  compiled: () => compiled,
  source: () => editor.source,
  commit: (next, caretLine) => editor.commit(next, caretLine),
  toast,
  addOpening: (type, side) => plan.addOpening(type, side),
  addItem: keyword => plan.addItem(keyword),
  hang: what => plan.hang(what),
  rotate: () => plan.rotateSelected(),
  remove: () => plan.removeSelected(),
  makeRoom: () => plan.makeRoom(),
  addRoomToGroup: () => plan.addRoomToSelectedGroup(),
  ungroup: () => plan.ungroupSelected(),
  close: () => plan.clearSelection(),
});

/** Source lines the selection draws from, outlined in the 3D view. */
function selectedLines(selection: PlanSelection | null): number[] {
  if (!selection || selection.kind === 'open') return [];
  return [selection.kind === 'wall' ? selection.spaceLine : selection.line];
}
function highlightSelection(): void {
  if (mode !== '3d' || !scene) return;
  scene.highlight(selectedLines(plan.current));
  // A selected wall can be dragged (not while walking).
  const selection = walking ? null : plan.current;
  scene.draggableWall = selection?.kind === 'wall' ? { floorIndex: selection.floorIndex, line: selection.spaceLine, side: selection.side } : null;
}

/** Redraws everything; resolves when the 3D view (if shown) is built. */
function refresh(): Promise<void> {
  let drawn = Promise.resolve();
  if (mode === '2d') plan.render(); else if (mode === 'elev') elevations.render(compiled, elevationStyle()); else drawn = updateScene();
  inspector.render();
  addPanel.render();
  builder.render();
  renderProblems();
  renderStatus();
  renderSignature();
  renderFloorChoice();
  return drawn;
}

// ------------------------------------------------------------------ problems, status, signature

function renderProblems(): void {
  const list = element('problems'), rulesStart = editor.rulesStart;
  const where = (line: number): string => (line >= rulesStart ? `Rules L${line - rulesStart + 1}` : `L${line + 1}`);
  const hints = compiled.preferences.missed.map(missed => ({ severity: 'hint', line: missed.line, message: `Preferred: ${missed.message}` }));
  const order = (severity: string): number => ['error', 'warn', 'info', 'hint'].indexOf(severity);
  list.innerHTML = [...compiled.diagnostics, ...hints].sort((a, b) => order(a.severity) - order(b.severity)).map(d => `<li><button type="button" class="problem ${d.severity}" data-line="${d.line}"><span class="sev" aria-label="${d.severity === 'info' ? 'spacing tip' : d.severity === 'hint' ? 'preference not met' : d.severity}">${d.severity === 'error' ? '✕' : d.severity === 'info' ? 'i' : d.severity === 'hint' ? '○' : '!'}</span><span class="ln">${where(d.line)}</span><span>${escapeHtml(d.message)}</span></button></li>`).join('');
  renderRulesSummary();
}

/** The Rules tab's label and head: how many preferences the plan meets, and which sets check it. */
function renderRulesSummary(): void {
  const { met, total } = compiled.preferences;
  element('rules-score').textContent = total ? `${met}/${total}` : '';
  element('tab-rules').title = total ? `Design rules: the plan meets ${met} of ${total} preferences` : 'Design rules';
  const { names, byDefault } = compiled.ruleSets;
  element('rules-sets').textContent = `Checked by ${names.join(' · ')}${byDefault ? ' (the default)' : ''}.`;
}

element('rules-builtin').innerHTML = Object.entries(RULE_SET_TEXT).map(([name, text]) => `<details><summary>${escapeHtml(name)}</summary><pre>${escapeHtml(text)}</pre></details>`).join('');
element('problems').addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest('[data-line]') : null;
  if (button instanceof HTMLElement) { editor.revealLine(Number(button.dataset['line'])); editor.focus(); }
});

function renderStatus(): void {
  const units = compiled.document.units;
  const floors = compiled.floors.filter(layout => layout.floor.width > 0).map(layout => {
    const rooms = layout.spaces.filter(p => p.space.kind === 'room' && p.beneath === undefined).reduce((total, p) => total + Math.max(0, p.clear.width) * Math.max(0, p.clear.height), 0);
    return `<span><b>${escapeHtml(layout.floor.label)}</b> ${formatDimension(layout.floor.width, units)} × ${formatDimension(layout.floor.depth, units)} · ${formatArea(layout.floor.width * layout.floor.depth, units)} gross · ${formatArea(rooms, units)} rooms</span>`;
  });
  const count = (severity: string): number => compiled.diagnostics.filter(d => d.severity === severity).length;
  const errors = count('error'), warnings = count('warn'), tips = count('info');
  floors.push(`<span>${errors ? `<b class="error-text">${errors} error${errors > 1 ? 's' : ''}</b>` : 'no errors'}${warnings ? ` · ${warnings} warning${warnings > 1 ? 's' : ''}` : ''}${tips ? ` · ${tips} spacing tip${tips > 1 ? 's' : ''}` : ''}</span>`);
  element('status').innerHTML = floors.join('');
}

function renderSignature(): void {
  const state = editor.code.view.state;
  const signature = signatureAt(state, state.selection.main.head);
  const bar = element('signature');
  if (!signature) { bar.innerHTML = '<span class="muted">Type a keyword; Ctrl+Space lists what fits here.</span>'; return; }
  bar.innerHTML = `<code>${signature.parts.map(part => `<span class="${part.active ? 'arg-active' : ''}">${escapeHtml(part.text)}</span>`).join(' ')}</code>${signature.doc ? `<span class="muted"> — ${escapeHtml(signature.doc)}</span>` : ''}`;
}

// ------------------------------------------------------------------ layers sidebar

const sheetSelect = element<HTMLSelectElement>('sheet');
sheetSelect.innerHTML = SHEETS.map(sheet => `<option value="${sheet.id}">${escapeHtml(sheet.name)}</option>`).join('') + '<option value="custom" disabled>Custom</option>';
element('layer-list').innerHTML = LAYERS.map(layer => `<li><label title="${escapeHtml(layer.doc)}"><input type="checkbox" data-layer="${layer.id}"> ${escapeHtml(layer.name)}</label></li>`).join('');

function syncLayerControls(): void {
  for (const box of document.querySelectorAll<HTMLInputElement>('[data-layer]')) box.checked = layers.has(box.dataset['layer'] as Layer);
  sheetSelect.value = sheetMatching(layers)?.id ?? 'custom';
  writeStore(STORE.layers, JSON.stringify([...layers]));
}
sheetSelect.addEventListener('change', () => {
  const sheet = SHEETS.find(candidate => candidate.id === sheetSelect.value);
  if (!sheet) return;
  layers.clear();
  for (const layer of sheet.layers) layers.add(layer);
  syncLayerControls();
  refresh();
});
element('layer-list').addEventListener('change', event => {
  const box = event.target;
  if (!(box instanceof HTMLInputElement) || !box.dataset['layer']) return;
  const layer = box.dataset['layer'] as Layer;
  if (box.checked) layers.add(layer); else layers.delete(layer);
  syncLayerControls();
  refresh();
});
const sidebar = element('sidebar'), sidebarToggle = element<HTMLButtonElement>('sidebar-toggle');
function setSidebar(open: boolean): void {
  sidebar.hidden = !open;
  sidebarToggle.setAttribute('aria-expanded', String(open));
  writeStore(STORE.sidebar, open ? '1' : '0');
}
sidebarToggle.addEventListener('click', () => setSidebar(sidebar.hidden !== false));

// ------------------------------------------------------------------ 2D / 3D

const floorChoice = element<HTMLSelectElement>('floor-choice'), cutaway = element<HTMLInputElement>('cutaway'), ceiling = element<HTMLInputElement>('ceiling'), evening = element<HTMLInputElement>('evening'), frameOnly = element<HTMLInputElement>('frame-only');
const walkButton = element<HTMLButtonElement>('walk'), walkHint = element('walk-hint');
const crosshair = element('crosshair'), aimLabel = element('aim');

/** The two states of a walk: looking (the dot points) or the mouse free for clicking and the side panel. */
function showLooking(looking: boolean): void {
  crosshair.hidden = !looking;
  if (!looking) aimLabel.hidden = true;
  // Keys must reach the walk, not a field or button left focused.
  else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  walkHint.innerHTML = looking
    ? '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <kbd>Shift</kbd> hurry · click selects what the dot is on · <kbd>E</kbd> free the mouse to edit · <kbd>Enter</kbd> at stairs'
    : '<kbd>E</kbd> look around · click things to change them in the side panel · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <kbd>Esc</kbd> stop walking';
}

/** "Door", "Sofa", "Living · wall": what the centre dot is on. */
function aimName(pick: { kind: string; floorIndex?: number; line: number }): string {
  const statement = statementAt(compiled.tree.statements, pick.line), spec = statement ? keywordSpec(statement.keyword) : null;
  if (!statement || !spec) return '';
  const name = statement.label && spec.label !== 'none' ? statement.label : nameOf(spec);
  return pick.kind === 'wall' ? `${name} · wall` : name;
}

// A picked dropdown or ticked box lets go of the keyboard, so E and WASD keep working while walking.
document.addEventListener('change', event => {
  if (walking && (event.target instanceof HTMLSelectElement || (event.target instanceof HTMLInputElement && event.target.type === 'checkbox'))) event.target.blur();
});

// In 3D the arrows move what is selected (the way they point on screen), or the view when nothing is.
const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
window.addEventListener('keydown', event => {
  const arrow = ARROWS[event.key];
  if (!arrow || mode !== '3d' || !scene || walking || typing() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  const selection = plan.current;
  if (selection && selection.kind !== 'open') plan.nudge(...scene.planDirection(...arrow), event.shiftKey);
  else scene.pan(...arrow, event.shiftKey);
});

window.addEventListener('keydown', event => {
  if (!walking || !scene || typing() || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'KeyE') {
    event.preventDefault();
    // Freeing the mouse selects what the dot was on, so its settings are ready.
    if (scene.isLooking) { scene.selectAimed(); scene.look(false); } else scene.look(true);
  } else if (event.code === 'Escape' && !scene.isLooking) scene.stopWalk();
});
let walking = false;
/** The level being walked: the one picked, or the ground floor (the way in) when every floor is shown. */
let walkLevel = 0;
/** Levels across every building, lowest first; each named after the first floor at that level. */
function levelChoices(): { level: number; label: string }[] {
  const levels = [...new Set(compiled.floors.map(layout => layout.floor.level))].sort((a, b) => a - b);
  return levels.map(level => ({ level, label: compiled.floors.find(layout => layout.floor.level === level)?.floor.label ?? `Level ${level}` }));
}
function renderFloorChoice(): void {
  const previous = floorChoice.value;
  const choices = levelChoices();
  const top = choices[choices.length - 1]?.level ?? 0;
  // Each floor alone, the building up to a floor, or all of it.
  floorChoice.innerHTML = `<option value="${top}">All floors</option>`
    + (choices.length > 1 ? choices.map(choice => `<option value="only:${choice.level}">Only ${escapeHtml(choice.label)}</option>`).join('')
      + choices.slice(0, -1).map(choice => `<option value="${choice.level}">Up to ${escapeHtml(choice.label)}</option>`).join('') : '');
  // Keep the choice while the floors stay the same; a different set of floors starts from all of them.
  const signature = choices.map(choice => `${choice.level}:${choice.label}`).join('|');
  const same = floorChoice.dataset['levels'] === signature;
  floorChoice.dataset['levels'] = signature;
  floorChoice.value = same && [...floorChoice.options].some(option => option.value === previous) ? previous : String(top);
}
const chosenOnly = (): boolean => floorChoice.value.startsWith('only:');
const chosenLevel = (): number => Number(floorChoice.value.replace('only:', '') || levelChoices().at(-1)?.level || 0);
async function updateScene(): Promise<void> {
  if (!scene) {
    const { PlanScene: SceneClass } = await import('../view3d/scene.ts');
    if (scene) return;
    scene = new SceneClass(element('scene'));
    scene.resize();
  }
  scene.onWalkEnd = () => { walking = false; walkHint.hidden = true; walkHud.hide(); walkButton.textContent = 'Walk'; showLooking(false); void updateScene(); };
  scene.onLookChange = showLooking;
  scene.onAim = pick => {
    const label = pick ? aimName(pick) : '';
    aimLabel.textContent = label;
    aimLabel.hidden = !label;
  };
  scene.onWalkMove = (x, z, dirX, dirZ) => walkHud.update(compiled, compiled.floors.findIndex(layout => layout.floor.level === walkLevel), x, z, dirX, dirZ);
  scene.setLookSpeed(Number(lookSpeed.value));
  scene.onPick = pick => plan.selectPick(pick);
  scene.onHeading = heading => { if (mode === '3d') northArrow.face(heading); };
  scene.onItemDrag = (floorIndex, line, dx, dz, constrain) => plan.moveItemBy(floorIndex, line, dx, dz, constrain);
  scene.dragSpot = (floorIndex, line, dx, dz, constrain) => plan.dragSpot(floorIndex, line, dx, dz, constrain);
  scene.onWallDrag = (floorIndex, line, side, delta) => plan.moveRoomWall(floorIndex, line, side, delta);
  scene.update(compiled, { layers, topLevel: walking ? walkLevel : chosenLevel(), only: !walking && chosenOnly(), cutaway: walking ? false : cutaway.checked, evening: evening.checked, ceilings: walking && ceiling.checked, roof: ceiling.checked, frame: !walking && frameOnly.checked });
  highlightSelection();
}
/** Covers the drawing while something slow happens, and lets the cover paint before the work blocks the page. */
async function withLoading(message: string, work: () => void | Promise<void>): Promise<void> {
  const cover = element('loading'), text = cover.querySelector('.loading-text');
  if (!text) throw new Error('#loading needs .loading-text.');
  text.textContent = message;
  cover.hidden = false;
  const shown = performance.now();
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  try {
    await work();
  } finally {
    // Long enough to be read rather than flash.
    setTimeout(() => { cover.hidden = true; }, Math.max(0, 300 - (performance.now() - shown)));
  }
}
const LOADING: Readonly<Record<Mode, string>> = { '2d': 'Drawing the plan…', elev: 'Drawing the elevations…', '3d': 'Building the 3D view…' };
function setMode(next: Mode): void {
  const changed = next !== document.body.dataset['mode'];
  mode = next;
  writeStore(STORE.mode, next);
  document.body.dataset['mode'] = next;
  // Plan north is up in 2D; the 3D view turns the compass as it is drawn.
  if (next === '2d') northArrow.face(0);
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset['mode'] === next));
  if (changed) void withLoading(LOADING[next], refresh);
  else void refresh();
}
for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-mode]')) button.addEventListener('click', () => { const next = button.dataset['mode']; setMode(next === '3d' || next === 'elev' ? next : '2d'); });
floorChoice.addEventListener('change', () => void updateScene());
// Cut walls have nothing above them, so the ceiling choice only applies to full walls.
const ceilingFollowsCut = (): void => { ceiling.disabled = cutaway.checked; };
cutaway.addEventListener('change', () => { ceilingFollowsCut(); void updateScene(); });
ceiling.addEventListener('change', () => void updateScene());
ceilingFollowsCut();
evening.addEventListener('change', () => void updateScene());
frameOnly.addEventListener('change', () => void updateScene());
const minimap = element<HTMLCanvasElement>('minimap'), walkHud = new WalkHud(minimap, element('stair-prompt'));
const lookSpeed = element<HTMLInputElement>('look-speed');
lookSpeed.value = readStore(STORE.look) ?? lookSpeed.value;
lookSpeed.addEventListener('input', () => { writeStore(STORE.look, lookSpeed.value); scene?.setLookSpeed(Number(lookSpeed.value)); });
/** Takes the stair offered: the other floor, at the stair's other end. */
async function takeStair(target: StairTarget): Promise<void> {
  walkLevel = target.level;
  await withLoading(`Going to ${target.label}…`, async () => {
    await updateScene();
    scene?.walkTo(compiled, target.floorIndex, target.x, target.z, target.lookX, target.lookZ);
  });
}
window.addEventListener('keydown', event => {
  if (!walking || typing() || (event.code !== 'Enter' && event.code !== 'Backspace')) return;
  // Never let Enter press a focused button (Stop walking) while walking.
  event.preventDefault();
  const target = event.code === 'Enter' ? walkHud.up ?? walkHud.down : walkHud.down;
  if (target) void takeStair(target);
}, { capture: true });
walkButton.addEventListener('click', async () => {
  if (walking) { scene?.stopWalk(); return; }
  const top = levelChoices().at(-1)?.level ?? 0;
  walkLevel = chosenLevel() === top && compiled.floors.some(layout => layout.floor.level === 0) ? 0 : chosenLevel();
  walking = true;
  await withLoading('Stepping inside…', () => updateScene());
  if (!scene) return;
  scene.walk(compiled, Math.max(0, compiled.floors.findIndex(layout => layout.floor.level === walkLevel)));
  walkHint.hidden = false;
  showLooking(false);
  walkButton.textContent = 'Stop walking';
  walkButton.blur();
  scene.look(true);
});
element('scene-fit').addEventListener('click', () => scene?.frame());
const handButtons = [...document.querySelectorAll<HTMLButtonElement>('.hand-toggle')];
for (const button of handButtons) button.addEventListener('click', () => setHandLocked(button.getAttribute('aria-pressed') !== 'true'));
onHandLocked(on => { for (const button of handButtons) button.setAttribute('aria-pressed', String(on)); });

element('zoom-in').addEventListener('click', () => plan.zoom(1 / 1.25));
element('zoom-out').addEventListener('click', () => plan.zoom(1.25));
element('zoom-fit').addEventListener('click', () => plan.fit());

// ------------------------------------------------------------------ files, share, export

/** Saves a file: a download in the browser, a Save dialog in the desktop app. False when the dialog was cancelled. */
async function download(name: string, blob: Blob): Promise<boolean> {
  if (desktop.isDesktop) {
    const saved = await desktop.saveExport(name, blob);
    if (saved) toast(`Saved ${saved}`);
    return saved !== null;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  return true;
}
const planName = (): string => (compiled.floors[0]?.floor.label ?? 'plan').toLowerCase().replace(/[^a-z0-9]+/g, '-');
element('export-svg').addEventListener('click', () => download(`${planName()}.svg`, new Blob([renderStandalone(compiled, layers)], { type: 'image/svg+xml' })).catch(failed));
element('export-elevations').addEventListener('click', () => download(`${planName()}-elevations.svg`, new Blob([renderElevationsStandalone(compiled, undefined, undefined, elevationStyle())], { type: 'image/svg+xml' })).catch(failed));
const elevRender = element<HTMLInputElement>('elev-render'), elevEvening = element<HTMLInputElement>('elev-evening');
function elevationStyle(): { render: boolean; evening: boolean } { return { render: elevRender.checked, evening: elevEvening.checked }; }
for (const box of [elevRender, elevEvening]) box.addEventListener('change', () => elevations.render(compiled, elevationStyle()));
element('export-glb').addEventListener('click', async () => {
  if (!scene) await updateScene();
  if (!scene) return;
  if (await download(`${planName()}.glb`, await scene.exportGlb()) && !desktop.isDesktop) toast('Downloaded the 3D model (.glb)');
});
/** The desktop app's open file: Ctrl+S writes back to it. */
let planPath: string | null = null;
const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;
function openedPlan(opened: desktop.OpenedPlan): void {
  planPath = opened.path;
  // A plan opened at launch replaces the first-run "Start a project" choice.
  if (templatesDialog.open) templatesDialog.close();
  editor.replaceAll(opened.text);
  plan.fit();
  document.title = `${fileName(opened.path)} · Floorscript`;
  toast(`Opened ${opened.path} · Ctrl+Z goes back`);
}
async function savePlan(): Promise<void> {
  if (!desktop.isDesktop) { void download(`${planName()}${FILE_EXTENSION}`, new Blob([editor.source], { type: 'text/plain' })); return; }
  const saved = await desktop.savePlan(planPath, `${planName()}${FILE_EXTENSION}`, editor.source);
  if (!saved) return;
  planPath = saved;
  document.title = `${fileName(saved)} · Floorscript`;
  toast(`Saved ${saved}`);
}
const failed = (error: unknown): void => toast(error instanceof Error ? error.message : String(error));
element('save-file').addEventListener('click', () => savePlan().catch(failed));
const fileInput = element<HTMLInputElement>('open-input');
element('open-file').addEventListener('click', () => {
  if (desktop.isDesktop) desktop.openPlan().then(opened => { if (opened) openedPlan(opened); }).catch(failed);
  else fileInput.click();
});
if (desktop.isDesktop) {
  desktop.launchPlan().then(opened => { if (opened) openedPlan(opened); }).catch(failed);
  // Other sites open in the system browser; the app's own pages (docs, examples) stay in the window.
  document.addEventListener('click', event => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || new URL(link.href).origin === location.origin) return;
    event.preventDefault();
    desktop.openExternal(link.href).catch(failed);
  });
}
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  editor.replaceAll(await file.text());
  plan.fit();
  toast(`Opened ${file.name} · Ctrl+Z goes back`);
  fileInput.value = '';
});
element('share').addEventListener('click', async () => {
  const url = `${location.href.split('#')[0]}${SHARE_PREFIX}${encodeSource(editor.source)}`;
  history.replaceState(null, '', url);
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('The link is in the address bar'); }
});

// ------------------------------------------------------------------ templates

const templatesDialog = element<HTMLDialogElement>('templates-dialog');
/** A thumbnail shows the lowest floors only: a tower's twelve would be specks. */
const THUMBNAIL_FLOORS = 3;
function renderTemplates(): void {
  const blank = '<li><button type="button" class="template-card blank" data-template="new"><span class="thumb">＋</span><span class="name">New blank project</span><span class="desc">Start from an empty lot, step by step: the lot, the building, then rooms.</span></button></li>';
  const card = (template: Template): string => `<li><button type="button" class="template-card" data-template="${template.id}"><span class="thumb" aria-hidden="true"></span><span class="name">${escapeHtml(template.name)}</span><span class="desc">${escapeHtml(template.description)}</span></button></li>`;
  element('template-grid').innerHTML = TEMPLATE_GROUPS.map((group, index) => `<section aria-labelledby="template-group-${group.id}">
    <h3 id="template-group-${group.id}" class="template-group">${escapeHtml(group.name)}</h3>
    <ul class="template-grid">${index === 0 ? blank : ''}${TEMPLATES.filter(template => template.group === group.id).map(card).join('')}</ul>
  </section>`).join('');
  drawTemplateThumbnails().catch(failed);
}
/** One thumbnail per task, after the dialog is open: the large buildings take a few hundred ms each. */
async function drawTemplateThumbnails(): Promise<void> {
  const layers = new Set<Layer>(['site', 'structure', 'openings', 'labels', 'finishes', 'furniture', 'fixtures']);
  for (const template of TEMPLATES) {
    await new Promise(resolve => setTimeout(resolve));
    const thumb = element('template-grid').querySelector(`[data-template="${template.id}"] .thumb`);
    if (!thumb) throw new Error(`The start dialog has no card for the template "${template.id}".`);
    const compiled = compile(template.source);
    thumb.innerHTML = renderStandalone(compiled, layers, LIGHT_PALETTE, 4, compiled.floors.slice(0, THUMBNAIL_FLOORS).map((_, index) => index));
  }
}
const snapButton = element('snap-toggle');
function setSnapping(on: boolean): void {
  plan.snapping = on;
  snapButton.setAttribute('aria-pressed', String(on));
  writeStore(STORE.snap, on ? 'on' : 'off');
}
snapButton.addEventListener('click', () => { setSnapping(!plan.snapping); toast(plan.snapping ? 'Snapping on' : 'Snapping off'); });
setSnapping(readStore(STORE.snap) !== 'off');
const drawButton = element('draw-room');
drawButton.addEventListener('click', () => plan.setDrawing(!plan.isDrawing));
plan.onDrawingChange = on => drawButton.setAttribute('aria-pressed', String(on));
element('templates').addEventListener('click', () => { if (!element('template-grid').childElementCount) renderTemplates(); templatesDialog.showModal(); });
element('template-grid').addEventListener('click', event => {
  const card = event.target instanceof Element ? event.target.closest('[data-template]') : null;
  if (card instanceof HTMLElement && card.dataset['template'] === 'new') {
    templatesDialog.close();
    setCode(false);
    setMode('2d');
    guide.start();
    return;
  }
  const template = card instanceof HTMLElement ? TEMPLATES.find(candidate => candidate.id === card.dataset['template']) : undefined;
  if (!template) return;
  templatesDialog.close();
  void withLoading(`Opening ${template.name}…`, () => {
    editor.replaceAll(template.source);
    plan.fit();
    toast(`Loaded "${template.name}" · Ctrl+Z goes back`);
  });
});

// ------------------------------------------------------------------ help (generated from the schema)

function renderHelp(): void {
  const groups = Object.keys(KEYWORD_GROUP_TITLES) as KeywordGroup[];
  element('help-reference').innerHTML = groups.map(group => {
    const specs = KEYWORDS.filter(spec => spec.group === group);
    if (!specs.length) return '';
    return `<h3>${KEYWORD_GROUP_TITLES[group]}</h3><table>${specs.map(spec => `<tr><td><code>${escapeHtml(signatureOf(spec))}</code>${spec.props.length ? `<div class="props">${spec.props.map(p => `<code title="${escapeHtml(p.doc)}">${escapeHtml(p.name)}</code>`).join(' ')}</div>` : ''}</td><td>${escapeHtml(spec.doc)}</td></tr>`).join('')}</table>`;
  }).join('');
  element('help-catalog-count').textContent = String(CATALOG.length);
}
/** Tidies the text, as one undo step. */
function beautifyCode(): void {
  try {
    const next = beautify(editor.source);
    if (next === editor.source) { toast('Already tidy'); return; }
    editor.commit(next, null);
    toast('Tidied · Ctrl+Z brings it back');
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
  }
}
element('beautify').addEventListener('click', beautifyCode);
const helpDialog = element<HTMLDialogElement>('help-dialog');
element('help').addEventListener('click', () => { if (!element('help-reference').childElementCount) renderHelp(); helpDialog.showModal(); });
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) button.addEventListener('click', () => button.closest('dialog')?.close());
document.addEventListener('keydown', event => {
  const typing = document.activeElement?.closest('.cm-editor') || document.activeElement instanceof HTMLInputElement;
  if (event.key === '?' && !typing && !helpDialog.open) { event.preventDefault(); if (!element('help-reference').childElementCount) renderHelp(); helpDialog.showModal(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); element('save-file').click(); }
  if (event.shiftKey && event.altKey && event.code === 'KeyF') { event.preventDefault(); beautifyCode(); }
});

// ------------------------------------------------------------------ toast

let toastTimer = 0;
function toast(message: string): void {
  const box = document.getElementById('toast');
  if (!box) return;
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => box.classList.remove('show'), 2600);
}

// ------------------------------------------------------------------ boot

syncLayerControls();
setSidebar(readStore(STORE.sidebar) !== '0' && window.innerWidth > 900);
setAdding(readStore(STORE.adding) === '1');
setMode(mode);
Object.assign(window, { __floorscript: { compiled: () => compiled, editor, plan, scene: () => scene } });

if (!readStore(STORE.source) && !location.hash.startsWith(SHARE_PREFIX)) {
  renderTemplates();
  templatesDialog.showModal();
}
