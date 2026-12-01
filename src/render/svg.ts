import { arrangePanels, extentsOf, type Compiled, type Extents, type Panel } from '../engine/compile.ts';
import { standsAlone, footprintRects, openAreasOf, openingOf, wallBand, type Boundary, type PlacedItem, type PlacedOpening, type PlacedSiteItem, type PlacedSpace, type WallBand, type WallRun } from '../engine/layout.ts';
import { BURIED_FEATURES, MATERIAL_BY_KEYWORD, MATERIALS, type Material } from '../engine/catalog.ts';
import type { Finish, Point, Side } from '../engine/model.ts';
import type { StairPlan } from '../engine/stairs.ts';
import type { Layer } from '../engine/sheets.ts';
import { clamp, formatArea, formatDimension, nearlyEqual } from '../engine/units.ts';
import { standingStretches } from '../engine/cuts.ts';

export interface Palette {
  readonly ink: string; readonly muted: string; readonly wall: string; readonly room: string; readonly paper: string;
  readonly grid: string; readonly gridMajor: string; readonly plot: string; readonly plotFill: string; readonly dim: string;
  readonly hatch: string; readonly column: string; readonly fixture: string; readonly furniture: string; readonly furnitureFill: string;
  readonly electrical: string; readonly accent: string; readonly error: string;
}

export const LIGHT_PALETTE: Palette = {
  ink: '#1c1c1f', muted: '#6c6c72', wall: '#26262b', room: '#ffffff', paper: '#faf9f6', grid: '#ece9e2', gridMajor: '#dcd8cd',
  plot: '#5d8a4e', plotFill: 'rgba(93,138,78,.06)', dim: '#85858c', hatch: '#d99a9a', column: '#0f0f12', fixture: '#5b6b7a',
  furniture: '#7a5c3e', furnitureFill: '#f4ede4', electrical: '#c2410c', accent: '#2f6fde', error: '#c62828',
};

export interface Selection {
  readonly wall?: { readonly floorIndex: number; readonly spaceIndex: number; readonly side: Side };
  readonly line?: number;
}
export interface DropHint { readonly floorIndex: number; readonly spaceIndex: number }
export interface OpenHint { readonly floorIndex: number; readonly index: number }

export interface RenderOptions {
  readonly layers: ReadonlySet<Layer>;
  readonly palette: Palette;
  /** Drag handles, the grid and the selection; off for export and thumbnails. */
  readonly interactive: boolean;
  readonly selection?: Selection | null;
  readonly dropTarget?: DropHint | null;
  readonly openArea?: OpenHint | null;
  readonly floorIndexes?: readonly number[];
}

export interface RenderedSheet { readonly svg: string; readonly panels: readonly Panel[]; readonly extents: Extents }

const r3 = (value: number): number => Math.round(value * 1000) / 1000;
const escapeXml = (text: string): string => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
const SCALE_FREE = 'vector-effect="non-scaling-stroke"';
const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, px: number, extra = ''): string =>
  `<line x1="${r3(x1)}" y1="${r3(y1)}" x2="${r3(x2)}" y2="${r3(y2)}" stroke="${stroke}" stroke-width="${px}" ${SCALE_FREE} ${extra}/>`;
const rect = (x: number, y: number, width: number, height: number, extra: string): string =>
  `<rect x="${r3(x)}" y="${r3(y)}" width="${r3(Math.max(0, width))}" height="${r3(Math.max(0, height))}" ${extra}/>`;
const text = (x: number, y: number, size: number, content: string, extra = '', anchor = 'middle'): string =>
  `<text x="${r3(x)}" y="${r3(y)}" font-size="${r3(size)}" text-anchor="${anchor}" dominant-baseline="middle" ${extra}>${escapeXml(content)}</text>`;

function darker(hex: string, amount = 0.18): string {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number): number => Math.round(((value >> shift) & 255) * (1 - amount));
  return `#${[16, 8, 0].map(shift => channel(shift).toString(16).padStart(2, '0')).join('')}`;
}

/** One SVG pattern per patterned material, sized in feet. */
function materialPattern(material: Material): string {
  const id = `fs-m-${material.keyword}`, c = material.color, line = darker(c);
  switch (material.pattern) {
    case 'planks': return `<pattern id="${id}" width="6" height="0.5" patternUnits="userSpaceOnUse"><rect width="6" height="0.5" fill="${c}"/><path d="M0 0.5H6M2.5 0V0.5" stroke="${line}" stroke-width="0.03"/></pattern>`;
    case 'tiles': return `<pattern id="${id}" width="1" height="1" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="${c}"/><path d="M0 0H1M0 0V1" stroke="${line}" stroke-width="0.03"/></pattern>`;
    case 'large-tiles': return `<pattern id="${id}" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="${c}"/><path d="M0 0H2M0 0V2" stroke="${line}" stroke-width="0.03"/></pattern>`;
    case 'speckle': return `<pattern id="${id}" width="1.5" height="1.5" patternUnits="userSpaceOnUse"><rect width="1.5" height="1.5" fill="${c}"/><circle cx="0.3" cy="0.4" r="0.05" fill="${line}"/><circle cx="1.1" cy="0.9" r="0.04" fill="${line}"/><path d="M0.2 1.3L0.9 1.1L1.4 1.35" stroke="${line}" stroke-width="0.02" fill="none"/></pattern>`;
    case 'bricks': return `<pattern id="${id}" width="0.75" height="0.25" patternUnits="userSpaceOnUse"><rect width="0.75" height="0.25" fill="${c}"/><path d="M0 0H0.75M0.375 0V0.125M0 0.125H0.75M0 0.125V0.25" stroke="${line}" stroke-width="0.02"/></pattern>`;
    case 'plain': return '';
  }
}

export function materialFill(keyword: Finish | null, palette: Palette): string {
  const material = keyword ? MATERIAL_BY_KEYWORD.get(keyword) : undefined;
  if (!material) return palette.room;
  return material.pattern === 'plain' ? material.color : `url(#fs-m-${material.keyword})`;
}

export function definitions(palette: Palette): string {
  return `<defs>
    <pattern id="fs-grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M1 0V5M2 0V5M3 0V5M4 0V5M0 1H5M0 2H5M0 3H5M0 4H5" stroke="${palette.grid}" stroke-width="0.04"/><path d="M0 0V5M0 0H5" stroke="${palette.gridMajor}" stroke-width="0.08"/></pattern>
    <pattern id="fs-hatch" width="0.9" height="0.9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.9" height="0.9" fill="${palette.room}"/><line x1="0" y1="0" x2="0" y2="0.9" stroke="${palette.hatch}" stroke-width="0.14"/></pattern>
    <pattern id="fs-issue" width="1" height="1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="1" stroke="${palette.error}" stroke-width="0.08" stroke-opacity="0.45"/></pattern>
    <pattern id="fs-void" width="0.7" height="0.7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="0.7" height="0.7" fill="${palette.room}"/><line x1="0" y1="0" x2="0" y2="0.7" stroke="${palette.fixture}" stroke-width="0.05"/></pattern>
    ${MATERIALS.map(materialPattern).join('')}
  </defs>`;
}

function dimensionLine(x0: number, y0: number, x1: number, y1: number, label: string, palette: Palette): string {
  const horizontal = nearlyEqual(y0, y1), tick = 0.3;
  let out = line(x0, y0, x1, y1, palette.dim, 1);
  for (const [x, y] of [[x0, y0], [x1, y1]] as const) {
    out += line(x - tick, y + tick, x + tick, y - tick, palette.dim, 1.4);
    out += horizontal ? line(x, y - 0.6, x, y + 0.9, palette.dim, 0.8) : line(x - 0.6, y, x + 0.9, y, palette.dim, 0.8);
  }
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return out + (horizontal
    ? text(mx, my - 0.6, 0.75, label, `fill="${palette.muted}"`)
    : text(mx - 0.6, my, 0.75, label, `fill="${palette.muted}" transform="rotate(-90 ${r3(mx - 0.6)} ${r3(my)})"`));
}

function openingSymbol(placed: PlacedOpening, panel: Panel, palette: Palette, roomFill: string): string {
  const { band, start, end, opening } = placed;
  const at = (along: number, across: number): readonly [number, number] => (band.horizontal ? [panel.floorX + along, panel.floorY + across] : [panel.floorX + across, panel.floorY + along]);
  const segment = (a0: number, c0: number, a1: number, c1: number, stroke: string, px: number, extra = ''): string => {
    const [x0, y0] = at(a0, c0), [x1, y1] = at(a1, c1);
    return line(x0, y0, x1, y1, stroke, px, extra);
  };
  const [cx0, cy0] = at(start, band.near - 0.02), [cx1, cy1] = at(end, band.far + 0.02);
  let out = rect(Math.min(cx0, cx1), Math.min(cy0, cy1), Math.abs(cx1 - cx0), Math.abs(cy1 - cy0), `fill="${roomFill}"`);
  if (opening.type === 'window') {
    out += segment(start, band.near, end, band.near, palette.wall, 1) + segment(start, band.far, end, band.far, palette.wall, 1);
    out += segment(start, (band.near + band.far) / 2, end, (band.near + band.far) / 2, palette.wall, 1.4);
    out += segment(start, band.near, start, band.far, palette.wall, 1) + segment(end, band.near, end, band.far, palette.wall, 1);
  } else if (opening.type === 'glass') {
    // A glazed partition: a pale pane on the wall's centre line, mullions every 3ft.
    const mid = (band.near + band.far) / 2, half = 0.06;
    const [gx0, gy0] = at(start, mid - half), [gx1, gy1] = at(end, mid + half);
    out += rect(Math.min(gx0, gx1), Math.min(gy0, gy1), Math.abs(gx1 - gx0), Math.abs(gy1 - gy0), `fill="#cfe6f2" stroke="#5b8fb0" stroke-width="1" ${SCALE_FREE}`);
    for (let m = start + 3; m < end - 0.5; m += 3) out += segment(m, mid - 0.15, m, mid + 0.15, '#5b8fb0', 1.2);
  } else if (opening.type === 'door' && (opening.style === 'garage' || opening.style === 'bifold' || opening.style === 'barn' || opening.style === 'pivot')) {
    const mid = (band.near + band.far) / 2, width = end - start, inward = band.inward;
    if (opening.style === 'garage') {
      // A sectional door: the leaf on the centre line, its tracks running into the room overhead (dashed).
      out += segment(start, mid, end, mid, palette.wall, 2.2);
      const depth = Math.min(8, width * 1.1);
      out += segment(start, band.innerFace, start, band.innerFace + inward * depth, palette.dim, 0.8, 'stroke-dasharray="4 3"') + segment(end, band.innerFace, end, band.innerFace + inward * depth, palette.dim, 0.8, 'stroke-dasharray="4 3"');
    } else if (opening.style === 'bifold') {
      // Panels folded into the room, zig-zag.
      const panels = 2 * Math.max(1, Math.round(width / 3)), step = width / panels, fold = Math.min(0.7, step * 0.5);
      let path = '';
      for (let i = 0; i <= panels; i++) { const [x, y] = at(start + i * step, band.innerFace + (i % 2 ? inward * fold : 0)); path += `${i ? 'L' : 'M'}${r3(x)} ${r3(y)} `; }
      out += `<path d="${path}" fill="none" stroke="${palette.wall}" stroke-width="1.6" ${SCALE_FREE}/>`;
    } else if (opening.style === 'barn') {
      // The leaf hangs on the room face, slid clear of the opening; its track runs over both.
      const face = band.innerFace + inward * 0.12;
      out += segment(end, face, end + width, face, palette.wall, 2.4) + segment(start, face + inward * 0.1, end + width, face + inward * 0.1, palette.dim, 0.8, 'stroke-dasharray="2 2"');
    } else {
      // A pivot door turns on a pin a third of the way in; drawn open, square to the wall.
      const pivot = start + width / 3, reach = width * 2 / 3;
      out += segment(pivot, mid - inward * width / 3, pivot, mid + inward * reach, palette.wall, 1.8);
      const [ox, oy] = at(pivot, mid), [px, py] = at(pivot, mid + inward * reach), [qx, qy] = at(end, mid);
      const sweep = (px - ox) * (qy - oy) - (py - oy) * (qx - ox) > 0 ? 1 : 0;
      out += `<path d="M${r3(px)} ${r3(py)} A${r3(reach)} ${r3(reach)} 0 0 ${sweep} ${r3(qx)} ${r3(qy)}" fill="none" stroke="${palette.wall}" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="3 2"/>`;
    }
  } else if (opening.type === 'door' && (opening.style === 'sliding' || opening.style === 'pocket')) {
    const mid = (band.near + band.far) / 2, width = end - start, off = 0.08;
    if (opening.style === 'sliding') {
      out += segment(start, mid - off, start + width * 0.55, mid - off, palette.wall, 2) + segment(end - width * 0.55, mid + off, end, mid + off, palette.wall, 2);
    } else {
      out += segment(start, mid, start + width * 0.5, mid, palette.wall, 2) + segment(start - width * 0.5, mid, start, mid, palette.dim, 1, 'stroke-dasharray="3 2"');
    }
  } else if (opening.type === 'door') {
    const leafColor = opening.style === 'glass' || opening.style === 'french' ? '#5b8fb0' : palette.wall;
    if (opening.style === 'double' || opening.style === 'french') {
      const middle = (start + end) / 2, half = (end - start) / 2;
      const face = opening.swing === 'out' ? band.outerFace : band.innerFace, direction = opening.swing === 'out' ? -band.inward : band.inward;
      for (const [hingeAlong, freeAlong] of [[start, middle], [end, middle]] as const) {
        const [hx, hy] = at(hingeAlong, face), [px, py] = at(hingeAlong, face + direction * half), [qx, qy] = at(freeAlong, face);
        const sweep = (px - hx) * (qy - hy) - (py - hy) * (qx - hx) > 0 ? 1 : 0;
        out += line(hx, hy, px, py, leafColor, 1.6) + `<path d="M${r3(px)} ${r3(py)} A${r3(half)} ${r3(half)} 0 0 ${sweep} ${r3(qx)} ${r3(qy)}" fill="none" stroke="${palette.wall}" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="3 2"/>`;
      }
      return out;
    }
    const hingeAlong = opening.hinge === 'r' ? end : start, freeAlong = opening.hinge === 'r' ? start : end, width = end - start;
    const face = opening.swing === 'out' ? band.outerFace : band.innerFace;
    const direction = opening.swing === 'out' ? -band.inward : band.inward;
    const [hx, hy] = at(hingeAlong, face), [px, py] = at(hingeAlong, face + direction * width), [qx, qy] = at(freeAlong, face);
    const sweep = (px - hx) * (qy - hy) - (py - hy) * (qx - hx) > 0 ? 1 : 0;
    out += line(hx, hy, px, py, leafColor, opening.style === 'glass' ? 2.4 : 1.6);
    out += `<path d="M${r3(px)} ${r3(py)} A${r3(width)} ${r3(width)} 0 0 ${sweep} ${r3(qx)} ${r3(qy)}" fill="none" stroke="${palette.wall}" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="3 2"/>`;
  } else {
    out += segment(start, band.line, end, band.line, palette.dim, 1, 'stroke-dasharray="5 4"');
  }
  return out;
}

