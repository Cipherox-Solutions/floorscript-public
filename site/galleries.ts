/**
 * Examples written by code from the catalog, so a new item, style, size, material or colour shows up on the
 * docs site without anyone writing it down.
 */
import { CATALOG, MATERIALS, PAINT_COLORS, type CatalogEntry, type ItemLayer } from '../src/engine/catalog.ts';
import { CEILING_MATERIALS, CLADDING_MATERIALS, FLOOR_MATERIALS, ROOF_MATERIALS, WALL_MATERIALS } from '../src/engine/schema.ts';
import { markAttributes } from '../src/engine/format.ts';
import type { Example } from './examples.ts';

const FLOOR_WIDTH = 90;
const ROOM_GAP = 1;

interface Room {
  readonly name: string;
  readonly width: number;
  readonly depth: number;
  /** Lines under the space, already indented relative to it. */
  readonly lines: readonly string[];
}

/** Packs rooms left to right into rows, each pinned, and returns the floor's lines and its depth. */
function placeRooms(rooms: readonly Room[]): { lines: string[]; depth: number } {
  const rows: { room: Room; x: number }[][] = [[]];
  let x = 0;
  for (const room of rooms) {
    if (x > 0 && x + room.width > FLOOR_WIDTH) { rows.push([]); x = 0; }
    rows[rows.length - 1]?.push({ room, x });
    x += room.width + ROOM_GAP;
  }
  const lines: string[] = [];
  let y = 0;
  for (const row of rows) {
    row.forEach(({ room, x: at }, index) => {
      // A sliver left at the end of a row goes to its last room.
      const left = FLOOR_WIDTH - at - room.width, width = index === row.length - 1 && left > 0 && left < 2 ? room.width + left : room.width;
      lines.push(`    space "${room.name}" ${width}ft ${room.depth}ft at ${at}ft ${y}ft`, ...room.lines.map(line => `      ${line}`));
    });
    y += Math.max(...row.map(({ room }) => room.depth)) + ROOM_GAP;
  }
  return { lines, depth: y - ROOM_GAP };
}

function gallery(slug: string, title: string, about: string, rooms: readonly Room[]): Example {
  const { lines, depth } = placeRooms(rooms);
  const source = [
    `# ${title}`, `# ${about}`, '',
    `plot ${FLOOR_WIDTH + 10}ft ${depth + 10}ft`, '  . setback 5ft', '',
    // A steel frame spans the open floor between the rooms without warnings.
    '  building "Showroom"', '    . construction steel', '    columns 6in span 30ft',
    `    floor "Catalog" ${FLOOR_WIDTH}ft ${depth}ft`, ...lines.map(line => `  ${line}`), '',
  ].join('\n');
  // The rooms' own lines get the `.` of an attribute line where they set one.
  return { slug, section: 'gallery', title, about, source: markAttributes(source) };
}

const roundUp = (feet: number): number => Math.ceil(feet + 0.01);

interface Variant { readonly words: string; readonly size: readonly [number, number] }

const variantsOf = (entry: CatalogEntry): Variant[] => {
  const plain = [entry.width, entry.depth] as const;
  return [
    ...(entry.presets ? Object.entries(entry.presets).map(([preset, size]) => ({ words: preset, size })) : [{ words: '', size: plain }]),
    ...Object.entries(entry.styles ?? {}).map(([style, look]) => ({ words: `style ${style}`, size: look.size ?? plain })),
  ];
};

const MAX_ROOM_WIDTH = 80;

/** Rooms holding an item in each of its sizes and styles, in a row along the north wall; a long row is split. */
function itemRooms(entry: CatalogEntry): Room[] {
  const kind = entry.rooms?.[0];
  const head = [...(kind ? [`kind ${kind}`] : []), entry.layer];
  if (entry.mount === 'ceiling') return [{ name: entry.name, width: 8, depth: 8, lines: [...head, `  ${entry.keyword} center`] }];
  if (entry.mount === 'wall') return [{ name: entry.name, width: 8, depth: 8, lines: [...head, `  ${entry.keyword} n at 3ft`] }];
  const rows: Variant[][] = [[]];
  let used = 1;
  for (const variant of variantsOf(entry)) {
    const takes = roundUp(variant.size[0]) + 1;
    if (used + takes + 1 > MAX_ROOM_WIDTH) { rows.push([]); used = 1; }
    rows[rows.length - 1]?.push(variant);
    used += takes;
  }
  return rows.map((variants, row) => {
    let along = 1;
    const items = variants.map(variant => {
      const line = `  ${[entry.keyword, variant.words].filter(Boolean).join(' ')} against n at ${along}ft`;
      along += roundUp(variant.size[0]) + 1;
      return line;
    });
    const depth = Math.max(...variants.map(variant => roundUp(variant.size[1]))) + 4;
    return { name: row ? `${entry.name} ${row + 1}` : entry.name, width: Math.max(along + 1, 9), depth: Math.max(depth, 8), lines: [...head, ...items] };
  });
}

const LAYER_TITLES: Readonly<Record<ItemLayer, readonly [string, string]>> = {
  furniture: ['Every piece of furniture', 'The whole furniture catalog, each item in every size and style.'],
  fixtures: ['Every fixture and appliance', 'Kitchen, bathroom, laundry and garage fixtures, each in every size and style.'],
  electrical: ['Every light and electrical point', 'Ceiling lights and fans, and the sockets, switches and units that sit on walls.'],
};

const itemGallery = (layer: ItemLayer): Example => {
  const [title, about] = LAYER_TITLES[layer];
  return gallery(`catalog-${layer}`, title, about, CATALOG.filter(entry => entry.layer === layer).flatMap(itemRooms));
};

const materialName = (keyword: string): string => MATERIALS.find(material => material.keyword === keyword)?.name ?? keyword;
const swatches = (surface: string, materials: readonly string[], lines: (material: string) => string[]): Room[] =>
  materials.map(material => ({ name: `${materialName(material)} ${surface}`, width: 10, depth: 9, lines: lines(material) }));

function materialGallery(): Example {
  return gallery('materials', 'Every material', 'Floors, walls, ceilings and outside faces, one room for each material that fits the surface.', [
    // First, so they stand on the north edge: a facade goes on an outside wall.
    ...swatches('facade', CLADDING_MATERIALS, material => ['finish', `  facade n ${material}`]),
    ...swatches('floor', FLOOR_MATERIALS, material => [`finish ${material}`]),
    ...swatches('wall', WALL_MATERIALS, material => ['finish', `  wall all ${material}`]),
    ...swatches('ceiling', CEILING_MATERIALS, material => ['finish', `  ceiling ${material}`]),
  ]);
}

function colorGallery(): Example {
  return gallery('paint-colours', 'Every paint colour', 'The named colours, on walls; any hex colour works too.',
    Object.keys(PAINT_COLORS).map(color => ({ name: color, width: 10, depth: 9, lines: ['finish', `  wall all paint color ${color}`] })));
}

/** One small room per roofing material, each under its own roof. */
function roofGallery(): Example {
  return gallery('roof-materials', 'Every roofing material', 'A small gable roof over a room for each roofing material: see them in Elevation and 3D.',
    ROOF_MATERIALS.map(material => ({ name: materialName(material), width: 10, depth: 10, lines: [`roof gable material ${material}`] })));
}

export const catalogGalleries = (): Example[] => [
  itemGallery('furniture'), itemGallery('fixtures'), itemGallery('electrical'), materialGallery(), roofGallery(), colorGallery(),
];
