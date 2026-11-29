/** How the product pages draw a plan. Shared by the build and the browser. */
import type { Compiled } from '../src/engine/compile.ts';
import type { Layer } from '../src/engine/sheets.ts';
import { renderElevationsStandalone } from '../src/render/elevation.ts';
import { LIGHT_PALETTE, renderStandalone, type Palette } from '../src/render/svg.ts';

/** Chalk lines on blueprint. */
export const BLUEPRINT_PALETTE: Palette = {
  ink: '#edf4ff', muted: '#abc4e8', wall: '#edf4ff', room: '#11305c', paper: 'transparent', grid: '#173a6b', gridMajor: '#21497f',
  plot: '#7fb0e8', plotFill: 'rgba(127,176,232,.05)', dim: '#8aaad6', hatch: '#ff9b7a', column: '#edf4ff', fixture: '#a9ccf8',
  furniture: '#a9ccf8', furnitureFill: '#1b437a', electrical: '#ffb592', accent: '#ff8257', error: '#ff7a66',
};

const DRAFT_LAYERS: ReadonlySet<Layer> = new Set(['site', 'structure', 'openings', 'labels', 'furniture', 'fixtures']);

export const draftDrawing = (compiled: Compiled, palette: Palette = LIGHT_PALETTE): string => renderStandalone(compiled, DRAFT_LAYERS, palette);

export const renderedElevations = (compiled: Compiled, evening = false): string =>
  renderElevationsStandalone(compiled, LIGHT_PALETTE, 16, { render: true, evening });
