import type { Compiled } from '../engine/compile.ts';
import { FRAME_COLORS } from '../engine/catalog.ts';
import type { Construction, Finish, Side } from '../engine/model.ts';
import { standsAlone, porchPosts } from '../engine/layout.ts';
import { roofFaces, roofHeight } from '../engine/roof.ts';
import { formatDimension } from '../engine/units.ts';
import { definitions, materialFill, LIGHT_PALETTE, type Palette } from './svg.ts';

/** The four elevations, in the order a set of drawings shows them: front first, then clockwise. */
export const ELEVATIONS: readonly { readonly side: Side; readonly name: string }[] = [
  { side: 's', name: 'South elevation' }, { side: 'e', name: 'East elevation' }, { side: 'n', name: 'North elevation' }, { side: 'w', name: 'West elevation' },
];
const SLAB = 0.5, GAP = 16;
const CONSTRUCTION_FINISH: Readonly<Record<Construction, Finish>> = { wood: 'wood', masonry: 'plaster', concrete: 'concrete', steel: 'metal' };

/** Base height of each floor: the ground floor at 0, upper floors stacked, basements below. */
export function levelElevations(compiled: Compiled): number[] {
  return compiled.floors.map(({ floor }) => {
    const same = compiled.floors.map(l => l.floor).filter(other => other.building === floor.building);
    const heightAt = (level: number): number => same.find(other => other.level === level)?.storeyHeight ?? 10;
    let elevation = compiled.document.buildings[floor.building]?.plinth ?? 0;
    if (floor.level > 0) for (let level = 0; level < floor.level; level++) elevation += heightAt(level);
    else for (let level = -1; level >= floor.level; level--) elevation -= heightAt(level);
    return elevation;
  });
}

const r3 = (value: number): number => Math.round(value * 1000) / 1000;
const escapeXml = (text: string): string => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
const STROKE = 'vector-effect="non-scaling-stroke"';

interface Shape { readonly depth: number; readonly svg: string }

export interface RenderedElevations { readonly svg: string; readonly extents: { x: number; y: number; width: number; height: number } }

/**
 * Elevations drawn from the model: each storey's face toward the viewer in its cladding, its doors and windows,
 * hanging balconies, posts and the roof, nearer things over farther ones; levels marked at the side.
 */
export interface ElevationStyle {
  /** A presentation drawing: sky, lawn, soft shadows, lit glass; otherwise a line drawing with fills. */
  readonly render: boolean;
  /** Dusk: warm windows, wall lights and downlights glowing. */
  readonly evening: boolean;
}

