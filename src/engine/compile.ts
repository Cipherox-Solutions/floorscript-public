import { checkLiftShafts } from './shafts.ts';
import { layoutDocument, type Boundary, type ColumnLoad, type FloorLayout, type PlacedBeam, type PlacedSiteItem, type Post } from './layout.ts';
import { buildDocument, type Diagnostic, type FloorplanDocument } from './model.ts';
import { parseSource, type SourceTree } from './parse.ts';

export interface Compiled {
  readonly source: string;
  readonly tree: SourceTree;
  readonly document: FloorplanDocument;
  readonly floors: readonly FloorLayout[];
  /** Outdoor features, plot coordinates. */
  readonly site: readonly PlacedSiteItem[];
  readonly boundary: Boundary | null;
  /** Columns standing in the open under upper floors, plot coordinates. */
  readonly posts: readonly Post[];
  readonly beams: readonly PlacedBeam[];
  /** Rule-of-thumb weight on each column. */
  readonly loads: readonly ColumnLoad[];
  /** Sorted by line, duplicates removed. */
  readonly diagnostics: readonly Diagnostic[];
}

export function compile(source: string): Compiled {
  const tree = parseSource(source);
  const { document, diagnostics } = buildDocument(tree.statements);
  for (const problem of tree.problems) diagnostics.push({ severity: 'error', ...problem });
  if (tree.unclosedComment !== null) diagnostics.push({ severity: 'error', line: tree.unclosedComment, message: 'This /* comment is never closed, so everything after it is ignored: add */ where it ends.' });
  const { floors, site, boundary, posts, beams, loads } = layoutDocument(document, diagnostics);
  checkLiftShafts(floors, diagnostics);
  const seen = new Set<string>();
  const unique = diagnostics
    .filter(diagnostic => {
      const key = `${diagnostic.line}|${diagnostic.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.line - b.line);
  return { source, tree, document, floors, site, boundary, posts, beams, loads, diagnostics: unique };
}

/** Where each floor is drawn: side by side in one sheet, each panel holding the plot outline. */
export interface Panel {
  readonly floorIndex: number;
  readonly layout: FloorLayout;
  /** Offset of the plot origin in sheet coordinates. */
  readonly plotX: number;
  readonly plotY: number;
  /** Offset of the floor origin in sheet coordinates. */
  readonly floorX: number;
  readonly floorY: number;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
}

const PANEL_GAP = 12;

export function arrangePanels(compiled: Compiled, floorIndexes?: readonly number[]): Panel[] {
  const panels: Panel[] = [];
  let cursor = 0;
  const polygon = compiled.document.plot?.polygon ?? [];
  // Slopes outside the boundary widen the sheet.
  const outside = (compiled.boundary?.aprons ?? []).flatMap(apron => [apron.from, apron.to].map(([x, y]) => [x + apron.outward[0] * apron.reach, y + apron.outward[1] * apron.reach] as const));
  compiled.floors.forEach((layout, floorIndex) => {
    if (floorIndexes && !floorIndexes.includes(floorIndex)) return;
    const floor = layout.floor;
    // Balconies hanging off the floor widen its panel.
    const hanging = layout.spaces.filter(placed => placed.space.outside);
    const xs = [floor.at.x - 4, floor.at.x + floor.width + 1, ...hanging.flatMap(p => [floor.at.x + p.x - 1, floor.at.x + p.x + p.width + 1]), ...[...polygon, ...outside].flatMap(([x]) => [x - 1, x + 1])];
    const ys = [floor.at.y - 6, floor.at.y + floor.depth + 1, ...hanging.flatMap(p => [floor.at.y + p.y - 1, floor.at.y + p.y + p.height + 1]), ...[...polygon, ...outside].flatMap(([, y]) => [y - 1, y + 1])];
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const plotX = cursor - minX, plotY = -minY;
    panels.push({ floorIndex, layout, plotX, plotY, floorX: plotX + floor.at.x, floorY: plotY + floor.at.y, left: cursor, right: cursor + maxX - minX, bottom: maxY - minY });
    cursor += maxX - minX + PANEL_GAP;
  });
  return panels;
}

export interface Extents { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export function extentsOf(panels: readonly Panel[]): Extents {
  if (!panels.length) return { x: -10, y: -10, width: 60, height: 40 };
  return { x: -4, y: -4, width: Math.max(...panels.map(p => p.right)) + 8, height: Math.max(...panels.map(p => p.bottom)) + 8 };
}