function stairSymbol(plan: StairPlan, panel: Panel, palette: Palette): string {
  const point = ([x, y]: Point): string => `${r3(panel.floorX + x)},${r3(panel.floorY + y)}`;
  let out = '';
  for (const landing of plan.landings) out += `<polygon points="${landing.outline.map(point).join(' ')}" fill="none" stroke="${palette.fixture}" stroke-width="1" ${SCALE_FREE}/>`;
  for (const tread of plan.treads) out += `<polygon points="${tread.outline.map(point).join(' ')}" fill="none" stroke="${palette.fixture}" stroke-width="0.8" ${SCALE_FREE}/>`;
  for (const incline of plan.inclines) {
    out += `<polygon points="${incline.outline.map(point).join(' ')}" fill="none" stroke="${palette.fixture}" stroke-width="0.8" ${SCALE_FREE}/>`;
    // Its slope, 1:N, beside the arrow in the middle of the stretch.
    const cx = incline.outline.reduce((sum, p) => sum + p[0], 0) / 4, cy = incline.outline.reduce((sum, p) => sum + p[1], 0) / 4;
    if (incline.run >= 4) out += text(panel.floorX + cx, panel.floorY + cy, 0.7, `1:${Math.round(incline.run / Math.max(1e-6, incline.h1 - incline.h0))}`, `fill="${palette.dim}" paint-order="stroke" stroke="${palette.room}" stroke-width="0.25"`);
  }
  if (plan.spiral) out += `<circle cx="${r3(panel.floorX + plan.spiral.cx)}" cy="${r3(panel.floorY + plan.spiral.cy)}" r="${r3(Math.max(0.25, plan.spiral.radius * 0.08))}" fill="${palette.fixture}"/>`;
  const path = plan.path;
  const last = path[path.length - 1], before = path[path.length - 2];
  if (last && before) {
    out += `<polyline points="${path.map(point).join(' ')}" fill="none" stroke="${palette.ink}" stroke-width="1.2" ${SCALE_FREE}/>`;
    const angle = Math.atan2(last[1] - before[1], last[0] - before[0]), head = 0.55;
    const tip: Point = [last[0], last[1]];
    out += `<path d="M${point(tip)} L${point([tip[0] - head * Math.cos(angle - 0.45), tip[1] - head * Math.sin(angle - 0.45)])} L${point([tip[0] - head * Math.cos(angle + 0.45), tip[1] - head * Math.sin(angle + 0.45)])} Z" fill="${palette.ink}"/>`;
    const first = path[0];
    if (first) out += `<circle cx="${r3(panel.floorX + first[0])}" cy="${r3(panel.floorY + first[1])}" r="0.18" fill="${palette.ink}"/>`;
  }
  return out;
}

