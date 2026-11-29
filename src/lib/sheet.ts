import type { Compiled } from '../engine/compile.ts';
import { SHEETS } from '../engine/sheets.ts';
import { renderElevationsStandalone } from '../render/elevation.ts';
import { renderStandalone } from '../render/svg.ts';

/** The drawing sets `toSvg` knows: every sheet of the playground, plus the four elevations. */
export const SHEET_NAMES: readonly string[] = [...SHEETS.map(sheet => sheet.id), 'elevation'];

/** One sheet as a standalone SVG document; `elevation` draws the four elevations. */
export function toSvg(compiled: Compiled, sheetName = 'presentation'): string {
  if (sheetName === 'elevation') return renderElevationsStandalone(compiled);
  const sheet = SHEETS.find(candidate => candidate.id === sheetName);
  if (!sheet) throw new Error(`Unknown sheet "${sheetName}". Sheets: ${SHEET_NAMES.join(', ')}`);
  return renderStandalone(compiled, new Set(sheet.layers));
}
