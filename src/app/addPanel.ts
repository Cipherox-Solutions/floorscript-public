/**
 * The add panel on the left of the drawing: what can be added follows the selection (in a room, openings and
 * furniture; on a floor or the plot, rooms and outdoor things). Click to add, or drag furniture and outdoor
 * things onto the plan.
 */
import { CATALOG, SITE_FEATURES, madeFor, offeredIn, type CatalogEntry, type RoomKind } from '../engine/catalog.ts';
import { previewCard, previewOf, previewSpace } from './preview.ts';

/** The type of the drag data carrying an item keyword from the panel. */
export const ITEM_DRAG = 'text/floorscript-item';
/** The type of the drag data carrying an outdoor feature keyword. */
export const SITE_DRAG = 'text/floorscript-site';

/** A room ready to drop in: its keyword, name and usual size in feet. */
export interface RoomPreset { readonly label: string; readonly keyword: 'space' | 'stair' | 'balcony' | 'void'; readonly width: number; readonly depth: number }

export const ROOM_PRESETS: readonly RoomPreset[] = [
  { label: 'Room', keyword: 'space', width: 12, depth: 12 }, { label: 'Bedroom', keyword: 'space', width: 13, depth: 12 }, { label: 'Bathroom', keyword: 'space', width: 8, depth: 6 },
  { label: 'Kitchen', keyword: 'space', width: 12, depth: 10 }, { label: 'Living room', keyword: 'space', width: 16, depth: 14 }, { label: 'Dining', keyword: 'space', width: 12, depth: 12 },
  { label: 'Study', keyword: 'space', width: 10, depth: 10 }, { label: 'Laundry', keyword: 'space', width: 7, depth: 6 }, { label: 'Garage', keyword: 'space', width: 12, depth: 20 },
  { label: 'Hall', keyword: 'space', width: 6, depth: 12 }, { label: 'Stair', keyword: 'stair', width: 4, depth: 14 }, { label: 'Balcony', keyword: 'balcony', width: 10, depth: 5 },
  { label: 'Open to below', keyword: 'void', width: 10, depth: 10 },
];

/** Where an addition would go, from the selection. */
export type AddContext =
  | { readonly kind: 'room'; readonly name: string; readonly roomKind: RoomKind }
  | { readonly kind: 'group'; readonly name: string }
  | { readonly kind: 'floor'; readonly name: string };

export interface AddPanelHost {
  context(): AddContext;
  addItem(keyword: string): void;
  addSiteFeature(keyword: string): void;
  addRoom(preset: RoomPreset): void;
  addGroup(): void;
  addRoomToGroup(): void;
  addOpening(type: 'window' | 'door' | 'open'): void;
  close(): void;
}

const escape = (text: string): string => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
const button = (attributes: string, label: string, title: string, draggable = false): string => `<button type="button" class="palette-item"${draggable ? ' draggable="true"' : ''} ${attributes} aria-description="${escape(title)}">${escape(label)}</button>`;
const section = (title: string, buttons: readonly string[], open = true): string =>
  (buttons.length ? `<details class="add-section"${open ? ' open' : ''}><summary>${escape(title)}</summary><div class="palette-grid">${buttons.join('')}</div></details>` : '');

export class AddPanel {
  private readonly host: AddPanelHost;
  private readonly title: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly panel: HTMLElement;
  private shown = '';
  /** The picture of whatever the pointer or keyboard is on, beside the panel. */
  private readonly card = document.createElement('div');