/** Item drawn in its own frame: width along x, back at y = 0, front at y = depth. */
function itemGlyph(keyword: string, w: number, d: number, palette: Palette, variant: string | null): string {
  const stroke = (color: string): string => `fill="none" stroke="${color}" stroke-width="1" ${SCALE_FREE}`;
  const body = (color: string, fill: string): string => `fill="${fill}" stroke="${color}" stroke-width="1.2" ${SCALE_FREE}`;
  const f = palette.furniture, ff = palette.furnitureFill, x = palette.fixture, xf = '#f3f6f8';
  const box = (bx: number, by: number, bw: number, bh: number, extra: string, radius = 0): string =>
    `<rect x="${r3(bx)}" y="${r3(by)}" width="${r3(bw)}" height="${r3(bh)}" rx="${r3(radius)}" ${extra}/>`;
  const circle = (cx: number, cy: number, radius: number, extra: string): string => `<circle cx="${r3(cx)}" cy="${r3(cy)}" r="${r3(radius)}" ${extra}/>`;
  if (keyword === 'sofa' && (variant === 'sectional' || d > 4.5)) {
      // L-shaped: the long run along the back, the chaise down the right side.
      const back = 0.8, seat = 3;
      return `<path d="M0 0H${r3(w)}V${r3(d)}H${r3(w - seat)}V${r3(seat)}H0Z" ${body(f, ff)}/>` + box(0, 0, w, back, body(f, ff), 0.2) + box(w - back, 0, back, d, body(f, ff), 0.2)
        + `<line x1="${r3(w / 2)}" y1="${r3(back)}" x2="${r3(w / 2)}" y2="${r3(seat)}" ${stroke(f)}/>` + `<line x1="${r3(w - seat)}" y1="${r3(seat + (d - seat) / 2)}" x2="${r3(w - back)}" y2="${r3(seat + (d - seat) / 2)}" ${stroke(f)}/>`;
    }
  if (keyword === 'table' && variant === 'round') {
      const radius = Math.min(w, d) / 2, seats = 6;
      let out = '';
      for (let i = 0; i < seats; i++) { const a = i * 2 * Math.PI / seats; out += circle(w / 2 + Math.cos(a) * (radius + 0.6), d / 2 + Math.sin(a) * (radius + 0.6), 0.6, body(f, ff)); }
      return out + circle(w / 2, d / 2, radius, body(f, '#e8d8bf'));
    }
  // Looks that differ from the item's usual drawing.
  if (keyword === 'tv' && variant === 'wall') return box(0, 0, w, d, `fill="${palette.ink}"`);
  if (keyword === 'mirror' && variant === 'wall') return box(0, 0, w, d, body('#4f9bc4', '#d6ecf5'));
  if (keyword === 'planterbox') return box(0, 0, w, d, body('#45474c', '#dfead8')) + Array.from({ length: Math.max(1, Math.floor(w / 1.1)) }, (_, i) => circle(0.6 + i * 1.1, d / 2, Math.min(d, 1) * 0.42, body('#4f7a43', '#b9d3ad'))).join('');
  if (keyword === 'painting') {
    const frames = variant === 'gallery' ? [0, 1, 2].map(i => box(i * w / 3 + 0.15, 0, w / 3 - 0.3, Math.max(d, 0.2), body(f, ff))).join('') : box(0, 0, w, Math.max(d, 0.2), body(f, ff));
    return frames;
  }
  if (keyword === 'desk' && variant === 'lshape') return `<path d="M0 0H${r3(w)}V${r3(d)}H${r3(w - 1.8)}V1.8H0Z" ${body(f, ff)}/>`;
  if (keyword === 'desk' && variant === 'drawers') return box(0, 0, w, d, body(f, ff)) + box(w - 1.4, 0.15, 1.25, d - 0.3, body(f, ff)) + `<line x1="${r3(w - 1.4)}" y1="${r3(d / 2)}" x2="${r3(w - 0.15)}" y2="${r3(d / 2)}" ${stroke(f)}/>`;
  if (keyword === 'wardrobe' && variant === 'sliding') return box(0, 0, w, d, body(f, ff)) + `<line x1="0" y1="${r3(d - 0.25)}" x2="${r3(w * 0.55)}" y2="${r3(d - 0.25)}" ${stroke(f)}/><line x1="${r3(w * 0.45)}" y1="${r3(d - 0.1)}" x2="${r3(w)}" y2="${r3(d - 0.1)}" ${stroke(f)}/>`;
  if (keyword === 'wardrobe' && variant === 'open') return box(0, 0, w, d, stroke(f)) + Array.from({ length: Math.max(1, Math.floor(w / 1.5)) }, (_, i) => `<line x1="${r3((i + 1) * 1.5)}" y1="0" x2="${r3((i + 1) * 1.5)}" y2="${r3(d)}" ${stroke(f)}/>`).join('');
  if (keyword === 'coffeetable' && (variant === 'round' || variant === 'oval')) return `<ellipse cx="${r3(w / 2)}" cy="${r3(d / 2)}" rx="${r3(w / 2)}" ry="${r3(d / 2)}" ${body(f, '#e8d8bf')}/>`;
  if (keyword === 'coffeetable' && variant === 'nesting') return box(0, 0, w * 0.75, d, body(f, '#e8d8bf'), 0.15) + box(w * 0.5, d * 0.15, w * 0.5, d * 0.75, body(f, '#dcc7a6'), 0.15);
  if (keyword === 'coffeetable' && variant === 'storage') return box(0, 0, w, d, body(f, '#e8d8bf'), 0.15) + box(0.2, 0.2, w - 0.4, d - 0.4, `fill="none" stroke="${f}" stroke-width="0.8" ${SCALE_FREE}`);
  if (keyword === 'sofa' && (variant === 'lshape' || variant === 'lshapeleft' || variant === 'ushape')) {
    const seat = Math.min(3, d * 0.55, w * 0.4), right = variant !== 'lshapeleft', left = variant !== 'lshape';
    return box(0, 0, w, seat, body(f, ff), 0.2) + (right ? box(w - seat, seat, seat, d - seat, body(f, ff), 0.2) + box(w - 0.8, 0, 0.8, d, body(f, ff), 0.15) : '')
      + (left ? box(0, seat, seat, d - seat, body(f, ff), 0.2) + box(0, 0, 0.8, d, body(f, ff), 0.15) : '') + box(0, 0, w, 0.8, body(f, ff), 0.15);
  }
  if (keyword === 'table' && variant === 'round') return [[w / 2, -0.5], [w / 2, d + 0.5], [-0.5, d / 2], [w + 0.5, d / 2]].map(([x = 0, y = 0]) => box(x - 0.7, y - 0.65, 1.4, 1.3, body(f, ff), 0.3)).join('') + `<ellipse cx="${r3(w / 2)}" cy="${r3(d / 2)}" rx="${r3(w / 2)}" ry="${r3(d / 2)}" ${body(f, '#e8d8bf')}/>`;
  if (keyword === 'chair' && (variant === 'stool' || variant === 'office')) return circle(w / 2, d / 2, Math.min(w, d) / 2, body(f, ff)) + (variant === 'office' ? box(0.2, 0, w - 0.4, 0.3, body(f, f), 0.1) : '');
  if (keyword === 'rug' && variant === 'bordered') return box(0, 0, w, d, `fill="#efe9df" stroke="${f}" stroke-width="1" ${SCALE_FREE}`) + box(0.4, 0.4, w - 0.8, d - 0.8, stroke(f));
  if (keyword === 'rug' && variant === 'striped') return box(0, 0, w, d, `fill="#efe9df" stroke="${f}" stroke-width="0.8" ${SCALE_FREE}`) + Array.from({ length: Math.floor(w / 1.2) }, (_, i) => box(0.5 + i * 1.2, 0, 0.4, d, `fill="${f}" fill-opacity="0.35"`)).join('');
  if (keyword === 'plant' && variant === 'palm') return Array.from({ length: 6 }, (_, i) => `<ellipse cx="${r3(w / 2)}" cy="${r3(d * 0.2)}" rx="${r3(w * 0.1)}" ry="${r3(d * 0.32)}" fill="#b9d3ad" stroke="#4f7a43" stroke-width="1" ${SCALE_FREE} transform="rotate(${i * 60} ${r3(w / 2)} ${r3(d / 2)})"/>`).join('');
  switch (keyword) {
    case 'sofa': case 'armchair': case 'recliner': {
      const arm = Math.min(0.6, w * 0.12), back = Math.min(0.8, d * 0.28);
      let out = box(0, 0, w, d, body(f, ff), 0.25) + box(0, 0, w, back, body(f, ff), 0.2) + box(0, 0, arm, d, body(f, ff), 0.2) + box(w - arm, 0, arm, d, body(f, ff), 0.2);
      const seats = keyword === 'sofa' ? Math.max(2, Math.round((w - 2 * arm) / 2.3)) : 1;
      for (let i = 1; i < seats; i++) { const sx = arm + (w - 2 * arm) * i / seats; out += `<line x1="${r3(sx)}" y1="${r3(back)}" x2="${r3(sx)}" y2="${r3(d - 0.1)}" ${stroke(f)}/>`; }
      return out;
    }
    case 'bed': {
      const pillowDepth = Math.min(1.1, d * 0.17), gap = 0.2, pillows = w > 3.6 ? 2 : 1, pillowWidth = (w - gap * (pillows + 1)) / pillows;
      let out = box(0, 0, w, d, body(f, ff), 0.15) + box(0, 0, w, 0.35, body(f, f), 0.05);
      for (let i = 0; i < pillows; i++) out += box(gap + i * (pillowWidth + gap), 0.5, pillowWidth, pillowDepth, body(f, '#ffffff'), 0.2);
      return out + box(0, d * 0.38, w, d * 0.62, body(f, '#e6dccd'), 0.1) + `<line x1="0" y1="${r3(d * 0.46)}" x2="${r3(w)}" y2="${r3(d * 0.46)}" ${stroke(f)}/>`;
    }
    case 'nightstand': return box(0, 0, w, d, body(f, ff)) + circle(w / 2, d / 2, Math.min(w, d) * 0.25, stroke(f));
    case 'wardrobe': case 'dresser': case 'bookshelf': {
      let out = box(0, 0, w, d, body(f, ff));
      if (keyword === 'wardrobe') out += `<line x1="0.2" y1="${r3(d / 2)}" x2="${r3(w - 0.2)}" y2="${r3(d / 2)}" ${stroke(f)} stroke-dasharray="4 3"/>`;
      const doors = Math.max(2, Math.round(w / 2));
      for (let i = 1; i < doors; i++) out += `<line x1="${r3(w * i / doors)}" y1="0" x2="${r3(w * i / doors)}" y2="${r3(d)}" ${stroke(f)}/>`;
      return out;
    }
    case 'desk': return box(0, 0, w, d, body(f, ff)) + box(w / 2 - 0.8, d + 0.2, 1.6, 1.5, body(f, ff), 0.3);
    case 'chair': return box(0, 0, w, d, body(f, ff), 0.3) + box(0, 0, w, d * 0.22, body(f, f), 0.15);
    case 'ottoman': return box(0, 0, w, d, body(f, ff), Math.min(w, d) * 0.35);
    case 'bench': case 'sideboard': return box(0, 0, w, d, body(f, ff)) + (keyword === 'sideboard' ? `<line x1="${r3(w / 3)}" y1="0" x2="${r3(w / 3)}" y2="${r3(d)}" ${stroke(f)}/><line x1="${r3(2 * w / 3)}" y1="0" x2="${r3(2 * w / 3)}" y2="${r3(d)}" ${stroke(f)}/>` : '');
    case 'crib': { let out = box(0, 0, w, d, body(f, '#ffffff')); for (let x = 0.3; x < w; x += 0.3) out += `<line x1="${r3(x)}" y1="0" x2="${r3(x)}" y2="0.15" ${stroke(f)}/>`; return out; }
    case 'bunkbed': return itemGlyph('bed', w, d, palette, null) + box(0.15, 0.15, w - 0.3, d - 0.3, `fill="none" stroke="${f}" stroke-width="1" ${SCALE_FREE} stroke-dasharray="4 3"`);
    case 'shelving': { let out = box(0, 0, w, d, body(f, ff)); for (let x = 1; x < w; x += 1) out += `<line x1="${r3(x)}" y1="0" x2="${r3(x)}" y2="${r3(d)}" ${stroke(f)}/>`; return out; }
    case 'uppercabinet': case 'hood': return box(0, 0, w, d, `fill="none" stroke="${x}" stroke-width="1" ${SCALE_FREE} stroke-dasharray="5 3"`) + (keyword === 'hood' ? circle(w / 2, d / 2, Math.min(w, d) * 0.25, `fill="none" stroke="${x}" stroke-width="1" ${SCALE_FREE} stroke-dasharray="2 2"`) : `<path d="M0 0L${r3(w)} ${r3(d)}" fill="none" stroke="${x}" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="5 3"/>`);
    case 'pantry': return box(0, 0, w, d, body(x, '#e9ecef')) + `<path d="M0 0L${r3(w)} ${r3(d)}M${r3(w)} 0L0 ${r3(d)}" ${stroke(x)}/>`;
    case 'car': {
      // Seen from above, front at the bottom (y = d).
      return box(0.2, 0.1, w - 0.4, d - 0.2, `fill="#e9e9ec" stroke="${palette.ink}" stroke-width="1" ${SCALE_FREE}`, 1)
        + box(0.6, d * 0.32, w - 1.2, d * 0.36, 'fill="#3a3f46"', 0.5)
        + box(0.9, d * 0.12, w - 1.8, d * 0.12, 'fill="#5a6068"', 0.3);
    }
    case 'dishwasher': return box(0, 0, w, d, body(x, xf)) + text(w / 2, d / 2, Math.min(w, d) * 0.3, 'DW', `fill="${x}"`);
    case 'table': {
      let out = '';
      const perSide = Math.max(1, Math.floor(w / 2.2));
      for (let i = 0; i < perSide; i++) {
        const cx = w * (i + 0.5) / perSide;
        out += box(cx - 0.75, -1.1, 1.5, 1.3, body(f, ff), 0.3) + box(cx - 0.75, d - 0.2, 1.5, 1.3, body(f, ff), 0.3);
      }
      if (w >= 5) out += box(-1.1, d / 2 - 0.75, 1.3, 1.5, body(f, ff), 0.3) + box(w - 0.2, d / 2 - 0.75, 1.3, 1.5, body(f, ff), 0.3);
      return out + box(0, 0, w, d, body(f, '#e8d8bf'), 0.2);
    }
    case 'coffeetable': return box(0, 0, w, d, body(f, '#e8d8bf'), Math.min(w, d) * 0.3);
    case 'tv': return box(0, 0, w, d, body(f, ff)) + box(w * 0.15, 0.08, w * 0.7, 0.22, `fill="${palette.ink}"`);
    case 'rug': return box(0, 0, w, d, `fill="#efe9df" fill-opacity="0.8" stroke="${f}" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="2 2"`, 0.1);
    case 'plant': {
      let out = circle(w / 2, d / 2, Math.min(w, d) * 0.28, body('#4f7a43', '#dfead8'));
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; out += circle(w / 2 + Math.cos(a) * w * 0.27, d / 2 + Math.sin(a) * d * 0.27, Math.min(w, d) * 0.18, body('#4f7a43', '#b9d3ad')); }
      return out;
    }
    case 'counter': case 'island': {
      let out = box(0, 0, w, d, body(x, '#e9ecef')) + `<line x1="0" y1="${r3(d - 0.15)}" x2="${r3(w)}" y2="${r3(d - 0.15)}" ${stroke(x)}/>`;
      if (keyword === 'island') for (let i = 0; i < Math.max(2, Math.floor(w / 2)); i++) out += circle(w * (i + 0.5) / Math.max(2, Math.floor(w / 2)), d + 0.9, 0.6, body(f, ff));
      return out;
    }
    case 'stove': {
      let out = box(0, 0, w, d, body(x, xf));
      for (const [px, py] of [[0.28, 0.3], [0.72, 0.3], [0.28, 0.72], [0.72, 0.72]] as const) out += circle(w * px, d * py, Math.min(w, d) * 0.15, stroke(x));
      return out;
    }
    case 'fridge': {
      const split = variant === 'sidebyside' || variant === 'french' ? `<line x1="${r3(w / 2)}" y1="0" x2="${r3(w / 2)}" y2="${r3(d)}" ${stroke(x)}/>` : `<line x1="0" y1="${r3(d)}" x2="${r3(w)}" y2="0" ${stroke(x)}/>`;
      return box(0, 0, w, d, body(x, xf)) + split + `<line x1="0" y1="${r3(d - 0.2)}" x2="${r3(w)}" y2="${r3(d - 0.2)}" ${stroke(x)}/>` + text(w / 2, d / 2, Math.min(w, d) * 0.28, 'REF', `fill="${x}"`);
    }
    case 'sink': return box(0, 0, w, d, body(x, '#e9ecef')) + box(w * 0.18, d * 0.2, w * 0.64, d * 0.6, body(x, xf), 0.25) + circle(w / 2, d / 2, 0.08, `fill="${x}"`);
    case 'toilet': return box(w * 0.1, 0, w * 0.8, d * 0.28, body(x, xf), 0.1) + `<ellipse cx="${r3(w / 2)}" cy="${r3(d * 0.62)}" rx="${r3(w * 0.38)}" ry="${r3(d * 0.34)}" ${body(x, xf)}/>`;
    case 'vanity': return box(0, 0, w, d, body(x, '#e9ecef')) + (variant === 'double' ? [0.27, 0.73] : [0.5]).map(at => `<ellipse cx="${r3(w * at)}" cy="${r3(d * 0.52)}" rx="${r3(Math.min(w * 0.28, 0.85))}" ry="${r3(d * 0.28)}" ${body(x, xf)}/>`).join('');
    case 'basin': return box(0, 0, w, d, body(x, '#e9ecef'), 0.3) + `<ellipse cx="${r3(w / 2)}" cy="${r3(d * 0.55)}" rx="${r3(w * 0.32)}" ry="${r3(d * 0.28)}" ${body(x, xf)}/>`;
    case 'laundrysink': return box(0, 0, w, d, body(x, xf)) + box(0.2, 0.3, w - 0.4, d - 0.5, body(x, '#ffffff'), 0.15);
    case 'bidet': return `<ellipse cx="${r3(w / 2)}" cy="${r3(d * 0.55)}" rx="${r3(w * 0.42)}" ry="${r3(d * 0.42)}" ${body(x, xf)}/>` + circle(w / 2, d * 0.3, 0.1, `fill="${x}"`);
    case 'towelrail': return box(0, 0, w, d, body(x, xf)) + `<line x1="0.1" y1="${r3(d / 2)}" x2="${r3(w - 0.1)}" y2="${r3(d / 2)}" ${stroke(x)}/>`;
    case 'jacuzzi': return box(0, 0, w, d, body(x, xf), 0.6) + circle(w / 2, d / 2, Math.min(w, d) * 0.38, body(x, '#d6ecf5')) + [0, 1, 2, 3].map(i => circle(w / 2 + Math.cos(i * Math.PI / 2 + 0.8) * w * 0.25, d / 2 + Math.sin(i * Math.PI / 2 + 0.8) * d * 0.25, 0.15, stroke(x))).join('');
    case 'waterheater': return circle(w / 2, d / 2, Math.min(w, d) / 2, body(x, xf)) + text(w / 2, d / 2, Math.min(w, d) * 0.35, 'WH', `fill="${x}"`);
    case 'trashbin': return circle(w / 2, d / 2, Math.min(w, d) / 2, body(x, xf));
    case 'freezer': case 'oven': case 'microwave': case 'winecooler': case 'watercooler': case 'dryer': {
      const label = { freezer: 'FZ', oven: 'OV', microwave: 'MW', winecooler: 'WC', watercooler: 'H2O', dryer: 'D' }[keyword];
      return box(0, 0, w, d, body(x, xf)) + (keyword === 'dryer' ? circle(w / 2, d * 0.55, Math.min(w, d) * 0.3, stroke(x)) : '') + text(w / 2, d / 2, Math.min(w, d) * 0.26, label, `fill="${x}"`);
    }
    case 'barcounter': case 'wetbar': {
      let out = box(0, 0, w, d, body(x, '#e9ecef')) + `<line x1="0" y1="${r3(d * 0.7)}" x2="${r3(w)}" y2="${r3(d * 0.7)}" ${stroke(x)}/>`;
      if (keyword === 'wetbar') out += box(w * 0.65, d * 0.15, Math.min(1.2, w * 0.25), d * 0.45, body(x, xf), 0.2);
      return out;
    }
    case 'ironingboard': return `<path d="M0 ${r3(d / 2)}Q0.6 0 1.2 0H${r3(w)}V${r3(d)}H1.2Q0.6 ${r3(d)} 0 ${r3(d / 2)}Z" ${body(f, ff)}/>`;
    case 'dryingrack': { let out = box(0, 0, w, d, stroke(f)); for (let y = 0.4; y < d; y += 0.4) out += `<line x1="0" y1="${r3(y)}" x2="${r3(w)}" y2="${r3(y)}" ${stroke(f)}/>`; return out; }
    case 'stool': return circle(w / 2, d / 2, Math.min(w, d) / 2, body(f, ff));
    case 'sidetable': return box(0, 0, w, d, body(f, '#e8d8bf'), 0.25);
    case 'beanbag': return circle(w / 2, d / 2, Math.min(w, d) / 2, body(f, ff)) + circle(w / 2, d * 0.4, Math.min(w, d) * 0.22, stroke(f));
    case 'floorlamp': return circle(w / 2, d / 2, Math.min(w, d) / 2, stroke(f)) + circle(w / 2, d / 2, 0.15, `fill="${f}"`);
    case 'fireplace': return box(0, 0, w, d, body(f, ff)) + box(w * 0.2, d * 0.2, w * 0.6, d * 0.55, body(f, '#3a3c40')) + text(w / 2, d * 0.5, d * 0.3, 'FIRE', 'fill="#f0b070"');
    case 'aquarium': return box(0, 0, w, d, body('#4f9bc4', '#d6ecf5')) + text(w / 2, d / 2, d * 0.35, '><>', 'fill="#4f9bc4"');
    case 'piano': {
      if (variant === 'grand' || d > 4) return `<path d="M0 0H${r3(w)}V${r3(d * 0.45)}Q${r3(w)} ${r3(d)} ${r3(w * 0.55)} ${r3(d * 0.85)}Q${r3(w * 0.2)} ${r3(d * 0.6)} 0 ${r3(d * 0.6)}Z" ${body(f, ff)}/>` + box(0, -0.5, w, 0.5, body(f, '#ffffff'));
      let out = box(0, 0, w, d * 0.65, body(f, ff)) + box(0.2, d * 0.65, w - 0.4, d * 0.35, body(f, '#ffffff'));
      for (let k = 0.45; k < w - 0.3; k += 0.25) out += `<line x1="${r3(k)}" y1="${r3(d * 0.65)}" x2="${r3(k)}" y2="${r3(d)}" ${stroke(f)}/>`;
      return out;
    }
    case 'pooltable': { let out = box(0, 0, w, d, body(f, '#cfe3cf'), 0.3); for (const px of [0.3, w / 2, w - 0.3]) for (const py of [0.3, d - 0.3]) out += circle(px, py, 0.18, `fill="${f}"`); return out; }
    case 'pingpong': return box(0, 0, w, d, body(f, '#cfdcea')) + `<line x1="${r3(w / 2)}" y1="-0.2" x2="${r3(w / 2)}" y2="${r3(d + 0.2)}" ${stroke(f)}/>` + `<line x1="0" y1="${r3(d / 2)}" x2="${r3(w)}" y2="${r3(d / 2)}" ${stroke(f)} stroke-dasharray="3 3"/>`;
    case 'swing': return box(0, 0, w, d, stroke(f)) + box(0.4, 0.4, w - 0.8, d - 0.8, body(f, ff), 0.3) + circle(0.2, d / 2, 0.15, `fill="${f}"`) + circle(w - 0.2, d / 2, 0.15, `fill="${f}"`);
    case 'shoerack': case 'filecabinet': case 'toybox': return box(0, 0, w, d, body(f, ff)) + `<line x1="${r3(w / 2)}" y1="0" x2="${r3(w / 2)}" y2="${r3(d)}" ${stroke(f)}/>`;
    case 'coatrack': return circle(w / 2, d / 2, Math.min(w, d) / 2, stroke(f)) + `<path d="M${r3(w / 2)} 0V${r3(d)}M0 ${r3(d / 2)}H${r3(w)}" ${stroke(f)}/>`;
    case 'dressingtable': return box(0, 0, w, d, body(f, ff)) + `<line x1="${r3(w * 0.2)}" y1="0.15" x2="${r3(w * 0.8)}" y2="0.15" stroke="#4f9bc4" stroke-width="2" ${SCALE_FREE}/>` + circle(w / 2, d + 0.8, 0.65, body(f, ff));
    case 'mirror': return box(0, 0, w, d, body('#4f9bc4', '#d6ecf5'));
    case 'officechair': return circle(w / 2, d * 0.55, Math.min(w, d) * 0.42, body(f, ff)) + box(w * 0.15, 0, w * 0.7, d * 0.18, body(f, f), 0.2);
    case 'treadmill': return box(0, 0, w, d, body(f, ff), 0.3) + box(w * 0.18, d * 0.22, w * 0.64, d * 0.72, body(f, '#55585d')) + box(w * 0.1, 0.15, w * 0.8, 0.6, body(f, '#ffffff'));
    case 'exercisebike': return `<path d="M${r3(w / 2)} 0.2V${r3(d - 0.2)}M0.2 0.4H${r3(w - 0.2)}" ${stroke(f)}/>` + circle(w / 2, d * 0.28, w * 0.3, body(f, ff)) + box(w * 0.3, d * 0.68, w * 0.4, d * 0.2, body(f, ff), 0.3);
    case 'weightbench': return box(w * 0.35, d * 0.15, w * 0.3, d * 0.85, body(f, ff), 0.2) + `<line x1="0" y1="${r3(d * 0.2)}" x2="${r3(w)}" y2="${r3(d * 0.2)}" ${stroke(f)}/>` + box(0, d * 0.06, 0.35, d * 0.28, body(f, f)) + box(w - 0.35, d * 0.06, 0.35, d * 0.28, body(f, f));
    case 'prayermat': return box(0, 0, w, d, body('#3f7a78', '#d3e3e0')) + `<path d="M0.25 ${r3(d * 0.4)}Q${r3(w / 2)} 0 ${r3(w - 0.25)} ${r3(d * 0.4)}V${r3(d - 0.25)}H0.25Z" fill="none" stroke="#3f7a78" stroke-width="1" ${SCALE_FREE}/>`;
    case 'shower': return box(0, 0, w, d, body(x, xf)) + `<path d="M0 0L${r3(w)} ${r3(d)}M${r3(w)} 0L0 ${r3(d)}" ${stroke(x)}/>` + circle(w / 2, d / 2, 0.12, `fill="${x}"`);
    case 'tub': return box(0, 0, w, d, body(x, xf), 0.3) + box(0.25, 0.25, w - 0.5, d - 0.5, body(x, '#ffffff'), Math.min(w, d) * 0.3) + circle(w * 0.82, d / 2, 0.1, `fill="${x}"`);
    case 'washer': return box(0, 0, w, d, body(x, xf)) + circle(w / 2, d * 0.55, Math.min(w, d) * 0.3, stroke(x)) + text(w / 2, d * 0.18, Math.min(w, d) * 0.18, 'W/D', `fill="${x}"`);
    default: return box(0, 0, w, d, body(f, ff));
  }
}

