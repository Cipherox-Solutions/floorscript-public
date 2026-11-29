/** Drawing layers, and the construction sheets that are presets of them. */
export type Layer = 'site' | 'structure' | 'checks' | 'openings' | 'labels' | 'dimensions' | 'finishes' | 'furniture' | 'fixtures' | 'electrical' | 'spacing' | 'ceiling';

export interface LayerInfo { readonly id: Layer; readonly name: string; readonly doc: string }
export const LAYERS: readonly LayerInfo[] = [
  { id: 'site', name: 'Site', doc: 'Plot outline and side lengths' },
  { id: 'structure', name: 'Walls & columns', doc: 'Walls, columns, stairs' },
  { id: 'checks', name: 'Structure checks', doc: 'Long spans, unsupported walls, overhangs (rules of thumb)' },
  { id: 'openings', name: 'Doors & windows', doc: 'Doors, windows, openings' },
  { id: 'labels', name: 'Room labels', doc: 'Names and clear sizes' },
  { id: 'dimensions', name: 'Dimensions', doc: 'Overall dimension lines' },
  { id: 'finishes', name: 'Floor finishes', doc: 'Wood, tile, carpet…' },
  { id: 'furniture', name: 'Furniture', doc: 'Sofas, beds, tables…' },
  { id: 'fixtures', name: 'Fixtures', doc: 'Kitchen and bathroom fixtures' },
  { id: 'electrical', name: 'Electrical', doc: 'Lights, outlets, switches' },
  { id: 'ceiling', name: 'Ceilings', doc: 'Ceiling material and height, coves, what is open above' },
  { id: 'spacing', name: 'Spacing tips', doc: 'Floor that should be free around furniture and doors, and is not' },
];

export interface SheetInfo { readonly id: string; readonly name: string; readonly doc: string; readonly layers: readonly Layer[] }
export const SHEETS: readonly SheetInfo[] = [
  { id: 'site', name: 'Site plan', doc: 'Footprint on the plot', layers: ['site', 'structure', 'labels', 'dimensions'] },
  { id: 'structural', name: 'Structural plan', doc: 'Walls and the column grid', layers: ['structure', 'checks', 'dimensions'] },
  { id: 'floor', name: 'Floor plan', doc: 'Architectural plan', layers: ['structure', 'openings', 'labels', 'dimensions'] },
  { id: 'furniture', name: 'Furniture layout', doc: 'Interior layout', layers: ['structure', 'openings', 'labels', 'furniture', 'fixtures', 'spacing'] },
  { id: 'finishes', name: 'Finish plan', doc: 'Floor finishes', layers: ['structure', 'openings', 'labels', 'finishes'] },
  { id: 'electrical', name: 'Electrical plan', doc: 'Lights, outlets, switches', layers: ['structure', 'openings', 'labels', 'electrical'] },
  { id: 'ceiling', name: 'Ceiling plan', doc: 'Reflected ceiling: materials, heights, coves and lights', layers: ['structure', 'openings', 'labels', 'ceiling', 'electrical'] },
  { id: 'plumbing', name: 'Plumbing plan', doc: 'Wet fixtures', layers: ['structure', 'openings', 'labels', 'fixtures'] },
  { id: 'presentation', name: 'Presentation', doc: 'Everything', layers: ['site', 'structure', 'openings', 'labels', 'finishes', 'furniture', 'fixtures', 'electrical', 'spacing'] },
];

export const sheetMatching = (layers: ReadonlySet<Layer>): SheetInfo | undefined =>
  SHEETS.find(sheet => sheet.layers.length === layers.size && sheet.layers.every(layer => layers.has(layer)));
