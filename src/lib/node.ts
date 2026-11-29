// Formats that need Node: PDF (vector, through PDFKit) and PNG (through resvg). Import from `floorscript/node`.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import PDFDocument from 'pdfkit';
import SVGtoPDF from 'svg-to-pdfkit';

/** `fit`: the page is the drawing at 1/4" = 1'. The paper sizes are landscape, the drawing scaled to fit with a margin. */
export const PAPER_SIZES = { fit: null, a4: [841.89, 595.28], a3: [1190.55, 841.89], letter: [792, 612], tabloid: [1224, 792] } as const;
export type Paper = keyof typeof PAPER_SIZES;

const POINTS_PER_FOOT = 18;
/** IBM Plex Sans (OFL): the drawings' prime, double prime and × are not in PDF's built-in Helvetica. */
const FONT_FILES = { regular: 'ibm-plex-sans-latin-400-normal.woff', bold: 'ibm-plex-sans-latin-600-normal.woff', italic: 'ibm-plex-sans-latin-400-italic.woff' } as const;

/** The package ships the fonts in dist/fonts; from the source tree they come from @fontsource. */
function fontPath(file: string): string {
  // Not new URL(…, import.meta.url) inline: Vite would turn that into a bundled asset lookup.
  const here = import.meta.url;
  const shipped = fileURLToPath(new URL(`./fonts/${file}`, here));
  if (existsSync(shipped)) return shipped;
  return createRequire(import.meta.url).resolve(`@fontsource/ibm-plex-sans/files/${file}`);
}

/** PDFKit has no paint-order: a haloed label becomes its halo, drawn first, then the label over it. */
export function splitHalos(svg: string): string {
  return svg.replace(/<text([^>]*?) paint-order="stroke"([^>]*)>([^<]*)<\/text>/g, (_whole, before: string, after: string, content: string) => {
    const attributes = `${before}${after}`;
    const halo = attributes.replace(/ fill="[^"]*"/, ' fill="none"');
    const label = attributes.replace(/ stroke(-[a-z]+)?="[^"]*"/g, '');
    return `<text${halo}>${content}</text><text${label}>${content}</text>`;
  });
}

const MARGIN = 36;

function viewBoxOf(svg: string): { width: number; height: number } {
  const match = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!match) throw new Error('The SVG has no viewBox: draw it with toSvg().');
  return { width: Number(match[3]), height: Number(match[4]) };
}

/** A vector PDF of one drawing from `toSvg()`. */
export function svgToPdf(svg: string, paper: Paper = 'fit'): Promise<Uint8Array> {
  const box = viewBoxOf(svg);
  const sheet = PAPER_SIZES[paper];
  const [pageWidth, pageHeight] = sheet ?? [box.width * POINTS_PER_FOOT, box.height * POINTS_PER_FOOT];
  const margin = sheet ? MARGIN : 0;
  const document = new PDFDocument({ size: [pageWidth, pageHeight], margin: 0, info: { Title: 'Floorscript plan', Creator: 'Floorscript' } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });
  for (const [name, file] of Object.entries(FONT_FILES)) document.registerFont(name, fontPath(file));
  SVGtoPDF(document, splitHalos(svg), margin, margin, {
    width: pageWidth - 2 * margin,
    height: pageHeight - 2 * margin,
    preserveAspectRatio: 'xMidYMid meet',
    fontCallback: (_family: string, bold: boolean, italic: boolean) => (bold ? 'bold' : italic ? 'italic' : 'regular'),
    warningCallback: (message: string) => { throw new Error(`PDF: ${message}`); },
  });
  document.end();
  return done;
}

/** A PNG of one drawing from `toSvg()`; `scale` 2 doubles the SVG's own size (20 px a foot). */
export function svgToPng(svg: string, scale = 2): Uint8Array {
  return new Resvg(svg, { fitTo: { mode: 'zoom', value: scale }, font: { loadSystemFonts: true } }).render().asPng();
}