function itemSymbol(placed: PlacedItem, panel: Panel, palette: Palette): string {
  const { item, rect: box, rotation } = placed;
  const cx = panel.floorX + box.x + box.width / 2, cy = panel.floorY + box.y + box.height / 2;
  if (item.entry.keyword === 'ceilingfan') {
    const e = palette.electrical, blades = [0, 1, 2].map(i => `<ellipse cx="0" cy="-1.1" rx="0.32" ry="0.9" fill="none" stroke="${e}" stroke-width="1" ${SCALE_FREE} transform="rotate(${i * 120})"/>`).join('');
    return `<g data-line="${item.line}" transform="translate(${r3(cx)} ${r3(cy)})">${blades}<circle r="0.3" fill="#ffffff" stroke="${e}" stroke-width="1.2" ${SCALE_FREE}/></g>`;
  }
  if (item.entry.mount === 'ceiling') {
    const radius = item.entry.keyword === 'chandelier' ? 0.8 : item.entry.keyword === 'pendant' ? 0.35 : 0.45, e = palette.electrical;
    return `<g data-line="${item.line}"><circle cx="${r3(cx)}" cy="${r3(cy)}" r="${radius}" fill="#ffffff" stroke="${e}" stroke-width="1.2" ${SCALE_FREE}/>${line(cx - radius * 0.7, cy - radius * 0.7, cx + radius * 0.7, cy + radius * 0.7, e, 1)}${line(cx - radius * 0.7, cy + radius * 0.7, cx + radius * 0.7, cy - radius * 0.7, e, 1)}</g>`;
  }
  if (item.entry.mount === 'wall') {
    const e = palette.electrical;
    const tag = item.entry.keyword === 'acunit' ? 'AC' : item.entry.keyword === 'exhaust' ? 'EF' : null;
    const glyph = tag ? `<rect x="${tag === 'AC' ? -1.5 : -0.5}" y="0" width="${tag === 'AC' ? 3 : 1}" height="0.6" fill="#ffffff" stroke="${e}" stroke-width="1.2" ${SCALE_FREE}/><text x="0" y="0.31" font-size="0.36" text-anchor="middle" dominant-baseline="middle" fill="${e}">${tag}</text>` : item.entry.keyword === 'outlet'
      ? `<path d="M-0.4 0A0.4 0.4 0 0 0 0.4 0Z" fill="#ffffff" stroke="${e}" stroke-width="1.2" ${SCALE_FREE}/><line x1="-0.12" y1="0.08" x2="-0.12" y2="0.24" stroke="${e}" stroke-width="1" ${SCALE_FREE}/><line x1="0.12" y1="0.08" x2="0.12" y2="0.24" stroke="${e}" stroke-width="1" ${SCALE_FREE}/>`
      : `<circle cx="0" cy="0.3" r="0.3" fill="#ffffff" stroke="${e}" stroke-width="1.2" ${SCALE_FREE}/><text x="0" y="0.31" font-size="0.36" text-anchor="middle" dominant-baseline="middle" fill="${e}">S</text>`;
    return `<g data-line="${item.line}" transform="translate(${r3(cx)} ${r3(cy)}) rotate(${rotation})">${glyph}</g>`;
  }
  // Text inside a glyph turns back by the item's rotation so it stays upright.
  const colored = item.color ? { ...palette, furnitureFill: item.color } : palette;
  const glyphOf = (width: number): string => itemGlyph(item.entry.keyword, width, placed.depth, colored, item.style ?? item.variant);
  // A cabinet cut for a door is drawn as the pieces either side of it.
  const glyph = (placed.cuts.length ? standingStretches(placed).map(({ from, to }) => `<g transform="translate(${r3(from)} 0)">${glyphOf(to - from)}</g>`).join('') : glyphOf(placed.width))
    .replace(/<text x="([\d.-]+)" y="([\d.-]+)"/g, (_, x: string, y: string) => `<text x="${x}" y="${y}" transform="rotate(${-rotation} ${x} ${y})"`);
  return `<g data-line="${item.line}" transform="translate(${r3(cx)} ${r3(cy)}) rotate(${rotation}) translate(${r3(-placed.width / 2)} ${r3(-placed.depth / 2)})">${glyph}</g>`;
}

