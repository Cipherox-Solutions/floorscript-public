import { DxfWriter, LWPolylineFlags, Units, point2d, point3d } from '@tarikjabiri/dxf';
import { arrangePanels, type Compiled, type Panel } from '../engine/compile.ts';
import type { Rect } from '../engine/layout.ts';
import type { Severity } from '../engine/model.ts';

/** A rectangle in feet, x east and y south from the floor's corner (the plan's own axes). */
export interface PlanRect { readonly x: number; readonly y: number; readonly width: number; readonly depth: number }

export interface PlanJson {
  readonly format: 'floorscript-plan';
  readonly version: 1;
  readonly units: 'ft';
  readonly floors: readonly {
    readonly name: string;
    readonly level: number;
    readonly building: number;
    /** The floor's corner on the plot. */
    readonly at: { readonly x: number; readonly y: number };
    readonly width: number;
    readonly depth: number;
    /** type: room, stair or void; kind: what the room is for, as the language's  kind  (written, or read from its name). */
    readonly spaces: readonly (PlanRect & { readonly name: string; readonly type: string; readonly kind: string; readonly subkind: string; readonly line: number })[];
    readonly openings: readonly { readonly type: string; readonly side: string | null; readonly width: number; readonly at: number; readonly line: number }[];
    readonly items: readonly (PlanRect & { readonly keyword: string; readonly name: string; readonly rotation: number; readonly line: number })[];
  }[];
  readonly site: readonly (PlanRect & { readonly keyword: string; readonly name: string; readonly line: number })[];
  /** code: the design rule broken (`item-overlap`, `kitchen-open-in-bath`…), when one is. */
  readonly problems: readonly { readonly severity: Severity; readonly line: number; readonly message: string; readonly code?: string }[];
}

const planRect = (rect: Rect): PlanRect => ({ x: round(rect.x), y: round(rect.y), width: round(rect.width), depth: round(rect.height) });
const round = (value: number): number => Math.round(value * 1000) / 1000;

/** The laid-out plan as data: floors, rooms, openings and things with their sizes, for other tools. Lines are 1-based. */
export function toJson(compiled: Compiled): PlanJson {
  return {
    format: 'floorscript-plan',
    version: 1,
    units: 'ft',
    floors: compiled.floors.map(layout => ({
      name: layout.floor.label,
      level: layout.floor.level,
      building: layout.floor.building,
      at: { x: round(layout.floor.at.x), y: round(layout.floor.at.y) },
      width: round(layout.floor.width),
      depth: round(layout.floor.depth),
      spaces: layout.spaces.map(placed => ({ ...planRect(placed), name: placed.space.label, type: placed.space.kind, kind: placed.space.roomKind, subkind: placed.space.subkind, line: placed.space.line + 1 })),
      openings: layout.openings.map(placed => ({ type: placed.opening.type, side: placed.opening.side, width: round(placed.width), at: round(placed.at), line: placed.opening.line + 1 })),
      items: layout.items.map(placed => ({ ...planRect(placed.rect), keyword: placed.item.entry.keyword, name: placed.item.label, rotation: placed.rotation, line: placed.item.line + 1 })),
    })),
    site: compiled.site.map(placed => ({ ...planRect(placed.rect), keyword: placed.item.feature.keyword, name: placed.item.label, line: placed.item.line + 1 })),
    problems: compiled.diagnostics.map(diagnostic => ({ severity: diagnostic.severity, line: diagnostic.line + 1, message: diagnostic.message, ...(diagnostic.code ? { code: diagnostic.code } : {}) })),
  };
}

/** DXF layers and their AutoCAD colour numbers. */
const DXF_LAYERS = { WALLS: 7, ROOMS: 8, OPENINGS: 4, FURNITURE: 3, LABELS: 2, SITE: 94 } as const;
type DxfLayer = keyof typeof DXF_LAYERS;

/**
 * The floor plans as DXF (AutoCAD R2007+, feet): walls, rooms, openings, furniture and fixtures, labels, outdoor features.
 * Floors sit side by side as on the playground's sheet; y points north, as CAD expects.
 */
export function toDxf(compiled: Compiled): string {
  const dxf = new DxfWriter();
  dxf.setUnits(Units.Feet);
  for (const [name, color] of Object.entries(DXF_LAYERS)) dxf.addLayer(name, color, 'CONTINUOUS');
  const box = (layer: DxfLayer, x: number, y: number, width: number, depth: number): void => {
    dxf.addLWPolyline([[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]].map(([px = 0, py = 0]) => ({ point: point2d(px, -py) })), { flags: LWPolylineFlags.Closed, layerName: layer });
  };
  const label = (x: number, y: number, height: number, value: string): void => {
    if (value) dxf.addText(point3d(x, -y), height, value, { layerName: 'LABELS' });
  };
  const panels: Panel[] = arrangePanels(compiled);
  for (const panel of panels) {
    const { layout } = panel;
    const fx = panel.floorX, fy = panel.floorY;
    label(fx, fy - 2, 1, layout.floor.label);
    for (const run of layout.walls) {
      for (const [start, end] of run.pieces) {
        if (run.horizontal) box('WALLS', fx + start, fy + run.near, end - start, run.far - run.near);
        else box('WALLS', fx + run.near, fy + start, run.far - run.near, end - start);
      }
    }
    for (const placed of layout.spaces) {
      box('ROOMS', fx + placed.clear.x, fy + placed.clear.y, placed.clear.width, placed.clear.height);
      label(fx + placed.clear.x + 0.5, fy + placed.clear.y + 1.2, 0.7, placed.space.label);
    }
    for (const placed of layout.openings) {
      const band = placed.band, middle = (band.near + band.far) / 2;
      const [x0, y0, x1, y1] = band.horizontal ? [placed.start, middle, placed.end, middle] : [middle, placed.start, middle, placed.end];
      dxf.addLine(point3d(fx + x0, -(fy + y0)), point3d(fx + x1, -(fy + y1)), { layerName: 'OPENINGS' });
    }
    for (const placed of layout.items) box('FURNITURE', fx + placed.rect.x, fy + placed.rect.y, placed.rect.width, placed.rect.height);
  }
  const first = panels[0];
  if (first) for (const placed of compiled.site) box('SITE', first.plotX + placed.rect.x, first.plotY + placed.rect.y, placed.rect.width, placed.rect.height);
  return dxf.stringify();
}
