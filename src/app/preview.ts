/**
 * "What will this add?": a card with a picture, size and description, shown beside the code suggestions and on
 * the add panel. Each preview is a tiny plan holding just that thing.
 */
import { CATALOG_BY_KEYWORD, SITE_FEATURES } from '../engine/catalog.ts';
import { compile } from '../engine/compile.ts';
import { formatDimension } from '../engine/units.ts';
import type { Shown } from '../view3d/thumbnail.ts';

export interface Preview { readonly title: string; readonly doc: string; readonly plan: string; readonly shown: Shown }

const room = (width: number, depth: number, inside: string): string => `plot 60ft 60ft\n  floor "F" ${width}ft ${depth}ft\n    space "R" fill fill\n${inside}`;
const floorOf = (width: number, depth: number, line: string): string => `plot 60ft 60ft\n  floor "F" ${width}ft ${depth}ft\n    ${line}\n`;
const capital = (word: string): string => `${word[0]?.toUpperCase()}${word.slice(1)}`;

/** A room preset or kind of space at a size. */
export const previewSpace = (keyword: 'space' | 'stair' | 'balcony' | 'void', title: string, width: number, depth: number): Preview => ({
  title, doc: `${width}ft × ${depth}ft`, shown: 'floor',
  plan: floorOf(width, depth, `${keyword} "R" fill fill${keyword === 'stair' ? ' up n' : keyword === 'space' ? '\n      door s 3ft' : ''}`),
});

const OPENING_SETTINGS: Readonly<Record<string, readonly string[]>> = { door: ['style', 'material'], window: ['frame', 'grill'], glass: [], halfwall: [] };
const STAIR_SETTINGS: readonly string[] = ['type', 'material', 'rail', 'curve', 'under', 'risers'];

/** The preview of a keyword, or of one value of one of its settings; null when there is nothing to picture. */
export function previewOf(keyword: string, setting?: { readonly name: string; readonly value: string }): Preview | null {
  const named = (name: string): string => (setting ? `${name}: ${setting.name} ${setting.value}` : name);
  const entry = CATALOG_BY_KEYWORD.get(keyword);
  if (entry) {
    let words = '';
    if (setting) {
      if (setting.name === 'style' && entry.styles?.[setting.value]) words = ` style ${setting.value}`;
      else if (entry.presets?.[setting.value]) words = ` ${setting.value}`;
      else return null;
    }
    const line = entry.mount === 'wall' ? `${keyword} n at 10ft${words}` : `${keyword}${words}`;
    const inside = `${entry.rooms?.[0] ? `      kind ${entry.rooms[0]}\n` : ''}      ${entry.layer}\n        ${line}\n`;
    const doc = setting?.name === 'style' ? entry.styles?.[setting.value]?.doc ?? entry.doc : entry.doc;
    return { title: named(entry.name), doc, plan: room(30, 30, inside), shown: 'item' };
  }
  const feature = SITE_FEATURES.find(each => each.keyword === keyword);
  if (feature) return setting ? null : { title: feature.name, doc: feature.doc, plan: `plot 60ft 60ft\n  ${keyword} at 20ft 20ft\n`, shown: 'site' };
  if (keyword === 'stair') {
    if (setting && !STAIR_SETTINGS.includes(setting.name)) return null;
    const spiral = setting?.value === 'spiral', turning = setting?.name === 'type' && setting.value !== 'straight';
    const [width, depth] = spiral ? [6, 6] : turning ? [8, 12] : [4, 14];
    return { title: named('Stair'), doc: 'A stair to the floor above.', shown: 'floor', plan: floorOf(width, depth, `stair "S" fill fill up n${setting ? ` ${setting.name} ${setting.value}` : ''}`) };
  }
  const settings = OPENING_SETTINGS[keyword];
  if (!settings || (setting && !settings.includes(setting.name))) return null;
  const wide = setting?.value === 'garage' ? 9 : setting?.value === 'double' || setting?.value === 'french' ? 5 : keyword === 'window' ? 4 : 3;
  const line = keyword === 'halfwall' ? 'halfwall s 3ft' : `${keyword} s ${wide}ft${setting ? ` ${setting.name} ${setting.value}` : ''}`;
  return { title: named(capital(keyword)), doc: `On a wall of a room: ${line}`, shown: 'floor', plan: room(wide + 4, 6, `      ${line}\n`) };
}

/** The card; its picture is drawn after it is on screen, since the 3D code loads on first use. */
export function previewCard(preview: Preview): HTMLElement {
  const card = document.createElement('div');
  card.className = 'preview-card';
  const picture = document.createElement('img');
  picture.alt = preview.title;
  picture.width = 260;
  picture.height = 180;
  const title = document.createElement('strong');
  title.textContent = preview.title;
  const size = document.createElement('span');
  size.className = 'preview-size';
  const doc = document.createElement('p');
  doc.textContent = preview.doc;
  card.append(picture, title, size, doc);
  if (preview.shown !== 'floor') {
    const compiled = compile(preview.plan), units = compiled.document.units;
    const item = preview.shown === 'item' ? compiled.floors[0]?.items[0] : undefined;
    const box = item ? { width: item.width, height: item.depth } : compiled.site[0]?.rect;
    if (box) size.textContent = `${formatDimension(box.width, units)} × ${formatDimension(box.height, units)}`;
  }
  void import('../view3d/thumbnail.ts').then(({ thumbnail }) => { picture.src = thumbnail(preview.plan, preview.shown); })
    .catch((error: unknown) => { picture.replaceWith(`No picture: ${error instanceof Error ? error.message : String(error)}`); });
  return card;
}