function roomLabel(placed: PlacedSpace, panel: Panel, palette: Palette, units: 'ft' | 'm', showArea: boolean): string {
  const clear = placed.clear;
  if (clear.width <= 0 || clear.height <= 0) return '';
  const cx = panel.floorX + clear.x + clear.width / 2, cy = panel.floorY + clear.y + clear.height / 2;
  const name = placed.space.label;
  const sizeText = `${formatDimension(clear.width, units)} × ${formatDimension(clear.height, units)}`;
  // A taller room says so: its extra height after the size.
  const cover = placed.cover === 'none' ? ' · open to sky' : placed.cover ? ` · ${placed.cover} top` : placed.space.rises && placed.space.kind !== 'void' ? ' · double height' : '';
  const level = placed.space.floorLevel;
  const step = level ? ` · floor ${level > 0 ? '+' : '−'}${formatDimension(Math.abs(level), units)}` : '';
  const raised = (placed.space.raise > 0 ? ` · ↑${formatDimension(placed.space.raise, units)}` : '') + step + cover;
  const detail = (showArea ? formatArea(clear.width * clear.height, units) : sizeText) + raised;
  let size = Math.min(clamp(Math.sqrt(clear.width * clear.height) * 0.09, 0.5, 1.1), clear.height / 2.4);
  size = Math.min(size, (clear.width * 0.9) / (0.58 * Math.max(name.length, detail.length * 0.75)));
  const halo = `paint-order="stroke" stroke="${palette.room}" stroke-width="0.22" stroke-linejoin="round"`;
  if (placed.space.kind === 'stair') return text(cx, panel.floorY + clear.y + Math.min(clear.height * 0.5, size * 1.2), size * 0.8, name, `fill="${palette.muted}" font-weight="600" ${halo}`);
  const fits = clear.height > size * 2.6;
  return text(cx, fits ? cy - size * 0.45 : cy, size, name, `fill="${palette.ink}" font-weight="600" ${halo}`)
    + (fits ? text(cx, cy + size * 0.75, size * 0.72, detail, `fill="${palette.muted}" ${halo}`) : '');
}

export function bandRect(band: WallBand, panel: Panel): { x: number; y: number; width: number; height: number } {
  return band.horizontal
    ? { x: panel.floorX + band.start, y: panel.floorY + band.near, width: band.end - band.start, height: band.far - band.near }
    : { x: panel.floorX + band.near, y: panel.floorY + band.start, width: band.far - band.near, height: band.end - band.start };
}

function runRect(run: WallRun, a: number, b: number, panel: Panel, extra: string, pad = 0): string {
  return run.horizontal
    ? rect(panel.floorX + a, panel.floorY + run.near - pad, b - a, run.far - run.near + 2 * pad, extra)
    : rect(panel.floorX + run.near - pad, panel.floorY + a, run.far - run.near + 2 * pad, b - a, extra);
}

/** An arrow pointing in, with a word: where people come in. */
function entryArrow(x: number, y: number, inward: Point, label: string, palette: Palette): string {
  const length = 2.4, [ix, iy] = inward;
  const tailX = x - ix * length, tailY = y - iy * length;
  const head = 0.7, angle = Math.atan2(iy, ix);
  return `<g pointer-events="none">${line(tailX, tailY, x - ix * 0.3, y - iy * 0.3, palette.accent, 2)}`
    + `<path d="M${r3(x)} ${r3(y)} L${r3(x - head * Math.cos(angle - 0.5))} ${r3(y - head * Math.sin(angle - 0.5))} L${r3(x - head * Math.cos(angle + 0.5))} ${r3(y - head * Math.sin(angle + 0.5))} Z" fill="${palette.accent}"/>`
    + text(tailX - ix * 0.9, tailY - iy * 0.9, 0.65, label, `fill="${palette.accent}" font-weight="700"`) + '</g>';
}

function boundarySymbol(boundary: Boundary, panel: Panel, palette: Palette, finishes: boolean): string {
  const at = ([x, y]: Point): string => `${r3(panel.plotX + x)},${r3(panel.plotY + y)}`;
  let out = '';
  // Slopes outside: a pale strip with arrows the way it falls.
  for (const apron of boundary.aprons) {
    const [ox, oy] = apron.outward;
    const corner = ([x, y]: readonly [number, number], out: number): string => `${r3(panel.plotX + x + ox * out)},${r3(panel.plotY + y + oy * out)}`;
    out += `<polygon data-line="${apron.line}" points="${corner(apron.from, 0)} ${corner(apron.to, 0)} ${corner(apron.to, apron.reach)} ${corner(apron.from, apron.reach)}" fill="#e3ddd1" stroke="${palette.dim}" stroke-width="0.8" ${SCALE_FREE}/>`;
    const length = Math.hypot(apron.to[0] - apron.from[0], apron.to[1] - apron.from[1]), arrows = Math.max(1, Math.floor(length / 5));
    for (let i = 0; i < arrows; i++) {
      const t = (i + 0.5) / arrows, x = apron.from[0] + (apron.to[0] - apron.from[0]) * t, y = apron.from[1] + (apron.to[1] - apron.from[1]) * t;
      out += line(panel.plotX + x + ox * apron.reach * 0.2, panel.plotY + y + oy * apron.reach * 0.2, panel.plotX + x + ox * apron.reach * 0.8, panel.plotY + y + oy * apron.reach * 0.8, palette.dim, 0.8);
    }
  }
  for (const piece of boundary.pieces) {
    const t = boundary.thickness, [ix, iy] = piece.inward;
    const corners: Point[] = [piece.from, piece.to, [piece.to[0] + ix * t, piece.to[1] + iy * t], [piece.from[0] + ix * t, piece.from[1] + iy * t]];
    // On a finishes sheet the wall shows its material (or paint); otherwise it is drawn as a wall.
    const color = piece.color ?? MATERIAL_BY_KEYWORD.get(piece.material)?.color ?? palette.wall;
    out += `<polygon data-line="${boundary.line}" points="${corners.map(at).join(' ')}" fill="${finishes ? color : palette.wall}" fill-opacity="${finishes ? 1 : 0.75}" stroke="${finishes ? darker(color, 0.45) : 'none'}" stroke-width="0.8" ${SCALE_FREE}/>`;
    if (piece.fence) {
      const off = t / 2;
      out += line(panel.plotX + piece.from[0] + ix * off, panel.plotY + piece.from[1] + iy * off, panel.plotX + piece.to[0] + ix * off, panel.plotY + piece.to[1] + iy * off, palette.ink, 1, 'stroke-dasharray="1 2"');
    }
  }
  for (const lamp of boundary.lamps) {
    const x = panel.plotX + lamp.at[0] + lamp.inward[0] * boundary.thickness / 2, y = panel.plotY + lamp.at[1] + lamp.inward[1] * boundary.thickness / 2;
    out += `<circle data-line="${lamp.line}" cx="${r3(x)}" cy="${r3(y)}" r="0.45" fill="#ffe7a3" stroke="${palette.electrical}" stroke-width="1" ${SCALE_FREE}/>`;
  }
  for (const placed of boundary.gates) {
    const [ix, iy] = placed.inward, gate = placed.gate;
    const [fx, fy] = placed.from, [tx, ty] = placed.to;
    const px = (v: number): number => panel.plotX + v, py = (v: number): number => panel.plotY + v;
    if (gate.style === 'sliding') {
      out += line(px(fx + ix * 0.3), py(fy + iy * 0.3), px(tx + ix * 0.3), py(ty + iy * 0.3), gate.color ?? palette.ink, 2.5) + line(px(fx), py(fy), px(tx), py(ty), palette.dim, 1, 'stroke-dasharray="4 3"');
    } else {
      const mx = (fx + tx) / 2, my = (fy + ty) / 2, half = Math.hypot(tx - fx, ty - fy) / 2;
      for (const [hx, hy] of [[fx, fy], [tx, ty]] as const) {
        const ex = hx + ix * half, ey = hy + iy * half;
        out += line(px(hx), py(hy), px(ex), py(ey), gate.color ?? palette.ink, 1.6);
        const sweep = (ex - hx) * (my - hy) - (ey - hy) * (mx - hx) > 0 ? 1 : 0;
        out += `<path d="M${r3(px(ex))} ${r3(py(ey))} A${r3(half)} ${r3(half)} 0 0 ${sweep} ${r3(px(mx))} ${r3(py(my))}" fill="none" stroke="${palette.dim}" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="3 2"/>`;
      }
    }
    out += `<g data-line="${gate.line}">${text(px((fx + tx) / 2 - ix * 1.2), py((fy + ty) / 2 - iy * 1.2), 0.6, gate.label.toUpperCase(), `fill="${palette.ink}" font-weight="600"`)}</g>`;
    if (gate.role === 'main') out += entryArrow(px((fx + tx) / 2 + ix * 1.5), py((fy + ty) / 2 + iy * 1.5), placed.inward, '', palette);
  }
  return out;
}