export function renderElevations(compiled: Compiled, palette: Palette = LIGHT_PALETTE, sides: readonly Side[] = ELEVATIONS.map(e => e.side), style: ElevationStyle = { render: false, evening: false }): RenderedElevations {
  const units = compiled.document.units, elevations = levelElevations(compiled);
  const plotPoints = compiled.document.plot?.polygon ?? [];
  const xs = [...plotPoints.map(p => p[0]), ...compiled.floors.flatMap(l => [l.floor.at.x, l.floor.at.x + l.floor.width])];
  const ys = [...plotPoints.map(p => p[1]), ...compiled.floors.flatMap(l => [l.floor.at.y, l.floor.at.y + l.floor.depth])];
  const minX = Math.min(...xs, 0), maxX = Math.max(...xs, 1), minY = Math.min(...ys, 0), maxY = Math.max(...ys, 1);
  const tops = compiled.floors.map((layout, index) => (elevations[index] ?? 0) + layout.floor.storeyHeight + (layout.floor.roof ? roofHeight(layout.floor.roof, { x: 0, y: 0, width: layout.floor.width, height: layout.floor.depth }) : 0));
  const top = Math.max(12, ...tops) + 3;
  const out: string[] = [definitions(palette), `<defs>
    <linearGradient id="fs-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${style.evening ? '#1d2a44' : '#8fb8de'}"/><stop offset="1" stop-color="${style.evening ? '#e0a46e' : '#e8f1f8'}"/></linearGradient>
    <linearGradient id="fs-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${style.evening ? '#ffe2a8' : '#dcecf5'}"/><stop offset="1" stop-color="${style.evening ? '#f0a95a' : '#8fb1c6'}"/></linearGradient>
    <radialGradient id="fs-glow"><stop offset="0" stop-color="#ffe7b0" stop-opacity="0.9"/><stop offset="1" stop-color="#ffd08a" stop-opacity="0"/></radialGradient>
    <filter id="fs-shadow" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="0.6" dy="0.4" stdDeviation="0.5" flood-color="#000" flood-opacity="0.25"/></filter>
  </defs>`];
  const glassFill = style.render ? 'url(#fs-glass)' : '#c9dfea';
  const line = style.render ? 0.6 : 1.1;
  // Two to a row: front and right side on top, back and left side under them.
  let cursor = 0, widest = 0;
  const rowHeight = top + 8;
  sides.forEach((side, sideIndex) => {
    if (sideIndex === 2) { widest = Math.max(widest, cursor - GAP); cursor = 0; }
    const rowOffset = sideIndex >= 2 ? rowHeight : 0;
    out.push(`<g transform="translate(0 ${r3(rowOffset)})">`);
    const horizontal = side === 'n' || side === 's';
    const span = horizontal ? maxX - minX : maxY - minY;
    // u runs left to right as the viewer sees it; depth grows toward the viewer.
    const u = (x: number, y: number): number => cursor + (side === 's' ? x - minX : side === 'n' ? maxX - x : side === 'e' ? maxY - y : y - minY);
    const depthOf = (x: number, y: number): number => (side === 's' ? y : side === 'n' ? -y : side === 'e' ? x : -x);
    const v = (height: number): number => -height;
    const shapes: Shape[] = [];
    const polygon = (points: readonly (readonly [number, number])[], depth: number, attributes: string): void => {
      shapes.push({ depth, svg: `<polygon points="${points.map(([a, b]) => `${r3(a)},${r3(b)}`).join(' ')}" ${attributes}/>` });
    };
    const box = (u0: number, u1: number, h0: number, h1: number, depth: number, attributes: string): void => {
      polygon([[Math.min(u0, u1), v(h0)], [Math.max(u0, u1), v(h0)], [Math.max(u0, u1), v(h1)], [Math.min(u0, u1), v(h1)]], depth, attributes);
    };
    const levelMarks = new Map<string, number>();
    const glows: string[] = [];
    const glow = (cu: number, height: number, radius: number): void => { if (style.evening) glows.push(`<circle cx="${r3(cu)}" cy="${r3(v(height))}" r="${r3(radius)}" fill="url(#fs-glow)"/>`); };
    compiled.floors.forEach((layout, index) => {
      const floor = layout.floor, base = elevations[index] ?? 0;
      if (!(floor.width > 0) || floor.level < 0) return;
      const construction = compiled.document.buildings[floor.building]?.construction ?? 'masonry';
      const cladding = floor.cladding ?? CONSTRUCTION_FINISH[construction];
      const claddingFill = floor.claddingColor ?? materialFill(cladding, palette);
      const x0 = floor.at.x, x1 = floor.at.x + floor.width, y0 = floor.at.y, y1 = floor.at.y + floor.depth;
      // The storey's face toward the viewer.
      const [ax, ay, bx, by] = side === 's' ? [x0, y1, x1, y1] : side === 'n' ? [x1, y0, x0, y0] : side === 'e' ? [x1, y1, x1, y0] : [x0, y0, x0, y1];
      const faceDepth = depthOf(ax, ay), wallTop = base + floor.storeyHeight - (compiled.floors.some(other => other.floor.building === floor.building && other.floor.level === floor.level + 1) ? 0 : SLAB);
      box(u(ax, ay), u(bx, by), base, wallTop, faceDepth, `fill="${claddingFill}" stroke="${palette.ink}" stroke-width="1.1" ${STROKE}`);
      const plinth = compiled.document.buildings[floor.building]?.plinth ?? 0;
      if (floor.level === 0) box(u(ax, ay), u(bx, by), base - SLAB - plinth, base, faceDepth, `fill="#b9b4aa" stroke="${palette.ink}" stroke-width="0.8" ${STROKE}`);
      // Steps up the plinth to an entrance in this face.
      if (floor.level === 0 && plinth > 0) for (const placed of layout.openings) {
        const band = placed.band;
        if (!band.exterior || band.side !== side || !placed.opening.entrance) continue;
        const at = (along: number): number => (band.horizontal ? u(x0 + along, band.line + y0) : u(band.line + x0, y0 + along));
        // A ramp seen head on is one sloped face; steps show each rise.
        if (placed.opening.access?.way === 'ramp') { box(at(placed.start - 0.5), at(placed.end + 0.5), base - plinth - SLAB, base, faceDepth + 0.03, `fill="#d8d3c8" stroke="${palette.ink}" stroke-width="0.8" ${STROKE}`); continue; }
        const steps = Math.ceil(plinth / 0.6), rise = plinth / steps;
        for (let i = 0; i < steps; i++) box(at(placed.start - 0.5 - (steps - i - 1) * 0.3), at(placed.end + 0.5 + (steps - i - 1) * 0.3), base - plinth - SLAB, base - plinth + rise * (i + 1), faceDepth + 0.03 - i * 0.001, `fill="#d8d3c8" stroke="${palette.ink}" stroke-width="0.8" ${STROKE}`);
      }
      levelMarks.set(`${floor.label}`, base);
      // Doors and windows in that face.
      for (const placed of layout.openings) {
        const band = placed.band;
        if (!band.exterior || band.rail || band.side !== side) continue;
        const at = (along: number): number => (band.horizontal ? u(x0 + along, band.line + y0) : u(band.line + x0, y0 + along));
        const s0 = at(placed.start), s1 = at(placed.end), depth = faceDepth + 0.01;
        const opening = placed.opening;
        if (opening.type === 'window') {
          const sill = base + (opening.sill ?? 3), head = Math.min(sill + (opening.height ?? 4), wallTop);
          const frame = FRAME_COLORS[opening.frame] ?? '#f2f0ea';
          box(s0, s1, sill, head, depth, `fill="${glassFill}" stroke="${frame === '#f2f0ea' ? palette.ink : frame}" stroke-width="1.6" ${STROKE}`);
          const lights = Math.max(1, Math.round(placed.width / 3));
          for (let i = 1; i < lights; i++) { const m = s0 + (s1 - s0) * i / lights; shapes.push({ depth, svg: `<line x1="${r3(m)}" y1="${r3(v(sill))}" x2="${r3(m)}" y2="${r3(v(head))}" stroke="${palette.ink}" stroke-width="1" ${STROKE}/>` }); }
          if (opening.grill) for (let m = Math.min(s0, s1) + 0.4; m < Math.max(s0, s1) - 0.2; m += 0.4) shapes.push({ depth: depth + 0.01, svg: `<line x1="${r3(m)}" y1="${r3(v(sill))}" x2="${r3(m)}" y2="${r3(v(head))}" stroke="#26272a" stroke-width="0.6" ${STROKE}/>` });
          box(s0 - 0.15, s1 + 0.15, sill - 0.15, sill, depth, `fill="#d8d3c8" stroke="${palette.ink}" stroke-width="0.6" ${STROKE}`);
        } else if (opening.type === 'door') {
          const head = Math.min(base + (opening.height ?? 7), wallTop);
          const leaf = opening.color ?? (opening.style === 'glass' || opening.style === 'french' || opening.material === 'glass' ? glassFill : FRAME_COLORS[opening.material] ?? '#b58a5c');
          box(s0, s1, base, head, depth, `fill="${leaf}" stroke="${palette.ink}" stroke-width="1.4" ${STROKE}`);
          const middle = (s0 + s1) / 2;
          if (opening.style === 'double' || opening.style === 'french' || opening.style === 'sliding') shapes.push({ depth, svg: `<line x1="${r3(middle)}" y1="${r3(v(base))}" x2="${r3(middle)}" y2="${r3(v(head))}" stroke="${palette.ink}" stroke-width="1" ${STROKE}/>` });
          if (opening.style === 'garage') for (let h = base + 1.75; h < head - 0.2; h += 1.75) shapes.push({ depth, svg: `<line x1="${r3(s0)}" y1="${r3(v(h))}" x2="${r3(s1)}" y2="${r3(v(h))}" stroke="${palette.ink}" stroke-width="0.7" ${STROKE}/>` });
        } else if (opening.type === 'glass') {
          box(s0, s1, base, wallTop, depth, `fill="${glassFill}" stroke="${palette.ink}" stroke-width="1.2" ${STROKE}`);
        } else {
          box(s0, s1, base, wallTop, depth, `fill="#5c5a55" fill-opacity="0.55" stroke="${palette.ink}" stroke-width="0.8" ${STROKE}`);
        }
        const sill = opening.type === 'window' ? base + (opening.sill ?? 3) : base;
        const head = Math.min(opening.type === 'window' ? sill + (opening.height ?? 4) : base + (opening.height ?? 7), wallTop);
        if (opening.surround) {
          const band = materialFill(opening.surround, palette), w = 0.45;
          polygon([[Math.min(s0, s1) - w, v(sill - (opening.type === 'window' ? w : 0))], [Math.max(s0, s1) + w, v(sill - (opening.type === 'window' ? w : 0))], [Math.max(s0, s1) + w, v(head + w)], [Math.min(s0, s1) - w, v(head + w)]], depth - 0.005, `fill="${band}" stroke="${palette.ink}" stroke-width="${line}" ${STROKE}`);
        }
        if (opening.canopy) box(Math.min(s0, s1) - 0.6, Math.max(s0, s1) + 0.6, head + 0.5, head + 0.9, depth + opening.canopy, `fill="#f2f0ea" stroke="${palette.ink}" stroke-width="${line}" ${STROKE}`);
      }
      // Feature cladding on the facade, behind the openings.
      for (const facade of layout.facades) {
        const band = facade.band;
        if (band.side !== side) continue;
        const at = (along: number): number => (band.horizontal ? u(x0 + along, band.line + y0) : u(band.line + x0, y0 + along));
        const room = layout.spaces[facade.spaceIndex], tall = wallTop + (room?.space.raise ?? 0);
        const fill = facade.color ?? materialFill(facade.material, palette), low = base - (floor.level === 0 ? SLAB : 0), high = Math.min(base + (facade.height ?? 1000), tall);
        if (!facade.slats) box(at(facade.start), at(facade.end), low, high, faceDepth + 0.005, `fill="${fill}" stroke="${palette.ink}" stroke-width="${line}" ${STROKE}`);
        else for (let along = facade.start; along < facade.end - 0.1; along += 0.5) box(at(along), at(Math.min(facade.end, along + 0.22)), low, high, faceDepth + 0.02, `fill="${fill}" stroke="${palette.ink}" stroke-width="0.4" ${STROKE}`);
      }
      // Taller rooms rise above the rest of the floor, with their own parapet on a flat roof.
      for (const placed of layout.spaces.filter(standsAlone)) {
        if (placed.space.raise <= 0) continue;
        const rx0 = x0 + placed.x, rx1 = rx0 + placed.width, ry0 = y0 + placed.y, ry1 = ry0 + placed.height;
        const [ax2, ay2, bx2, by2] = side === 's' ? [rx0, ry1, rx1, ry1] : side === 'n' ? [rx1, ry0, rx0, ry0] : side === 'e' ? [rx1, ry1, rx1, ry0] : [rx0, ry0, rx0, ry1];
        const parapet = floor.roof?.type === 'flat' && !floor.roof.rail ? floor.roof.parapet + SLAB : 0;
        box(u(ax2, ay2), u(bx2, by2), wallTop, wallTop + placed.space.raise + parapet, depthOf(ax2, ay2) - 0.02, `fill="${claddingFill}" stroke="${palette.ink}" stroke-width="${line}" ${STROKE}`);
        if (floor.roof && floor.roof.type !== 'flat') for (const face of roofFaces({ ...floor.roof, extras: [] }, { x: rx0, y: ry0, width: placed.width, height: placed.height })) {
          const points = face.points.map(([px, py, pz]) => [u(px, pz), v(wallTop + placed.space.raise + py)] as const);
          polygon(points, face.points.reduce((sum, [px, , pz]) => sum + depthOf(px, pz), 0) / face.points.length, `fill="${face.kind === 'roof' ? floor.roof.color ?? materialFill(floor.roof.material, palette) : claddingFill}" stroke="${palette.ink}" stroke-width="1" stroke-linejoin="round" ${STROKE}`);
        }
      }
      // Facade lights.
      for (const placed of layout.items) {
        if (!placed.item.outside || placed.item.entry.keyword !== 'sconce' || placed.item.placement.mode !== 'against' || placed.item.placement.side !== side) continue;
        const cu = u(x0 + placed.rect.x + placed.rect.width / 2, y0 + placed.rect.y + placed.rect.height / 2);
        box(cu - 0.22, cu + 0.22, base + 6, base + 6.9, faceDepth + 0.02, `fill="#26272a"`);
        glow(cu, base + 6.1, 2.2);
      }
      // Balconies hanging off the floor: the slab edge and a glass rail.
      for (const placed of layout.spaces.filter(standsAlone)) {
        if (!placed.space.outside) continue;
        const bx0 = x0 + placed.x, bx1 = bx0 + placed.width, by0 = y0 + placed.y, by1 = by0 + placed.height;
        const near = side === 's' ? by1 : side === 'n' ? by0 : side === 'e' ? bx1 : bx0;
        const [p0, p1] = horizontal ? [u(bx0, near), u(bx1, near)] : [u(near, by0), u(near, by1)];
        const depth = horizontal ? depthOf(bx0, near) : depthOf(near, by0);
        box(p0, p1, base - 0.6, base, depth, `fill="#cfccc6" stroke="${palette.ink}" stroke-width="1" ${STROKE}`);
        if (floor.level > 0 || !placed.space.posts) box(p0, p1, base, base + 3.5, depth, `fill="#c9dfea" fill-opacity="0.55" stroke="${palette.ink}" stroke-width="1" ${STROKE}`);
        const roofTop = base + floor.storeyHeight - SLAB;
        if (placed.space.covered) {
          box(Math.min(p0, p1) - 0.3, Math.max(p0, p1) + 0.3, roofTop, roofTop + 0.7, depth + 0.3, `fill="${claddingFill}" stroke="${palette.ink}" stroke-width="${line}" ${STROKE}`);
          for (let at = Math.min(p0, p1) + 3; at < Math.max(p0, p1) - 1; at += 6) glow(at, roofTop - 0.4, 2.6);
        }
      }
      // Porch posts, on hanging balconies and porches inside the floor alike.
      for (const placed of layout.spaces.filter(standsAlone)) {
        if (placed.space.kind !== 'balcony') continue;
        const height = placed.space.covered || !placed.space.outside ? base + floor.storeyHeight - SLAB : base + 4;
        for (const [lx, ly] of porchPosts(placed)) {
          const px = x0 + lx, py = y0 + ly, cu = u(px, py), postDepth = depthOf(px, py) + 0.1;
          const fill = `fill="#e9e4da" stroke="${palette.ink}" stroke-width="${line}" ${STROKE}`;
          box(cu - (placed.space.posts === 'square' ? 0.5 : 0.42), cu + (placed.space.posts === 'square' ? 0.5 : 0.42), base, height, postDepth, fill);
          if (placed.space.posts === 'square') continue;
          box(cu - 0.65, cu + 0.65, base, base + 0.6, postDepth + 0.01, fill);
          box(cu - 0.65, cu + 0.65, height - 0.5, height, postDepth + 0.01, fill);
          if (placed.space.posts === 'classical') for (const at of [-0.22, 0, 0.22]) shapes.push({ depth: postDepth + 0.02, svg: `<line x1="${r3(cu + at)}" y1="${r3(v(base + 0.8))}" x2="${r3(cu + at)}" y2="${r3(v(height - 0.7))}" stroke="#8d8678" stroke-width="0.7" ${STROKE}/>` });
        }
      }
      // A wing's own roof.
      for (const placed of layout.spaces.filter(standsAlone)) {
        const own = placed.space.roof;
        if (!own) continue;
        const top = wallTop + placed.space.raise;
        for (const face of roofFaces(own, { x: x0 + placed.x, y: y0 + placed.y, width: placed.width, height: placed.height })) {
          const points = face.points.map(([px, py, pz]) => [u(px, pz), v(top + py)] as const);
          polygon(points, face.points.reduce((sum, [px, , pz]) => sum + depthOf(px, pz), 0) / face.points.length, `fill="${face.kind === 'roof' ? own.color ?? materialFill(own.material, palette) : claddingFill}" stroke="${palette.ink}" stroke-width="1" stroke-linejoin="round" ${STROKE}`);
        }
      }
      // The roof: every face projected, gable ends in the cladding.
      const roof = floor.roof;
      if (roof) {
        const roofBase = wallTop + (roof.type === 'flat' ? SLAB : 0);
        const cover = roof.color ?? materialFill(roof.material, palette);
        if (roof.type === 'flat') box(u(ax, ay), u(bx, by), wallTop, roofBase, faceDepth, `fill="#cfccc6" stroke="${palette.ink}" stroke-width="1" ${STROKE}`);
        if (roof.type === 'flat' && roof.rail) box(u(ax, ay), u(bx, by), roofBase, roofBase + 3.4, faceDepth, `fill="${roof.rail === 'glass' ? '#c9dfea' : 'none'}" fill-opacity="0.5" stroke="${palette.ink}" stroke-width="${line}" ${STROKE}`);
        for (const face of roofFaces(roof, { x: x0, y: y0, width: floor.width, height: floor.depth })) {
          if (roof.type === 'flat' && (face.kind === 'roof' || roof.rail)) continue;
          const points = face.points.map(([px, py, pz]) => [u(px, pz), v(roofBase + py)] as const);
          const depth = face.points.reduce((sum, [px, , pz]) => sum + depthOf(px, pz), 0) / face.points.length;
          polygon(points, depth + (face.kind === 'glass' ? 0.05 : 0), `fill="${face.kind === 'roof' ? cover : face.kind === 'glass' ? glassFill : claddingFill}" stroke="${palette.ink}" stroke-width="1.1" stroke-linejoin="round" ${STROKE}`);
        }
      }
    });
    // Posts under overhangs, from the ground up to the floor they carry.
    for (const post of compiled.posts) {
      const carried = compiled.floors[post.carries], height = carried ? (elevations[post.carries] ?? 10) - SLAB : 9;
      const middle = u(post.x, post.y);
      box(middle - post.size / 2, middle + post.size / 2, -SLAB, height, depthOf(post.x, post.y), `fill="#cfccc6" stroke="${palette.ink}" stroke-width="1" ${STROKE}`);
    }
    // Garden lights along the front.
    for (const placed of compiled.site) {
      if (placed.item.feature.keyword !== 'bollard') continue;
      const cu = u(placed.rect.x + placed.rect.width / 2, placed.rect.y + placed.rect.height / 2);
      box(cu - 0.3, cu + 0.3, -SLAB, -SLAB + 3, depthOf(placed.rect.x, placed.rect.y), `fill="#3a3c40"`);
      glow(cu, -SLAB + 2.8, 1.6);
    }
    shapes.sort((a, b) => a.depth - b.depth);
    if (style.render) {
      out.push(`<rect x="${r3(cursor - 6)}" y="${r3(-top)}" width="${r3(span + 12)}" height="${r3(top + SLAB)}" fill="url(#fs-sky)" rx="0.6"/>`);
      out.push(`<rect x="${r3(cursor - 6)}" y="${r3(SLAB)}" width="${r3(span + 12)}" height="2.4" fill="${style.evening ? '#4f6b3e' : '#7fae5f'}"/>`);
    }
    // Ground, the drawing, level marks, the title.
    out.push(`<line x1="${r3(cursor - 4)}" y1="${r3(SLAB)}" x2="${r3(cursor + span + 4)}" y2="${r3(SLAB)}" stroke="${palette.ink}" stroke-width="2.2" ${STROKE}/>`);
    out.push(`<rect x="${r3(cursor - 4)}" y="${r3(SLAB)}" width="${r3(span + 8)}" height="1.2" fill="url(#fs-hatch)" opacity="0.6"/>`);
    out.push(style.render ? `<g filter="url(#fs-shadow)">${shapes.map(shape => shape.svg).join('')}</g>` : shapes.map(shape => shape.svg).join(''));
    out.push(...glows);
    for (const [label, height] of [...levelMarks.entries()].sort((a, b) => a[1] - b[1])) {
      out.push(`<line x1="${r3(cursor - 3.5)}" y1="${r3(v(height))}" x2="${r3(cursor - 0.5)}" y2="${r3(v(height))}" stroke="${palette.dim}" stroke-width="0.8" ${STROKE}/>`);
      out.push(`<text x="${r3(cursor - 3.5)}" y="${r3(v(height) - 0.35)}" font-size="0.7" fill="${palette.muted}">${escapeXml(`${label} ${height >= 0 ? '+' : ''}${formatDimension(height, units)}`)}</text>`);
    }
    const name = ELEVATIONS.find(e => e.side === side)?.name ?? '';
    out.push(`<text x="${r3(cursor + span / 2)}" y="${r3(SLAB + 3.4)}" font-size="1.3" font-weight="600" text-anchor="middle" fill="${palette.ink}">${escapeXml(name)}</text>`);
    out.push('</g>');
    cursor += span + GAP;
  });
  const width = Math.max(widest, cursor - GAP), rows = sides.length > 2 ? 2 : 1;
  // Its own pattern ids: the plan's hidden SVG defines the same ones, and a hidden definition paints nothing.
  const svg = out.join('').replace(/(id="|url\(#)fs-/g, '$1fe-');
  return { svg, extents: { x: -8, y: -top - 2, width: width + 16, height: rowHeight * rows } };
}

/** A standalone SVG of the elevations (export, the CLI). */
export function renderElevationsStandalone(compiled: Compiled, palette: Palette = LIGHT_PALETTE, pixelsPerFoot = 16, style: ElevationStyle = { render: false, evening: false }): string {
  const { svg, extents } = renderElevations(compiled, palette, undefined, style);
  const { x, y, width, height } = extents;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${Math.round(width * pixelsPerFoot)}" height="${Math.round(height * pixelsPerFoot)}" font-family="system-ui, -apple-system, Segoe UI, sans-serif"><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${palette.paper}"/>${svg}</svg>`;
}