  constructor(panel: HTMLElement, host: AddPanelHost) {
    this.panel = panel;
    this.host = host;
    const title = panel.querySelector<HTMLElement>('.add-title'), search = panel.querySelector<HTMLInputElement>('input[type="search"]'), list = panel.querySelector<HTMLElement>('.add-list');
    if (!title || !search || !list) throw new Error('The add panel needs .add-title, a search field and .add-list.');
    this.title = title;
    this.search = search;
    this.list = list;
    this.card.className = 'add-preview';
    this.card.hidden = true;
    document.body.append(this.card);
    for (const type of ['pointerover', 'focusin'] as const) this.list.addEventListener(type, event => this.picture(event.target));
    for (const type of ['pointerleave', 'focusout', 'dragstart', 'click'] as const) this.list.addEventListener(type, () => { this.card.hidden = true; });
    panel.addEventListener('click', event => this.onClick(event));
    search.addEventListener('input', () => this.render());
    panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); this.host.close(); } });
    panel.addEventListener('dragstart', event => {
      const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-item-key],[data-site-key]') : null;
      if (!card || !event.dataTransfer) return;
      const { itemKey, siteKey } = card.dataset;
      event.dataTransfer.setData(itemKey ? ITEM_DRAG : SITE_DRAG, itemKey ?? siteKey ?? '');
      event.dataTransfer.effectAllowed = 'copy';
    });
  }

  focusSearch(): void { this.search.focus(); }

  hidePreview(): void { this.card.hidden = true; }

  private picture(target: EventTarget | null): void {
    const pointed = target instanceof Element ? target.closest<HTMLElement>('button') : null;
    if (!pointed) return;
    const { itemKey, siteKey, room, openingType } = pointed.dataset;
    const preset = room === undefined ? undefined : ROOM_PRESETS[Number(room)];
    const preview = preset ? previewSpace(preset.keyword, preset.label, preset.width, preset.depth) : previewOf(itemKey ?? siteKey ?? (openingType === 'open' ? '' : openingType ?? ''));
    if (!preview) { this.card.hidden = true; return; }
    this.card.replaceChildren(previewCard(preview));
    this.card.hidden = false;
    const edge = this.panel.getBoundingClientRect().right, at = pointed.getBoundingClientRect().top;
    this.card.style.left = `${edge + 8}px`;
    this.card.style.top = `${Math.max(8, Math.min(at - 40, window.innerHeight - this.card.offsetHeight - 8))}px`;
  }

  /** Redraws when the context or the search changed (kept otherwise, so open sections and scroll stay). */
  render(): void {
    if (this.panel.hidden) return;
    const context = this.host.context(), wanted = this.search.value.trim().toLowerCase();
    const state = `${context.kind}|${context.name}|${context.kind === 'room' ? context.roomKind : ''}|${wanted}`;
    if (state === this.shown) return;
    this.shown = state;
    this.title.textContent = context.kind === 'floor' ? `Add to ${context.name}` : `Add in ${context.name}`;
    const matches = (...words: string[]): boolean => !wanted || words.join(' ').toLowerCase().includes(wanted);
    const items = (entries: readonly CatalogEntry[]): string[] => entries.filter(entry => matches(entry.name, entry.keyword, entry.layer))
      .map(entry => button(`data-item-key="${entry.keyword}"`, entry.name, entry.doc, true));
    const rooms = section('Rooms', ROOM_PRESETS.map((preset, index) => ({ preset, index })).filter(({ preset }) => matches(preset.label, preset.keyword, 'room'))
      .map(({ preset, index }) => button(`data-room="${index}"`, preset.label, `${preset.width}ft × ${preset.depth}ft`)).concat(matches('group') ? [button('data-act="group"', 'Group', 'An area rooms share, with no walls of its own')] : []));
    const outdoor = section('Outdoors', SITE_FEATURES.filter(feature => matches(feature.name, feature.keyword, 'outdoor')).map(feature => button(`data-site-key="${feature.keyword}"`, feature.name, feature.doc, true)), context.kind === 'floor');
    let html: string;
    if (context.kind === 'room') {
      html = section('Openings', (['door', 'window', 'open'] as const).filter(type => matches(type, 'opening')).map(type => button(`data-opening-type="${type}"`, type === 'open' ? 'No wall' : type === 'door' ? 'Door' : 'Window', 'On the selected wall, or a wall of this room')))
        + (['furniture', 'fixtures', 'electrical'] as const).map(layer => section(layer[0]?.toUpperCase() + layer.slice(1), items(CATALOG.filter(entry => entry.layer === layer && offeredIn(entry, context.roomKind)).sort((a, b) => Number(madeFor(b, context.roomKind)) - Number(madeFor(a, context.roomKind)))))).join('')
        + section('Other things', items(CATALOG.filter(entry => !offeredIn(entry, context.roomKind))), !!wanted);
    } else if (context.kind === 'group') {
      html = section('In this group', matches('room') ? [button('data-act="room-in-group"', 'Room inside', 'Another room that shares the group')] : [])
        + '<p class="inspect-hint">Rooms added here share the group. Select something else to add elsewhere.</p>';
    } else {
      html = rooms + outdoor + (wanted ? section('Furniture and fixtures', items(CATALOG)) : '<p class="inspect-hint">Select a room to add doors, windows and furniture.</p>');
    }
    this.list.innerHTML = html || '<p class="inspect-hint">Nothing by that name.</p>';
  }

  private onClick(event: Event): void {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null;
    if (!target) return;
    const { act, itemKey, siteKey, room, openingType } = target.dataset;
    if (act === 'close') this.host.close();
    else if (act === 'group') this.host.addGroup();
    else if (act === 'room-in-group') this.host.addRoomToGroup();
    else if (itemKey) this.host.addItem(itemKey);
    else if (siteKey) this.host.addSiteFeature(siteKey);
    else if (openingType === 'door' || openingType === 'window' || openingType === 'open') this.host.addOpening(openingType);
    else if (room !== undefined) { const preset = ROOM_PRESETS[Number(room)]; if (preset) this.host.addRoom(preset); }
  }
}