function siteSymbol(placed: PlacedSiteItem, panel: Panel, palette: Palette, units: 'ft' | 'm'): string {
  const { item, rect: box } = placed, feature = item.feature;
  const x = panel.plotX + box.x, y = panel.plotY + box.y, cx = x + box.width / 2, cy = y + box.height / 2;
  const radius = Math.min(box.width, box.height) / 2;
  const round = (fill: string, stroke: string, r = radius): string => `<circle class="site" data-line="${item.line}" cx="${r3(cx)}" cy="${r3(cy)}" r="${r3(r)}" fill="${fill}" stroke="${stroke}" stroke-width="1" ${SCALE_FREE}/>`;
  if (feature.keyword === 'pot') return round(feature.color, '#8a5a3c') + `<circle cx="${r3(cx)}" cy="${r3(cy)}" r="${r3(radius * 0.6)}" fill="#6c9b52"/>`;
  if (BURIED_FEATURES.has(feature.keyword)) {
    // Below ground: dashed, as on a drawing, with its cover.
    const cover = Math.min(2, box.width * 0.4, box.height * 0.6);
    return rect(x, y, box.width, box.height, `class="site" data-line="${item.line}" fill="${feature.color}" fill-opacity="0.6" stroke="#41607a" stroke-width="1.2" ${SCALE_FREE} stroke-dasharray="6 3"`)
      + (feature.keyword === 'manhole' ? round('#ffffff', '#41607a', radius * 0.7) + line(cx - radius * 0.7, cy, cx + radius * 0.7, cy, '#41607a', 0.8) + line(cx, cy - radius * 0.7, cx, cy + radius * 0.7, '#41607a', 0.8)
        : feature.keyword === 'gullytrap' ? line(x, cy, x + box.width, cy, '#41607a', 0.8) + line(cx, y, cx, y + box.height, '#41607a', 0.8)
          : rect(x + 0.4, y + 0.4, cover, cover, `fill="#ffffff" stroke="#41607a" stroke-width="1" ${SCALE_FREE}`) + text(cx, cy, Math.min(0.75, box.width / 9), item.label, `fill="#1f3a52" font-weight="600"`));
  }
  if (feature.keyword === 'borewell') return round('#ffffff', '#41607a') + round('#41607a', '#41607a', radius * 0.4) + text(cx, y + box.height + 0.6, 0.55, item.label, `fill="${palette.ink}"`);
  if (feature.keyword === 'standtank') return [[x, y], [x + box.width - 0.4, y], [x, y + box.height - 0.4], [x + box.width - 0.4, y + box.height - 0.4]].map(([px = 0, py = 0]) => rect(px, py, 0.4, 0.4, `fill="${palette.column}"`)).join('')
    + round(feature.color, palette.dim, radius * 0.9) + text(cx, cy, Math.min(0.7, box.width / 8), 'Tank', 'fill="#ffffff"');
  if (feature.keyword === 'firepit') return round('#bdb8b0', '#6b6e73') + `<circle cx="${r3(cx)}" cy="${r3(cy)}" r="${r3(radius * 0.55)}" fill="#e08a3c"/>`;
  if (feature.keyword === 'umbrella') {
    let umbrella = round(feature.color, palette.dim);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; umbrella += line(cx, cy, cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, palette.dim, 0.6); }
    return umbrella;
  }
  if (feature.keyword === 'pergola' || feature.keyword === 'shade') {
    let frame = rect(x, y, box.width, box.height, `class="site" data-line="${item.line}" fill="${feature.keyword === 'shade' ? feature.color : 'none'}" fill-opacity="0.7" stroke="${feature.keyword === 'shade' ? palette.dim : '#8a6a46'}" stroke-width="1" ${SCALE_FREE} stroke-dasharray="${feature.keyword === 'shade' ? '4 2' : 'none'}"`);
    if (feature.keyword === 'pergola') for (let gx = x + 1; gx < x + box.width - 0.2; gx += 1) frame += line(gx, y, gx, y + box.height, '#b58a5c', 0.8);
    for (const [px, py] of [[x, y], [x + box.width, y], [x, y + box.height], [x + box.width, y + box.height]] as const) frame += rect(px - 0.25, py - 0.25, 0.5, 0.5, `fill="${palette.column}"`);
    return frame;
  }
  if (feature.keyword === 'lounger' || feature.keyword === 'seat' || feature.keyword === 'patiotable') {
    let piece = rect(x, y, box.width, box.height, `class="site" data-line="${item.line}" fill="${feature.color}" stroke="${palette.furniture}" stroke-width="1" ${SCALE_FREE} rx="${feature.keyword === 'patiotable' ? r3(radius) : 0.2}"`);
    if (feature.keyword === 'lounger') piece += line(x, y + Math.min(2, box.height / 3), x + box.width, y + Math.min(2, box.height / 3), palette.furniture, 0.8);
    return piece;
  }
  if (feature.keyword === 'tree' || feature.keyword === 'shrub') {
    let tree = `<circle data-line="${item.line}" cx="${r3(cx)}" cy="${r3(cy)}" r="${r3(radius)}" fill="${feature.color}" fill-opacity="0.75" stroke="#4f7a43" stroke-width="1" ${SCALE_FREE}/>`;
    if (feature.keyword === 'tree') {
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; tree += `<circle cx="${r3(cx + Math.cos(a) * radius * 0.55)}" cy="${r3(cy + Math.sin(a) * radius * 0.55)}" r="${r3(radius * 0.4)}" fill="none" stroke="#4f7a43" stroke-width="0.6" ${SCALE_FREE}/>`; }
      tree += `<circle cx="${r3(cx)}" cy="${r3(cy)}" r="0.35" fill="#6b4f36"/>`;
    }
    return tree;
  }
  let out = rect(x, y, box.width, box.height, `class="site" data-line="${item.line}" fill="${feature.color}" stroke="${palette.plot}" stroke-width="0.8" ${SCALE_FREE}${feature.keyword === 'hedge' ? ' rx="0.8"' : ''}`);
  if (feature.keyword === 'steps') for (let gy = y + box.height / 3; gy < y + box.height - 0.1; gy += box.height / 3) out += line(x, gy, x + box.width, gy, palette.dim, 0.8);
  if (feature.keyword === 'hedge') return out;
  if (feature.keyword === 'pool') out += rect(x + 0.6, y + 0.6, box.width - 1.2, box.height - 1.2, `fill="#6fbfe0" stroke="#ffffff" stroke-width="1.5" ${SCALE_FREE}`);
  if (feature.keyword === 'lawn' || feature.keyword === 'garden') {
    for (let gx = x + 1; gx < x + box.width - 0.5; gx += 2) for (let gy = y + 1; gy < y + box.height - 0.5; gy += 2) out += `<path d="M${r3(gx)} ${r3(gy)}l0.2 -0.35M${r3(gx)} ${r3(gy)}l-0.2 -0.3" stroke="#7fae6e" stroke-width="0.6" ${SCALE_FREE}/>`;
  }
  if (feature.keyword === 'deck' || feature.keyword === 'porch') for (let gy = y + 0.5; gy < y + box.height; gy += 0.5) out += line(x, gy, x + box.width, gy, '#c7ad8a', 0.5);
  const size = Math.min(0.8, box.height / 3, box.width / 6);
  out += text(x + box.width / 2, y + box.height / 2, size, item.label, `fill="${palette.ink}" font-weight="600" paint-order="stroke" stroke="#ffffff" stroke-width="0.2"`);
  out += text(x + box.width / 2, y + box.height / 2 + size * 1.1, size * 0.75, `${formatDimension(box.width, units)} × ${formatDimension(box.height, units)}`, `fill="${palette.muted}"`);
  return out;
}

export function renderSheet(compiled: Compiled, options: RenderOptions): RenderedSheet {
  const { layers, palette, interactive } = options;
  const units = compiled.document.units;
  const panels = arrangePanels(compiled, options.floorIndexes);
  const extents = extentsOf(panels);
  const has = (layer: Layer): boolean => layers.has(layer);
  const out: string[] = [definitions(palette)];
  if (interactive) out.push(rect(extents.x - 400, extents.y - 400, extents.width + 800, extents.height + 800, 'fill="url(#fs-grid)"'));
  const plot = compiled.document.plot;

  for (const panel of panels) {
    const { layout } = panel;
    const floor = layout.floor;
    out.push('<g class="floor">');
    out.push(text(panel.left, panel.floorY - 5.2, 1.4, floor.label, `fill="${palette.ink}" font-weight="600" data-line="${floor.line}"`, 'start'));
    if (has('site') && plot?.polygon) {
      const polygon = plot.polygon;
      // The ground cover shows on a finishes sheet (grass stays the plot's light tint).
      const groundFill = has('finishes') && plot.ground !== 'grass' ? materialFill(plot.ground, palette) : palette.plotFill;
      out.push(`<polygon class="plot" data-line="${plot.line}" points="${polygon.map(([x, y]) => `${r3(panel.plotX + x)},${r3(panel.plotY + y)}`).join(' ')}" fill="${groundFill}" stroke="${palette.plot}" stroke-width="1.2" ${SCALE_FREE} stroke-dasharray="7 4"/>`);
      if (plot.gapEnd) {
        const [gx, gy] = plot.gapEnd, [sx, sy] = polygon[0] ?? [0, 0];
        out.push(line(panel.plotX + gx, panel.plotY + gy, panel.plotX + sx, panel.plotY + sy, palette.error, 2));
        out.push(`<circle cx="${r3(panel.plotX + gx)}" cy="${r3(panel.plotY + gy)}" r="0.4" fill="${palette.error}"/>`);
      }
      polygon.forEach(([x0, y0], index) => {
        const [x1, y1] = plot.gapEnd && index === polygon.length - 1 ? plot.gapEnd : polygon[(index + 1) % polygon.length] ?? [0, 0];
        const length = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (y1 - y0) / length, ny = -(x1 - x0) / length;
        out.push(text(panel.plotX + (x0 + x1) / 2 + nx * 0.9, panel.plotY + (y0 + y1) / 2 + ny * 0.9, 0.7, formatDimension(plot.sides[index] ?? length, units), `fill="${palette.plot}"`));
      });
    }
    if (has('site')) for (const placed of compiled.site) {
      out.push(siteSymbol(placed, panel, palette, units));
      // A car's rect is in plot coordinates: draw it with the plot as its frame.
      for (const car of placed.items) out.push(itemSymbol(car, { ...panel, floorX: panel.plotX, floorY: panel.plotY }, palette));
    }
    if (has('site') && compiled.boundary) out.push(boundarySymbol(compiled.boundary, panel, palette, has('finishes')));
    if (!(floor.width > 0 && floor.depth > 0)) { out.push('</g>'); continue; }
    const showWalls = has('structure');
    const outlinePoints = (points: readonly Point[]): string => points.map(([x, y]) => `${r3(panel.floorX + x)},${r3(panel.floorY + y)}`).join(' ');
    if (layout.outline) out.push(`<polygon class="shell" data-line="${floor.line}" points="${outlinePoints(layout.outline.outer)}" fill="${palette.room}" stroke="${showWalls ? 'transparent' : palette.dim}" stroke-width="1" ${SCALE_FREE}/>`);
    else out.push(rect(panel.floorX, panel.floorY, floor.width, floor.depth, `class="shell" data-line="${floor.line}" fill="${palette.room}" stroke="${showWalls ? 'transparent' : palette.dim}" stroke-width="1" ${SCALE_FREE}`));
    layout.openAreas.forEach((area, index) => {
      out.push(rect(panel.floorX + area.x, panel.floorY + area.y, area.width, area.height, `class="open-area" data-line="${floor.line}" fill="${has('finishes') ? materialFill('wood', palette) : palette.room}"`));
      if (has('labels') && area.width >= 4 && area.height >= 4) {
        const size = Math.min(0.7, area.height / 3, area.width / 7);
        out.push(text(panel.floorX + area.x + area.width / 2, panel.floorY + area.y + area.height / 2, size, `Open ${formatDimension(area.width, units)} × ${formatDimension(area.height, units)}`, `fill="${palette.dim}" font-style="italic" data-open="${panel.floorIndex}:${index}"`));
      }
    });
    if (layout.openAreas.length > 1 || (layout.openAreas.length && layout.spaces.length)) {
      for (const area of layout.openAreas) if (area.width >= 4 && area.height >= 4) out.push(rect(panel.floorX + area.x, panel.floorY + area.y, area.width, area.height, `fill="none" stroke="${palette.dim}" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="2 3" pointer-events="none"`));
    }
    const fills = layout.spaces.map(placed => (placed.space.kind === 'void' ? 'url(#fs-void)' : has('finishes') || placed.space.kind === 'balcony' ? materialFill(placed.space.finish ?? (has('finishes') ? 'wood' : null), palette) : palette.room));
    layout.spaces.forEach((placed, index) => {
      const fill = fills[index] ?? palette.room;
      out.push(rect(panel.floorX + placed.clear.x, panel.floorY + placed.clear.y, placed.clear.width, placed.clear.height, `class="room" data-line="${placed.space.line}" fill="${fill}"`));
    });
    if (has('finishes')) {
      for (const zone of layout.flooring) out.push(rect(panel.floorX + zone.x, panel.floorY + zone.y, zone.width, zone.height, `data-line="${zone.line}" fill="${materialFill(zone.material, palette)}" stroke="${darker(MATERIAL_BY_KEYWORD.get(zone.material)?.color ?? '#999999', 0.35)}" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="3 2"`));
      // A wall finish is a strip along the wall's inside face.
      for (const finish of layout.wallFinishes) {
        const band = finish.band, depth = 0.35, color = finish.color ?? MATERIAL_BY_KEYWORD.get(finish.material)?.color ?? '#999999';
        const across0 = band.inward > 0 ? band.innerFace : band.innerFace - depth;
        const box = band.horizontal
          ? { x: panel.floorX + finish.start, y: panel.floorY + across0, width: finish.end - finish.start, height: depth }
          : { x: panel.floorX + across0, y: panel.floorY + finish.start, width: depth, height: finish.end - finish.start };
        out.push(rect(box.x, box.y, box.width, box.height, `data-line="${finish.line}" fill="${color}" stroke="${darker(color, 0.4)}" stroke-width="0.8" ${SCALE_FREE}`));
      }
    }
    // A ledge round a void: floor again, with its rail on the inner edge.
    for (const placed of layout.spaces) {
      if (placed.space.kind !== 'void' || !placed.space.ledges.length) continue;
      const opening = openingOf(placed);
      for (const strip of openAreasOf(placed.clear, [opening])) out.push(rect(panel.floorX + strip.x, panel.floorY + strip.y, strip.width, strip.height, `data-line="${placed.space.line}" fill="${palette.room}"`));
      for (const ledge of placed.space.ledges) {
        if (!ledge.rail) continue;
        const [x0, y0, x1, y1] = ledge.side === 'n' ? [opening.x, opening.y, opening.x + opening.width, opening.y] : ledge.side === 's' ? [opening.x, opening.y + opening.height, opening.x + opening.width, opening.y + opening.height]
          : ledge.side === 'w' ? [opening.x, opening.y, opening.x, opening.y + opening.height] : [opening.x + opening.width, opening.y, opening.x + opening.width, opening.y + opening.height];
        out.push(line(panel.floorX + x0, panel.floorY + y0, panel.floorX + x1, panel.floorY + y1, palette.ink, 2));
      }
    }
    if (showWalls) for (const run of [...layout.walls, ...layout.underWalls]) for (const [a, b] of run.pieces) out.push(runRect(run, a, b, panel, `fill="${run.rail ? palette.dim : palette.wall}"`));
    // Half walls: hatched thinner than a full wall; bars or glass above show as a line along the middle.
    if (showWalls) for (const half of layout.halfWalls) {
      const run: WallRun = { horizontal: half.horizontal, near: half.near, far: half.far, exterior: half.exterior, rail: false, pieces: [] };
      out.push(`<g data-line="${half.line}">${runRect(run, half.start, half.end, panel, `fill="${palette.room}" stroke="${palette.wall}" stroke-width="1.4" ${SCALE_FREE}`)}`);
      const mid = (half.near + half.far) / 2;
      if (half.above) {
        const [x0, y0, x1, y1] = half.horizontal ? [half.start, mid, half.end, mid] : [mid, half.start, mid, half.end];
        out.push(line(panel.floorX + x0, panel.floorY + y0, panel.floorX + x1, panel.floorY + y1, half.above === 'glass' ? '#4f9bc4' : palette.ink, 1.4));
      }
      out.push('</g>');
    }
    if (showWalls && layout.outline) for (const wall of layout.outline.angled) out.push(`<polygon points="${outlinePoints([wall.from, wall.to, wall.innerTo, wall.innerFrom])}" fill="${palette.wall}"/>`);
    if (has('openings')) for (const placed of layout.openings) {
      if (!placed.opening.entrance) continue;
      const band = placed.band, middle = (placed.start + placed.end) / 2;
      const [ox, oy] = band.horizontal ? [middle, band.outerFace] : [band.outerFace, middle];
      const inward: Point = band.horizontal ? [0, band.inward] : [band.inward, 0];
      out.push(entryArrow(panel.floorX + ox, panel.floorY + oy, inward, 'ENTRY', palette));
    }
    // On a raised building, the way up to each entrance: step lines, or a ramp with an arrow.
    const plinth = compiled.document.buildings[floor.building]?.plinth ?? 0;
    if (has('openings') && plinth > 0 && floor.level === 0) for (const placed of layout.openings) {
      const band = placed.band, access = placed.opening.access;
      if (!band.exterior || !placed.opening.entrance) continue;
      const outward = band.inward > 0 ? -1 : 1, steps = Math.ceil(plinth / 0.6);
      const reach = access?.reach ?? (access?.way === 'ramp' ? (plinth + 0.5) * 8 : steps);
      const corner = (along: number, out: number): [number, number] => (band.horizontal ? [panel.floorX + along, panel.floorY + band.outerFace + outward * out] : [panel.floorX + band.outerFace + outward * out, panel.floorY + along]);
      const from = placed.start - 0.5, to = placed.end + 0.5;
      out.push(`<polygon data-line="${placed.opening.line}" points="${[corner(from, 0), corner(to, 0), corner(to, reach), corner(from, reach)].map(([x, y]) => `${r3(x)},${r3(y)}`).join(' ')}" fill="#e3ddd1" stroke="${palette.dim}" stroke-width="0.8" ${SCALE_FREE}/>`);
      if (access?.way === 'ramp') {
        const [x0, y0] = corner((from + to) / 2, reach - 0.5), [x1, y1] = corner((from + to) / 2, 0.5);
        out.push(line(x0, y0, x1, y1, palette.dim, 1), text((x0 + x1) / 2, (y0 + y1) / 2, 0.7, 'ramp up', `fill="${palette.dim}"`));
      } else for (let i = 1; i < steps; i++) { const [x0, y0] = corner(from, reach * i / steps), [x1, y1] = corner(to, reach * i / steps); out.push(line(x0, y0, x1, y1, palette.dim, 0.8)); }
    }
    if (has('openings')) for (const placed of layout.openings) out.push(`<g data-line="${placed.opening.line}">${openingSymbol(placed, panel, palette, fills[placed.spaceIndex]?.startsWith('url') ? palette.room : fills[placed.spaceIndex] ?? palette.room)}</g>`);
    // Over a room built under it the stair is drawn faint, so the room reads.
    if (showWalls) for (const stair of layout.stairs) out.push(layout.spaces[stair.spaceIndex]?.space.below ? `<g opacity="0.3">${stairSymbol(stair.plan, panel, palette)}</g>` : stairSymbol(stair.plan, panel, palette));
    // The walled part under an enclosed stair.
    if (showWalls) for (const { enclosure, spaceIndex } of layout.stairs) {
      // A written room under the stair is drawn with its own walls and name.
      if (!enclosure || layout.spaces[spaceIndex]?.space.below) continue;
      out.push(rect(panel.floorX + enclosure.x, panel.floorY + enclosure.y, enclosure.width, enclosure.height, `data-line="${layout.spaces[spaceIndex]?.space.line ?? 0}" fill="none" stroke="${palette.wall}" stroke-width="3" ${SCALE_FREE} stroke-dasharray="9 4"`));
      out.push(text(panel.floorX + enclosure.x + enclosure.width / 2, panel.floorY + enclosure.y + enclosure.height - 0.6, 0.6, 'under: enclosed', `fill="${palette.muted}"`));
    }
    // Reflected ceiling: each room's ceiling tinted, with its finish and height; a cove's light line inside it.
    if (has('ceiling')) for (const placed of layout.spaces) {
      const space = placed.space, c = placed.clear;
      if (space.kind === 'void' || space.kind === 'balcony' && !space.covered || c.width <= 0 || c.height <= 0 || !standsAlone(placed)) continue;
      const open = placed.cover === 'none' || placed.cover ? `open above (${placed.cover})` : space.rises ? 'double height' : null;
      const material = space.ceiling ? MATERIAL_BY_KEYWORD.get(space.ceiling.material) : undefined;
      const height = space.ceiling?.height ?? layout.floor.storeyHeight - 0.5 + space.raise;
      if (!open) out.push(rect(panel.floorX + c.x, panel.floorY + c.y, c.width, c.height, `data-line="${space.line}" fill="${space.ceiling?.color ?? material?.color ?? '#eef0f2'}" fill-opacity="0.55"`));
      if (!open && space.ceiling?.material === 'cove') out.push(rect(panel.floorX + c.x + 1, panel.floorY + c.y + 1, Math.max(0, c.width - 2), Math.max(0, c.height - 2), `fill="none" stroke="#d99a2b" stroke-width="2" ${SCALE_FREE} stroke-dasharray="8 4"`));
      out.push(text(panel.floorX + c.x + c.width / 2, panel.floorY + c.y + c.height - Math.min(0.9, c.height / 4), Math.min(0.6, c.width / 14), open ?? `${material?.name ?? 'Plain'} · ${formatDimension(height, units)}`, `fill="${palette.muted}" paint-order="stroke" stroke="${palette.room}" stroke-width="0.15"`));
    }
    // Spacing tips: the floor that should be free, tinted under the items.
    if (has('spacing')) for (const zone of layout.tight) out.push(rect(panel.floorX + zone.x, panel.floorY + zone.y, zone.width, zone.height, `data-line="${zone.line}" fill="#f59e0b" fill-opacity="0.18" stroke="#d97706" stroke-width="0.8" ${SCALE_FREE} stroke-dasharray="3 2"`));
    const visibleItems = layout.items.filter(placed => has(placed.item.entry.layer));
    for (const placed of visibleItems.filter(p => p.item.entry.keyword === 'rug')) out.push(itemSymbol(placed, panel, palette));
    for (const placed of visibleItems.filter(p => p.item.entry.keyword !== 'rug' && p.item.entry.layer !== 'electrical')) out.push(itemSymbol(placed, panel, palette));
    if (showWalls) {
      const grid = compiled.document.buildings[floor.building]?.columns;
      // Beams under this floor, dashed; loads on the checks layer of each building's lowest floor.
      const inside = ([x, y]: readonly [number, number]): boolean => x >= floor.at.x - 0.01 && x <= floor.at.x + floor.width + 0.01 && y >= floor.at.y - 0.01 && y <= floor.at.y + floor.depth + 0.01;
      for (const beam of compiled.beams) {
        if (beam.building !== floor.building || !inside(beam.from) || !inside(beam.to)) continue;
        out.push(`<line data-line="${beam.line}" x1="${r3(panel.plotX + beam.from[0])}" y1="${r3(panel.plotY + beam.from[1])}" x2="${r3(panel.plotX + beam.to[0])}" y2="${r3(panel.plotY + beam.to[1])}" stroke="${palette.column}" stroke-width="4" ${SCALE_FREE} stroke-dasharray="10 4" stroke-opacity="0.7"/>`);
      }
      if (has('checks') && floor.level === 0) for (const load of compiled.loads) {
        if (load.building !== floor.building) continue;
        out.push(text(panel.plotX + load.at[0], panel.plotY + load.at[1] - 0.9, 0.75, `${load.name ? `${load.name} · ` : ''}${Math.round(load.tonnes)} t`, `fill="${palette.error}" font-weight="600" paint-order="stroke" stroke="${palette.room}" stroke-width="0.2"`));
      }
      // The regular grid's lines, dash-dot, with their names in bubbles off the north and west sides.
      if (has('checks') && layout.gridLines) {
        const bubble = (x: number, y: number, name: string): string => `<circle cx="${r3(x)}" cy="${r3(y)}" r="1.5" fill="${palette.room}" stroke="${palette.dim}" stroke-width="0.8" ${SCALE_FREE}/>` + text(x, y, 1.5, name, `fill="${palette.ink}"`);
        for (const { name, at } of layout.gridLines.x) out.push(line(panel.floorX + at, panel.floorY - 3, panel.floorX + at, panel.floorY + floor.depth, palette.dim, 0.5, 'stroke-dasharray="8 3 2 3"'), bubble(panel.floorX + at, panel.floorY - 4.5, name));
        for (const { name, at } of layout.gridLines.y) out.push(line(panel.floorX - 3, panel.floorY + at, panel.floorX + floor.width, panel.floorY + at, palette.dim, 0.5, 'stroke-dasharray="8 3 2 3"'), bubble(panel.floorX - 4.5, panel.floorY + at, name));
      }
      layout.columns.forEach(([x, y], index) => {
        const size = layout.columnSizes[index] ?? grid?.size ?? 1;
        out.push(rect(panel.floorX + x - size / 2, panel.floorY + y - size / 2, size, size, `fill="${palette.column}" data-line="${grid?.line ?? floor.line}"`));
      });
      // Columns standing in the open (under an upper floor) show on the ground floor's sheet.
      if (floor.level === 0) for (const post of compiled.posts) {
        if (post.building !== floor.building) continue;
        out.push(rect(panel.plotX + post.x - post.size / 2, panel.plotY + post.y - post.size / 2, post.size, post.size, `fill="${palette.column}" data-line="${post.line}"`));
      }
      // The floor above, where it reaches past this one: dashed, as on a construction drawing.
      const above = compiled.floors.find(other => other.floor.building === floor.building && other.floor.level === floor.level + 1 && other.floor.width > 0);
      if (above && floor.level >= 0) {
        const own = { x: floor.at.x, y: floor.at.y, x1: floor.at.x + floor.width, y1: floor.at.y + floor.depth };
        for (const r of footprintRects(above)) {
          if (r.x >= own.x - 0.01 && r.y >= own.y - 0.01 && r.x + r.width <= own.x1 + 0.01 && r.y + r.height <= own.y1 + 0.01) continue;
          out.push(rect(panel.plotX + r.x, panel.plotY + r.y, r.width, r.height, `fill="none" stroke="${palette.dim}" stroke-width="1" ${SCALE_FREE} stroke-dasharray="8 3 2 3" pointer-events="none" data-line="${above.floor.line}"`));
        }
        if (has('labels') && footprintRects(above).some(r => r.x < own.x - 0.01 || r.y < own.y - 0.01 || r.x + r.width > own.x1 + 0.01 || r.y + r.height > own.y1 + 0.01)) {
          const f = above.floor;
          out.push(text(panel.plotX + f.at.x + 0.4, panel.plotY + f.at.y + f.depth - 0.5, 0.55, `${f.label} above`, `fill="${palette.dim}" font-style="italic"`, 'start'));
        }
      }
    }
    for (const placed of visibleItems.filter(p => p.item.entry.layer === 'electrical')) out.push(itemSymbol(placed, panel, palette));
    if (has('checks')) for (const issue of layout.issues) {
      const { x, y, width, height } = issue.rect;
      // A long span is advice, drawn quietly so it does not read as a room; the others are faults.
      if (issue.kind === 'span') {
        out.push(rect(panel.floorX + x + 0.3, panel.floorY + y + 0.3, Math.max(0, width - 0.6), Math.max(0, height - 0.6), `data-line="${issue.line}" fill="none" stroke="#d97706" stroke-width="1" stroke-dasharray="4 4" pointer-events="none" ${SCALE_FREE}`));
        if (width > 3 && height > 2) out.push(text(panel.floorX + x + width / 2, panel.floorY + y + height - 0.9, 0.55, 'long span: add a beam or column', `fill="#b45309"`));
      } else out.push(rect(panel.floorX + x, panel.floorY + y, width, height, `data-line="${issue.line}" fill="url(#fs-issue)" stroke="${palette.error}" stroke-width="2" ${SCALE_FREE}`));
    }
    // A stair with a room under it is named by that room.
    if (has('labels')) for (const placed of layout.spaces.filter(placed => !placed.space.below)) out.push(roomLabel(placed, panel, palette, units, has('finishes')));
    if (has('dimensions')) {
      out.push(dimensionLine(panel.floorX, panel.floorY - 2, panel.floorX + floor.width, panel.floorY - 2, formatDimension(floor.width, units), palette));
      out.push(dimensionLine(panel.floorX - 2, panel.floorY, panel.floorX - 2, panel.floorY + floor.depth, formatDimension(floor.depth, units), palette));
    }
    out.push('</g>');
  }

  if (interactive) {
    out.push('<g class="overlay">');
    for (const panel of panels) {
      const { layout } = panel;
      const floor = layout.floor;
      if (layers.has('site')) compiled.site.forEach((placed, index) => {
        const { x, y, width, height } = placed.rect, px = panel.plotX + x, py = panel.plotY + y, grip = 0.45;
        out.push(rect(px, py, width, height, `class="site-hit" data-site="${index}" data-panel="${panel.floorIndex}" data-line="${placed.item.line}"`));
        const edges: [string, number, number, number, number][] = [['n', px, py - grip, width, 2 * grip], ['s', px, py + height - grip, width, 2 * grip], ['w', px - grip, py, 2 * grip, height], ['e', px + width - grip, py, 2 * grip, height]];
        for (const [edge, ex, ey, ew, eh] of edges) out.push(rect(ex, ey, ew, eh, `class="site-edge ${edge}" data-site="${index}" data-edge="${edge}" data-panel="${panel.floorIndex}" data-line="${placed.item.line}"`));
        placed.items.forEach((car, carIndex) => out.push(rect(panel.plotX + car.rect.x, panel.plotY + car.rect.y, car.rect.width, car.rect.height, `class="item-hit" data-site-car="${index}:${carIndex}" data-panel="${panel.floorIndex}" data-line="${car.item.line}"`)));
      });
      layout.openAreas.forEach((area, index) => out.push(rect(panel.floorX + area.x, panel.floorY + area.y, area.width, area.height, `class="open-hit" data-open="${panel.floorIndex}:${index}"`)));
      for (const run of layout.walls) {
        // The line a drag moves: a partition's centre, or the floor edge for an outer wall.
        const extent = run.horizontal ? floor.depth : floor.width;
        const position = !run.exterior ? (run.near + run.far) / 2 : Math.abs(run.near) < 1e-3 ? 0 : extent;
        for (const [a, b] of run.pieces) out.push(runRect(run, a, b, panel, `class="wall-hit ${run.horizontal ? 'y' : 'x'}" data-wall="${panel.floorIndex}" data-axis="${run.horizontal ? 'y' : 'x'}" data-position="${r3(position)}"`, 0.25));
      }
      if (layers.has('openings')) layout.openings.forEach((placed, index) => {
        const box = bandRect({ ...placed.band, start: placed.start, end: placed.end }, panel);
        const pad = 0.35;
        const padded = placed.band.horizontal ? rect(box.x, box.y - pad, box.width, box.height + 2 * pad, '') : rect(box.x - pad, box.y, box.width + 2 * pad, box.height, '');
        out.push(padded.replace('/>', `class="opening-hit" data-opening="${panel.floorIndex}:${index}" data-line="${placed.opening.line}"/>`));
      });
      // Groups: a dashed outline (they are not walls) with a name tab to select and move them by.
      for (const group of layout.groups) {
        const x = panel.floorX + group.rect.x, y = panel.floorY + group.rect.y, name = group.block.label;
        const tag = `data-group="${panel.floorIndex}:${group.block.line}" data-line="${group.block.line}"`;
        out.push(rect(x + 0.15, y + 0.15, Math.max(0, group.rect.width - 0.3), Math.max(0, group.rect.height - 0.3), `class="group-outline" data-line="${group.block.line}" ${SCALE_FREE}`));
        const width = Math.min(group.rect.width - 0.3, name.length * 0.55 + 2);
        out.push(rect(x + 0.15, y + 0.15, width, 1.7, `class="group-tab" ${tag}`));
        out.push(text(x + 0.6, y + 1.35, 0.9, `▦ ${name}`, `class="group-name" pointer-events="none"`, 'start'));
      }
      layout.items.forEach((placed, index) => {
        if (!layers.has(placed.item.entry.layer)) return;
        const pad = placed.item.entry.mount === 'floor' ? 0 : 0.2;
        out.push(rect(panel.floorX + placed.rect.x - pad, panel.floorY + placed.rect.y - pad, placed.rect.width + 2 * pad, placed.rect.height + 2 * pad, `class="item-hit" data-item="${panel.floorIndex}:${index}" data-line="${placed.item.line}"`));
      });
    }
    const open = options.openArea;
    if (open) {
      const panel = panels.find(p => p.floorIndex === open.floorIndex), area = panel?.layout.openAreas[open.index];
      if (panel && area) out.push(rect(panel.floorX + area.x, panel.floorY + area.y, area.width, area.height, `fill="${palette.accent}" fill-opacity="0.1" stroke="${palette.accent}" stroke-width="2" ${SCALE_FREE} pointer-events="none"`));
    }
    const drop = options.dropTarget;
    if (drop) {
      const panel = panels.find(p => p.floorIndex === drop.floorIndex), placed = panel?.layout.spaces[drop.spaceIndex];
      if (panel && placed) out.push(rect(panel.floorX + placed.clear.x, panel.floorY + placed.clear.y, placed.clear.width, placed.clear.height, `fill="${palette.accent}" fill-opacity="0.12" stroke="${palette.accent}" stroke-width="2" ${SCALE_FREE} stroke-dasharray="6 4" pointer-events="none"`));
    }
    const wall = options.selection?.wall;
    if (wall) {
      const panel = panels.find(p => p.floorIndex === wall.floorIndex), placed = panel?.layout.spaces[wall.spaceIndex];
      if (panel && placed) {
        const box = bandRect(wallBand(placed, wall.side, panel.layout.floor), panel);
        out.push(rect(box.x - 0.1, box.y - 0.1, box.width + 0.2, box.height + 0.2, `fill="${palette.accent}" fill-opacity="0.45" pointer-events="none"`));
      }
    }
    out.push('</g>');
  }
  return { svg: out.join(''), panels, extents };
}

/** A standalone SVG document (export, thumbnails, the CLI). */
/** `floorIndexes`: draw only these floors (default: all). */
export function renderStandalone(compiled: Compiled, layers: ReadonlySet<Layer>, palette: Palette = LIGHT_PALETTE, pixelsPerFoot = 20, floorIndexes?: readonly number[]): string {
  const sheet = renderSheet(compiled, { layers, palette, interactive: false, ...(floorIndexes ? { floorIndexes } : {}) });
  const { x, y, width, height } = sheet.extents;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${Math.round(width * pixelsPerFoot)}" height="${Math.round(height * pixelsPerFoot)}" font-family="system-ui, -apple-system, Segoe UI, sans-serif"><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${palette.paper}"/>${sheet.svg}</svg>`;
}
