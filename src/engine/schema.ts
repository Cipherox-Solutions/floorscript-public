import { CATALOG, DOOR_MATERIALS, FEATURE_HOSTS, MATERIALS, ON_FEATURES, PAINT_COLORS, ROOM_SUBKINDS, SITE_FEATURES, WINDOW_FRAMES, materialsFor, CABINETS, ITEM_HOSTS, SET_IN_ITEMS, frontsFor } from './catalog.ts';
import { RAMP_USERS, STAIR_MATERIALS, STAIR_TYPES } from './stairs.ts';

/**
 * The language's grammar, in one place: the model builder, autocomplete, hover docs, the signature hint
 * and the reference dialog all read it, so a keyword cannot be valid in one and unknown in another.
 */
export type ValueKind = 'length' | 'size' | 'choice' | 'angle' | 'count' | 'name' | 'color';

export interface ValueSpec {
  readonly name: string;
  readonly kind: ValueKind;
  readonly choices?: readonly string[];
  readonly optional?: boolean;
  /** Takes any number of values (plot dimensions). */
  readonly repeat?: boolean;
}

export interface PropSpec {
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly values: readonly ValueSpec[];
  readonly doc: string;
  /** A value of the main line written on its own line instead; `merge` puts it back in that place. */
  readonly ofValue?: 'merge' | 'own';
}

export type KeywordGroup = 'document' | 'structure' | 'site' | 'space' | 'opening' | 'finish' | 'furniture' | 'fixtures' | 'electrical';
/** Headings of the reference, in the order they are listed. */
export const KEYWORD_GROUP_TITLES: Readonly<Record<KeywordGroup, string>> = {
  document: 'Document', structure: 'Plot and structure', site: 'Site', space: 'Spaces', opening: 'Doors and windows', finish: 'Finishes',
  furniture: 'Furniture', fixtures: 'Fixtures', electrical: 'Electrical',
};

export interface KeywordSpec {
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly group: KeywordGroup;
  readonly doc: string;
  /** CodeMirror snippet; #{name} marks a field. */
  readonly snippet: string;
  readonly label: 'required' | 'optional' | 'none';
  readonly positional: readonly ValueSpec[];
  readonly props: readonly PropSpec[];
  readonly children: readonly string[];
}

export const SIDES = ['n', 's', 'e', 'w'] as const;
/** Corners for `against`: the wall at the item's back, then the end of it the item goes to. */
export const CORNERS = ['ne', 'nw', 'se', 'sw', 'en', 'es', 'wn', 'ws'] as const;
export const FLOOR_MATERIALS: readonly string[] = materialsFor('floor');
export const WALL_MATERIALS: readonly string[] = materialsFor('wall');
export const CLADDING_MATERIALS: readonly string[] = materialsFor('cladding');
export const CEILING_MATERIALS: readonly string[] = materialsFor('ceiling');
export const GROUND_MATERIALS: readonly string[] = materialsFor('ground');
export const ROOF_MATERIALS: readonly string[] = materialsFor('roof');
export const ROOF_TYPES = ['gable', 'hip', 'shed', 'flat'] as const;
/** What a facade, a surround or a feature wall may be made of. */
export const FACADE_MATERIALS: readonly string[] = [...new Set([...CLADDING_MATERIALS, ...WALL_MATERIALS])];
export const ROTATIONS = ['0', '90', '180', '270'] as const;

export const CHOICE_DOCS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(MATERIALS.map(material => [material.keyword, `${material.name} (${material.surfaces.join(', ')})`])),
  n: 'north wall (top)', s: 'south wall (bottom)', e: 'east wall (right)', w: 'west wall (left)',
  fill: 'takes the whole open area it lands in', _: 'same as fill',
  in: 'swings into this room', out: 'swings out of this room',
  rectangle: 'a rectangle (default)', plot: 'follows the plot outline',
  left: 'turns left going up', right: 'turns right going up', closed: 'solid steps', grill: 'vertical bars',
  gable: 'two slopes meeting at a ridge, triangular wall ends', hip: 'slopes on all four sides', shed: 'one slope (a lean-to)', flat: 'flat, with a parapet',
  'n-s': 'ridge runs north–south', 'e-w': 'ridge runs east–west',
  building: "from the building's corner", masonry: 'brick or block walls, RCC slabs', steel: 'steel frame',
  straight: 'one straight flight', u: 'U-shaped stair: a half turn at a landing', spiral: 'spiral around a post',
  swing: 'swinging leaves', hinged: 'one swinging leaf', double: 'two leaves · two doors or two basins', french: 'two glazed leaves · two fridge doors over a drawer', sliding: 'slides along the wall', pocket: 'slides into the wall', barn: 'slides on a track on the room face', bifold: 'folding panels', pivot: 'one wide leaf turning on a pivot', glass: 'glazed door', l: 'hinge at the left/top end · L-shaped stair', r: 'hinge at the right/bottom end',
  across: 'side by side, left to right', down: 'one under another, top to bottom',
  ft: 'feet and inches', m: 'metres', off: 'no columns', all: 'every wall of the room', top: 'no ceiling: the room rises into the floor above, or is open to the sky on the top floor',
  classical: 'fluted, with a base and capital', solid: 'filled to the floor', enclosed: 'walled in under the high part', both: 'at the bottom and the top', start: 'from the north or west end of the wall', end: 'from the south or east end of the wall',
  ne: 'back to the north wall, in the east corner', nw: 'back to the north wall, in the west corner', se: 'back to the south wall, in the east corner', sw: 'back to the south wall, in the west corner',
  en: 'back to the east wall, in the north corner', es: 'back to the east wall, in the south corner', wn: 'back to the west wall, in the north corner', ws: 'back to the west wall, in the south corner',
  ...Object.fromEntries(Object.entries(PAINT_COLORS).map(([name, hex]) => [name, `paint colour ${hex}`])),
  kitchen: 'kitchen', bath: 'bathroom, WC', bedroom: 'bedroom', living: 'living room', dining: 'dining room · an upright dining chair', garage: 'garage or carport · a sectional overhead door', laundry: 'laundry, utility', office: 'study, office',
  closet: 'closet, walk-in', hall: 'hall, foyer, corridor', store: 'store, pantry, shop, warehouse', other: 'anything else (no placement rules)',
  white: 'white', black: 'black', metal: 'metal', aluminium: 'aluminium', bronze: 'bronze', bars: 'vertical bars', grid: 'bars both ways', none: 'no grill',
  '0': 'back to the north', '90': 'back to the east', '180': 'back to the south', '270': 'back to the west',
  console: 'TV on a low console', large: 'a big one', stand: 'on a slim stand', drawers: 'with drawers', lshape: 'L-shaped', lounge: 'lounge · low chair', standing: 'free-standing', landscape: 'wide', portrait: 'tall', gallery: 'three in a row', classic: 'with a mantel', modern: 'long and low', block: 'a block', bordered: 'with a border', striped: 'striped', bush: 'leafy', palm: 'a palm', simple: 'plain',
  single: 'one door or one basin', sidebyside: 'two doors side by side', mini: 'small, under a counter', upright: 'upright piano', grand: 'grand piano', standard: 'a standard bath', freestanding: 'a bath standing free', corner: 'a corner bath',
  '1seater': 'one seat, 3′ wide', '2seater': 'two seats', '3seater': 'three seats', '4seater': 'four seats', '5seater': 'five seats', '6seater': 'six seats', '8seater': 'eight seats',
  sectional: 'L-shaped sofa', round: 'round table', center: 'centre of the room',
  twin: 'twin bed 3′3″ × 6′3″', full: 'full bed 4′6″ × 6′3″', queen: 'queen bed 5′ × 6′8″', king: 'king bed 6′4″ × 6′8″',
};

const side = (name = 'side', optional = false): ValueSpec => ({ name, kind: 'choice', choices: SIDES, optional });
const length = (name: string, optional = false): ValueSpec => ({ name, kind: 'length', optional });
/** A paint colour: a name from the palette, or hex ("#8fa89b" quoted, or 8fa89b). */
const color = (optional = false): ValueSpec => ({ name: 'color', kind: 'color', choices: Object.keys(PAINT_COLORS), optional });
const size = (name: string): ValueSpec => ({ name, kind: 'size', choices: ['fill', '_'], optional: true });
/** A room or group size, which may be a share of what holds it. */
const roomSpan = (name: string): ValueSpec => ({ name, kind: 'size', choices: ['fill', '50%', '_'], optional: true });
const prop = (name: string, values: readonly ValueSpec[], doc: string, aliases?: readonly string[]): PropSpec =>
  aliases ? { name, values, doc, aliases } : { name, values, doc };
export const ANCHORS = ['nw', 'ne', 'sw', 'se'] as const;
const fromCornerProp = prop('from', [{ name: 'corner', kind: 'choice', choices: ANCHORS }], 'The corner "at" is measured from: x in from its side, y from its end. nw (the top-left, default), ne, sw or se:  at 3ft 3ft from se  stands 3ft in from the bottom-right.');

export const SPACE_KEYWORDS = ['space', 'stair', 'void', 'balcony'] as const;
export const SITE_KEYWORDS: readonly string[] = SITE_FEATURES.map(feature => feature.keyword);
/** Site features a car can stand on; it places relative to them like furniture in a room. */
const VEHICLE_SURFACES: ReadonlySet<string> = new Set(['driveway', 'parking', 'porch', 'patio']);
export const OPENING_KEYWORDS = ['window', 'door', 'open', 'glass'] as const;
export const ITEM_KEYWORDS: readonly string[] = CATALOG.map(entry => entry.keyword);
/** Items sit in a group named after their layer, inside a space. */
export const ITEM_GROUPS = ['furniture', 'fixtures', 'electrical'] as const;
export type ItemGroup = (typeof ITEM_GROUPS)[number];
const SPACE_CHILDREN = ['finish', 'wall', 'halfwall', 'ledge', 'roof', ...OPENING_KEYWORDS, ...ITEM_GROUPS];

const spaceProps: readonly PropSpec[] = [
  prop('width', [roomSpan('width')], 'Width (east–west): a length, fill, or a percentage of the floor or the group it is in (50%).'),
  prop('height', [roomSpan('depth')], 'Depth (north–south): a length, fill, or a percentage of the floor or the group it is in.', ['depth', 'length']),
  prop('at', [length('x'), length('y')], 'Pins it at x y from the floor’s top-left corner (or the corner named with "from") instead of the first spot it fits.'),
  fromCornerProp,
  prop('use', [{ name: 'preset', kind: 'name' }], 'Takes a preset\'s finishes, openings and items ("preset" at the top of the file); lines written here add to them, and a material written here wins.'),
  prop('top', [{ name: 'top', kind: 'choice', choices: ['grill', 'glass', 'none'] }], 'What closes it above instead of the slab or roof: grill (an iron grating, open to air and light, like a wash area), glass (a skylight) or none (open to the sky). On a double-height room it closes the top of the upper storey.'),
  prop('double', [{ name: 'floors', kind: 'count', optional: true }], 'Double height: the floor above stays open over this room (a void is left there), so it rises through both storeys. double 2 rises through two floors above. Same as  open top.'),
  prop('open', [{ name: 'top', kind: 'choice', choices: ['top'] }], 'open top: no ceiling; the room rises into the floor above (one storey), or is open to the sky on the top floor. (open n, a line without the dot, opens a wall.)'),
  prop('raise', [length('height')], 'Raises this room\'s walls and flat roof by HEIGHT above the rest of the floor: a taller volume. (For a floor a step up or down, use level.)'),
  prop('level', [{ name: 'step', kind: 'name' }], 'This room\'s floor a step up or down from the storey: level 6in (one step up), level -6in (sunken). Furniture and the walk follow it.'),
  prop('kind', [{ name: 'kind', kind: 'choice', choices: ROOM_SUBKINDS }], 'What the room is for; read from its name when not given ("Master bath" is a bath, "Powder room" a toilet). A narrower kind is one of a family: a toilet is a bath, a lounge a living room, a study an office; fixtures and rules about the family take it. Fixtures check it: a stove belongs in a kitchen.'),
];
/** What each kind of space does not take: a stair has no room kind, a balcony no ledge. */
const SPACE_LEAVES_OUT: Readonly<Record<string, readonly string[]>> = {
  stair: ['kind', 'double', 'raise', 'level', 'top', 'ledge', 'roof'],
  void: ['kind', 'raise', 'level', 'roof'],
  balcony: ['double', 'raise', 'ledge', 'roof'],
};
const spaceSpec = (name: string, doc: string, extra: readonly PropSpec[] = [], aliases?: readonly string[]): KeywordSpec => {
  const left = SPACE_LEAVES_OUT[name] ?? [];
  return {
    name, group: 'space', doc, label: 'required', ...(aliases ? { aliases } : {}),
    snippet: `${name} "#{${name === 'space' ? 'Room' : name[0]?.toUpperCase() + name.slice(1)}}" #{12ft} #{10ft}`,
    positional: [roomSpan('width'), roomSpan('depth')],
    // Its own settings first: they are what one is usually looking for.
    // A stair also takes the room built under it.
    props: [...extra, ...spaceProps.filter(each => !left.includes(each.name))], children: [...SPACE_CHILDREN.filter(child => !left.includes(child)), ...(name === 'stair' ? ['space'] : [])],
  };
};

const openingProps = (type: 'window' | 'door' | 'open' | 'glass'): readonly PropSpec[] => [
  prop('at', [length('offset')], 'Offset from the room\'s inside corner along the wall (default: centred).'),
  prop('side', [side()], 'Wall side.'),
  prop('width', [length('width')], 'Opening width.'),
  ...(type === 'door' || type === 'window' ? [
    prop('canopy', [length('depth')], 'A slab over it outside, reaching DEPTH out from the wall.'),
    prop('surround', [{ name: 'material', kind: 'choice', choices: FACADE_MATERIALS } satisfies ValueSpec], 'A band framing it on the outside (stone, concrete, wood…).'),
  ] : []),
  ...(type === 'door' ? [
    prop('material', [{ name: 'material', kind: 'choice', choices: DOOR_MATERIALS } satisfies ValueSpec], 'Door leaf (3D): wood (default), oak, walnut, white, black, metal or glass.'),
    prop('color', [color()], 'Paints the door leaf.'),
    prop('hinge', [{ name: 'hinge', kind: 'choice', choices: ['l', 'r'] } satisfies ValueSpec], 'Hinge end.'),
    prop('swing', [{ name: 'swing', kind: 'choice', choices: ['in', 'out'] } satisfies ValueSpec], 'Swing direction.'),
    prop('style', [{ name: 'style', kind: 'choice', choices: ['hinged', 'double', 'french', 'sliding', 'pocket', 'barn', 'bifold', 'pivot', 'garage', 'glass'] } satisfies ValueSpec], 'Door type: hinged (default), double, french (two glazed leaves), sliding, pocket, barn (slides on the room face), bifold, pivot, garage (sectional overhead), glass.'),
    prop('entrance', [], 'The way into the building: drawn with an entry arrow.'),
    prop('access', [{ name: 'way', kind: 'choice', choices: ['steps', 'ramp'] } satisfies ValueSpec, length('reach', true)], 'How you get up to an entrance on a raised building (plinth): steps (default) or a ramp, and how far it reaches out (a ramp: 8ft for every foot of rise).'),
    prop('height', [length('height')], 'Door height (3D), default 7ft.'),
  ] : []),
  ...(type === 'window' ? [
    prop('sill', [length('sill')], 'Sill height (3D), default 3ft.'),
    prop('frame', [{ name: 'frame', kind: 'choice', choices: WINDOW_FRAMES } satisfies ValueSpec], 'Frame (3D): white (default), black, wood, aluminium or bronze.'),
    prop('grill', [{ name: 'grill', kind: 'choice', choices: ['bars', 'grid', 'none'], optional: true } satisfies ValueSpec], 'Security grill on the outside: bars (default) or grid.'),
    prop('height', [length('height')], 'Window height (3D), default 4ft.'),
  ] : []),
];

/** The size word a suggestion writes: the preset of the item's usual size, else its first. */
const usualPreset = (entry: (typeof CATALOG)[number]): string => {
  const presets = Object.entries(entry.presets ?? {});
  return (presets.find(([, [width, depth]]) => width === entry.width && depth === entry.depth) ?? presets[0])?.[0] ?? '';
};

const itemSpec = (keyword: string): KeywordSpec => {
  const entry = CATALOG.find(candidate => candidate.keyword === keyword);
  if (!entry) throw new Error(`Catalog has no "${keyword}"`);
  if (entry.mount === 'wall') {
    return { name: keyword, group: entry.layer, doc: entry.doc, label: 'none', snippet: `${keyword} #{n} at #{1ft}`,
      positional: [side()], props: [prop('at', [length('offset')], 'Offset along the wall from the room\'s inside corner.'), prop('outside', [], 'On the outside face of an exterior wall.')], children: [] };
  }
  if (entry.mount === 'ceiling') {
    return { name: keyword, group: entry.layer, doc: entry.doc, label: 'none', snippet: `${keyword}`,
      positional: [], props: [prop('at', [length('x'), length('y')], 'Position from the room\'s inside top-left corner (or the corner named with "from").'), fromCornerProp, prop('center', [], 'Centre of the room (default).')], children: [] };
  }
  const presets = entry.presets ? Object.keys(entry.presets) : [];
  const widthValue: ValueSpec = presets.length
    ? { name: 'size', kind: 'choice', choices: [...presets, 'fill'], optional: true }
    : { name: 'width', kind: 'size', choices: ['fill'], optional: true };
  return {
    name: keyword, group: entry.layer, doc: `${entry.doc} Default ${entry.width}ft × ${entry.depth}ft.`, label: 'none',
    snippet: presets.length ? `${keyword} #{${usualPreset(entry)}} against #{n}` : `${keyword} against #{n}`,
    positional: presets.length ? [widthValue] : [widthValue, length('depth', true)],
    props: [
      prop('against', [{ name: 'side', kind: 'choice', choices: [...SIDES, ...CORNERS] }], 'Puts its back against that wall, centred; add "at" to slide it along. A corner (ne, en, sw…) pushes it into that corner: the first letter is the wall at its back, the second the end it goes to (ne: back to the north wall, in the east corner).'),
      prop('at', [length('x'), length('y', true)], 'With against: offset along the wall, then (optionally) how far out from it. Alone: x y from the room\'s inside top-left corner (or the corner named with "from").'),
      fromCornerProp,
      prop('center', [], 'Centre of the room.'),
      prop('rotate', [{ name: 'degrees', kind: 'choice', choices: ROTATIONS }], 'Turn clockwise; 0 = back to the north.'),
      prop('size', [length('width'), length('depth')], 'Width and depth.'),
      prop('align', [{ name: 'align', kind: 'choice', choices: ['start', 'center', 'end'] }], 'With against: line up along that wall in the order written. start: from the north or west end; end: from the other end; center: the group centred together.'),
      prop('gap', [length('gap')], 'With against: space before it, from the corner for the first item on that wall, from the item before it for the rest.'),
      prop('count', [{ name: 'count', kind: 'count' }], 'Repeats it, each one after the last along the wall: chair against e align start gap 1ft count 3.'),
      prop('clear', [length('space')], 'Free space it wants before a spacing tip appears, instead of the usual for its kind; clear 0 turns the tip off.'),
      prop('overlap', [{ name: 'ok', kind: 'choice', choices: ['ok'] }], 'overlap ok: it stands in or over another item on purpose, so that overlap is not warned about.'),
      prop('color', [color()], 'Its colour: a palette name or hex.'),
      ...(CABINETS.has(keyword) ? [prop('fronts', [{ name: 'bays', kind: 'choice', choices: frontsFor(keyword), repeat: true }], keyword === 'wardrobe'
        ? 'The wardrobe, bay by bay from left to right as you face it: door, doors (a pair), glass, mirror, hanging (a rail of clothes, a drawer and shoes), drawers, open (shelves), shoes, carousel (round turning shelves, for an end) or blank. Without it, a door about every 2ft.'
        : 'The cabinet front, bay by bay from left to right as you face it: door, doors (a pair), drawers, open (shelves), glass, oven, microwave, vent (a stove exhaust hidden in the cupboard) or blank. Without it, a door about every 2ft.')] : []),
      ...(keyword === 'wardrobe' ? [prop('loft', [length('height', true)], 'Cupboards above, to the top: the wardrobe stops at door height (7ft) and a second row of doors HEIGHT tall (default 2ft) runs over it, across any door it is cut around.')] : []),
      ...(entry.styles ? [prop('style', [{ name: 'style', kind: 'choice', choices: Object.keys(entry.styles) } satisfies ValueSpec], `Its look: ${Object.entries(entry.styles).map(([name, style]) => `${name} (${style.doc})`).join(', ')}.`)] : []),
    ],
    // Set into it: a stove or sink in a counter, a hood in the upper cabinets.
    children: ITEM_HOSTS.has(keyword) ? [...SET_IN_ITEMS] : [],
  };
};

/** A floor taking another floor's lines: typical floors of a tower or a mall written once. */
const FLOOR_REUSE_PROPS: readonly PropSpec[] = [
  prop('use', [{ name: 'floor', kind: 'name' }], 'Takes the named floor of this building as its preset: its size, settings and every room, stair and void. Settings and size written here win; a room written here with the same name overrides that room (with no size, it keeps the room and adds its lines); remove "NAME" leaves one out.'),
  prop('repeat', [{ name: 'storeys', kind: 'count' }], 'Stacks this floor N times: the copies above it take its lines and are named on from its name (L2 repeat 3 = L2, L3, L4).'),
];

const GRAMMAR: readonly KeywordSpec[] = [
  { name: 'rules', group: 'document', label: 'optional', snippet: 'rules #{residential}',
    positional: [{ name: 'sets', kind: 'choice', choices: ['residential', 'commercial', 'feng-shui'], repeat: true }], props: [],
    doc: 'Design rules the plan is checked by. With no name it picks the built-in sets (residential when none is picked; core always). With a name it writes a set: subjects (space, space kind bedroom, space named "Study", furniture kind sofa, fixture kind fridge, door, window…) indented under it, each with rules such as  - open-in room error  or  - front faces any 2ft error. A rule written again with another level overrides the built-in one; off removes it.',
    children: [] },
  { name: 'units', group: 'document', doc: 'Unit of bare numbers and of dimension labels.', label: 'none', snippet: 'units #{ft}',
    positional: [{ name: 'units', kind: 'choice', choices: ['ft', 'm'] }], props: [], children: [] },
  { name: 'preset', group: 'document', label: 'required', snippet: 'preset "#{Luxury room}"', positional: [], props: [],
    doc: 'A reusable set of finishes, openings and items, written once at the top. A space takes it with  use "NAME"; dragging a preset\'s item moves it in every room that uses it.',
    children: SPACE_CHILDREN },
  { name: 'plot', group: 'structure', doc: 'The lot. Width and depth, or side lengths clockwise from the top-left corner then each corner\'s interior angle.', label: 'none',
    snippet: 'plot #{50ft} #{70ft}', positional: [length('width', true), length('depth', true)],
    props: [
      prop('dimensions', [{ name: 'sides… / angles…', kind: 'length', repeat: true }], 'Sides clockwise from the top-left corner, then / and each corner\'s interior angle.', ['sides']),
      prop('setback', [length('all'), length('e-w', true), length('s', true), length('w', true)], 'Space kept clear inside the plot, like CSS margin: one value for every side; two for n-s then e-w; three for n, e-w, s; four for n e s w. Buildings start inside it.'),
      prop('ground', [{ name: 'material', kind: 'choice', choices: GROUND_MATERIALS }], 'What covers the plot where nothing else is: grass (default), chips, gravel, pavers, stone, concrete or soil.'),
    ],
    children: ['building', 'columns', 'column', 'beam', 'basement', 'floor', 'boundary', 'gate', ...SITE_KEYWORDS] },
  { name: 'boundary', group: 'structure', label: 'none', snippet: 'boundary #{6ft}', positional: [length('height'), length('thickness', true)],
    props: [
      prop('material', [{ name: 'material', kind: 'choice', choices: CLADDING_MATERIALS }], 'Finish of the whole wall (default plaster).'),
      prop('color', [color()], 'Its paint colour.'),
    ],
    doc: 'A wall around the plot: height, then thickness (default 9in). Its gates, open stretches (open n, or open n 10ft at 4ft), a finish per side (wall s stone), lamps and a fence on top go indented under it.',
    children: ['gate', 'open', 'wall', 'lamp', 'fence', 'apron'] },
  { name: 'apron', group: 'site', label: 'none', snippet: 'apron #{s} #{4ft}', positional: [{ name: 'side', kind: 'choice', choices: [...SIDES, 'all'] }, length('reach', true)],
    props: [prop('drop', [length('height')], 'How far it falls over its reach (default 9in).')],
    doc: 'A sloped strip along the outside of a boundary side (or all), falling away to the street: REACH out (default 4ft).', children: [] },
  { name: 'lamp', group: 'site', label: 'none', snippet: 'lamp #{s} every #{12ft}', positional: [{ name: 'side', kind: 'choice', choices: [...SIDES, 'all'] }],
    props: [prop('every', [length('spacing')], 'Distance between lamps (default 12ft).')],
    doc: 'Lamps on top of the boundary wall along one side (or all), lit in the evening view.', children: [] },
  { name: 'fence', group: 'site', label: 'none', snippet: 'fence #{s} #{2ft}', positional: [{ name: 'side', kind: 'choice', choices: [...SIDES, 'all'] }, length('height', true)],
    props: [prop('color', [color()], 'Its colour (default black).')],
    doc: 'A metal railing on top of the boundary wall along one side (or all); height default 2ft.', children: [] },
  { name: 'gate', group: 'site', label: 'optional', snippet: 'gate #{s} #{12ft} main', positional: [side(), length('width', true)],
    props: [
      prop('at', [length('offset')], 'Offset along that side of the plot from its start (clockwise); default: centred.'),
      prop('main', [], 'The way in from the street.'), prop('back', [], 'A back gate.'), prop('service', [], 'A service gate.'),
      prop('style', [{ name: 'style', kind: 'choice', choices: ['swing', 'sliding'] }], 'Swinging leaves (default) or a sliding gate.'),
      prop('color', [color()], 'Its paint colour (default dark grey).'),
      prop('ramp', [length('reach', true)], 'A sloped apron outside the gate, from the street up to the plot: how far it reaches out (default 4ft).'),
    ],
    doc: 'A gate in the boundary wall, on the plot side facing n, s, e or w.', children: [] },
  { name: 'building', group: 'structure', label: 'required', snippet: 'building "#{Home}"', positional: [],
    props: [
      prop('plinth', [length('height')], 'Raises the building on a base this high (level 2ft is the same), with steps or a ramp up to its entrance doors (door … access ramp).', ['level']),
      prop('construction', [{ name: 'type', kind: 'choice', choices: ['wood', 'masonry', 'concrete', 'steel'] }], 'How it is built; sets default wall thickness and typical span. wood: US-style framing; masonry: brick with RCC slabs; concrete: RCC frame; steel.'),
      prop('at', [length('x'), length('y')], 'Its corner on the plot (default: the setback).'),
      prop('cladding', [{ name: 'material', kind: 'choice', choices: CLADDING_MATERIALS }, color(true)], 'Outside finish of every floor\'s exterior walls, and its colour; a floor\'s own cladding wins. Default: from the construction (wood siding, plaster, concrete, metal).'),
    ],
    doc: 'One building on the plot, with its own columns, basements and floors. Floors written straight under plot form one building.',
    children: ['columns', 'column', 'beam', 'basement', 'floor', 'roof'] },
  { name: 'roof', group: 'structure', label: 'none', snippet: 'roof #{gable} pitch #{6/12}', positional: [{ name: 'type', kind: 'choice', choices: ROOF_TYPES }],
    props: [
      prop('pitch', [{ name: 'pitch', kind: 'angle' }], 'Slope: rise per 12 (6/12) or degrees (30deg). Default 6/12; a shed 3/12.'),
      prop('ridge', [{ name: 'ridge', kind: 'choice', choices: ['n-s', 'e-w'] }], 'Which way the ridge runs (default: along the longer side).'),
      prop('slope', [side('down toward')], 'A shed roof slopes down toward this side (default s).'),
      prop('overhang', [length('overhang')], 'How far the eaves reach past the walls (default 1ft6in; flat roofs none).'),
      prop('parapet', [length('height')], 'Height of the wall around a flat roof (default 3ft).'),
      prop('rail', [{ name: 'rail', kind: 'choice', choices: ['glass', 'metal'] }], 'A flat roof with a railing instead of a parapet: a roof terrace.'),
      prop('material', [{ name: 'material', kind: 'choice', choices: ROOF_MATERIALS }], 'Shingle (default), clay, slate, metal, concrete or grass.'),
      prop('color', [color()], 'Its colour.'),
    ],
    doc: 'The roof over a floor: under a building it covers the top floor; under a floor, that floor. Gable, hip, shed or flat.', children: ['dormer', 'crossgable'] },
  { name: 'columns', group: 'structure', doc: 'Building columns, shared by every floor: placed on the base floor\'s wall junctions and wherever a wall runs longer than span. Upper floors are checked against them.', label: 'none',
    snippet: 'columns #{12in} span #{15ft}', positional: [length('size')],
    props: [prop('span', [length('span')], 'Longest wall run without a column.'), prop('base', [{ name: 'floor', kind: 'name' }], 'Floor whose walls place the columns (default: the first).'), prop('maxspan', [length('span')], 'Longest slab span between supports before the structure check warns (default 16ft).'),
      prop('grid', [length('x'), length('y', true)], 'A regular grid instead: a column at every crossing, X apart east–west and Y north–south (default X), evened out to end on the outside walls. Beams run on the grid lines, so slabs may span the grid. Crossings in a stair, escalator, ramp or lift are left out. Grid lines are numbered 1, 2, 3… west to east and lettered A, B, C… north to south (no I or O); a crossing is B3.')],
    children: [] },
  { name: 'column', group: 'structure', doc: 'One column (pillar) at x y, on every floor. Give it a name to run beams to it. Without x y, a size resizes grid columns by name: "B3" one crossing, "B" or "3" a whole grid line (a later line wins).', label: 'optional',
    snippet: 'column "#{C1}" #{0ft} #{0ft} from #{building}', positional: [length('x', true), length('y', true)],
    props: [prop('size', [length('size')], 'Its own size instead of the building\'s column size: a larger column where loads are high.'), prop('from', [{ name: 'from', kind: 'choice', choices: ['plot', 'building'] }], 'Where x y are measured from: the plot corner (default) or the building\'s corner.')], children: [] },
  { name: 'beam', group: 'structure', doc: 'A beam between two named columns, under every floor and the roof that cover them. It carries upper walls over it.', label: 'none',
    snippet: 'beam "#{C1}" "#{C2}"', positional: [{ name: 'from column', kind: 'name' }, { name: 'to column', kind: 'name' }], props: [], children: [] },
  { name: 'floor', group: 'structure', doc: 'A storey inside the plot. Its spaces fill it in order: each goes to the first spot where it fits; what is left shows as open areas. Width and depth are outer sizes.', label: 'required',
    snippet: 'floor "#{Ground}" #{40ft} #{30ft}', positional: [length('width'), length('depth')],
    props: [
      prop('wall', [{ name: 'sides', kind: 'choice', choices: [...SIDES, 'all'], optional: true }, length('thickness', true), length('height', true)], 'The outside walls: which sides (default all), their thickness (default 9in), and their height (the storey height). One line, wall all 9in 12ft, or a line each under it: . sides, . thickness, . height.'),
      prop('inner', [length('thickness')], 'Partition thickness (default 4.5in).'),
      prop('at', [length('x'), length('y')], 'Offset from the plot corner (default: the plot setback).'),
      prop('height', [length('height')], 'Storey height for 3D (default 10ft).'),
      prop('cladding', [{ name: 'material', kind: 'choice', choices: CLADDING_MATERIALS }, color(true)], 'Outside finish of the exterior walls, and its colour.'),
      prop('shape', [{ name: 'shape', kind: 'choice', choices: ['rectangle', 'plot'] }], 'plot: follow the plot outline, inset by the setbacks (angled walls on an irregular plot).'),
      ...FLOOR_REUSE_PROPS,
      prop('cantilever', [], 'What reaches past the floor below hangs on an engineered frame (steel, or a truss in its walls): up to 12ft needs no columns under it.'),
    ],
    children: [...SPACE_KEYWORDS, 'block', 'roof', 'remove'] },
  { name: 'basement', group: 'structure', doc: 'A storey below ground, under the floors of its building. Its spaces fill it in order: each goes to the first spot where it fits; what is left shows as open areas. Width and depth are outer sizes.', label: 'required',
    snippet: 'basement "#{Basement}" #{40ft} #{30ft}', positional: [length('width'), length('depth')],
    props: [
      prop('wall', [{ name: 'sides', kind: 'choice', choices: [...SIDES, 'all'], optional: true }, length('thickness', true), length('height', true)], 'The outside walls: which sides (default all), their thickness (default 9in), and their height (the storey height). One line, wall all 9in 12ft, or a line each under it: . sides, . thickness, . height.'),
      prop('inner', [length('thickness')], 'Partition thickness (default 4.5in).'),
      prop('at', [length('x'), length('y')], 'Offset from the plot corner (default: the plot setback).'),
      prop('height', [length('height')], 'Storey height for 3D (default 10ft).'),
      prop('cladding', [{ name: 'material', kind: 'choice', choices: CLADDING_MATERIALS }, color(true)], 'Outside finish of the exterior walls, and its colour.'),
      prop('shape', [{ name: 'shape', kind: 'choice', choices: ['rectangle', 'plot'] }], 'plot: follow the plot outline, inset by the setbacks (angled walls on an irregular plot).'),
      ...FLOOR_REUSE_PROPS,
    ],
    children: [...SPACE_KEYWORDS, 'block', 'roof', 'remove'] },
  { name: 'remove', group: 'structure', label: 'required', snippet: 'remove "#{Office N}"', positional: [], props: [],
    doc: 'In a floor that uses another (use "L2"): leaves out that floor’s room, stair, void, balcony or block of this name.',
    children: [] },
  { name: 'block', group: 'structure', label: 'optional', snippet: 'block #{16ft} #{12ft} flow #{across}', positional: [roomSpan('width'), roomSpan('depth')],
    props: [
      prop('flow', [{ name: 'flow', kind: 'choice', choices: ['across', 'down'] }], 'across: its rooms side by side, left to right; down: one under another. Without it they are packed like on a floor.'),
      prop('at', [length('x'), length('y')], 'Pins it at x y from the floor’s (or the outer block’s) top-left corner, or the corner named with "from".'),
      fromCornerProp,
    ],
    doc: 'A layout helper, not a wall: an area whose rooms are placed inside it, for complex plans. WIDTH and DEPTH, fill, a percentage, or left out (with flow: the sum of its rooms). With flow across, rooms take its depth and fill widths share what is left; down is the same the other way. Blocks nest.',
    children: [...SPACE_KEYWORDS, 'block'] },
  spaceSpec('space', 'A room, WIDTH × DEPTH. A sized room goes to the first spot (top to bottom, left to right) where it fits; a fill side takes the whole first open area it fits in. Neighbours share walls.', [], ['room']),
  spaceSpec('stair', 'A stair: straight, L, U, spiral, an escalator or a ramp. Risers come from the storey height (at most 7¾″ each, treads at least 10″); a stair or ramp too short for its climb is flagged.', [
    prop('up', [side('direction')], 'Direction of travel going up (the first flight).'),
    prop('type', [{ name: 'type', kind: 'choice', choices: STAIR_TYPES }], 'Shape: straight (default), l (quarter turn with a landing), u (half turn), spiral, escalator (a 30° moving stair with a level run at each end and glass balustrades; it needs the climb × 1.73 plus 16ft of length, 4 to 5½ft wide), or ramp (a slope up one storey, level 5ft at each end, metal rails on its open sides; see for).'),
    prop('for', [{ name: 'users', kind: 'choice', choices: RAMP_USERS }], 'Who a ramp is for: people (default: at most 1:12, a 5ft rest landing after every 2ft6in of rise, 3ft wide) or cars (at most 1:6, an 8ft transition at half the slope at each end when steeper than 1:8, 10ft wide per lane). Its slope comes from its length.'),
    prop('steps', [{ name: 'steps', kind: 'count' }], 'Number of risers (default: the storey height ÷ 7¾″).'),
    prop('turn', [{ name: 'turn', kind: 'choice', choices: ['start', 'end'] }], 'Where an L stair turns: at the end (default, near the top) or at the start.'),
    prop('hand', [{ name: 'hand', kind: 'choice', choices: ['right', 'left'] }], 'Which way an L, U or curved stair turns going up (default right).'),
    prop('under', [{ name: 'under', kind: 'choice', choices: ['solid', 'open', 'enclosed'] }], 'Below the steps: solid (filled, default), open (floating treads on a central stringer, the space below free) or enclosed (walls under the high part, for a washroom or store). For a real room under it, write  space "WC" kind toilet  inside the stair: it takes its own door, finishes and fixtures.'),
    prop('curve', [{ name: 'where', kind: 'choice', choices: ['start', 'end', 'both'] }], 'A straight stair that curves at the bottom, the top or both: wedge steps turn 90° in a square as wide as the stair, so it needs no extra width. curve start and curve end on two lines is both.'),
    prop('material', [{ name: 'material', kind: 'choice', choices: STAIR_MATERIALS }], 'What the steps are made of (3D): wood, iron, concrete, stone, marble or glass. A rounded iron staircase is  type spiral material iron.'),
    prop('winders', [{ name: 'count', kind: 'choice', choices: ['3', '2', '4'] }], 'Wedge steps in each turn: 3 (default), 2 splits the corner on its diagonal into two triangle steps (steep; for tight spots), 4 gentler.'),
    prop('landings', [{ name: 'count', kind: 'count' }], 'Rest landings part way up a straight stair.'),
    prop('risers', [{ name: 'risers', kind: 'choice', choices: ['closed', 'open'] }], 'open: floating treads with gaps between them.'),
    prop('rail', [{ name: 'rail', kind: 'choice', choices: ['glass', 'metal', 'grill'] }], 'A balustrade on every open edge of the flights: between flights, and on sides opened with  open SIDE.'),
  ]),
  spaceSpec('void', 'Open to below, or a courtyard: no floor drawn.'),
  spaceSpec('balcony', 'Outdoor space: a railing instead of an exterior wall, deck finish. With outside SIDE it sticks out of the floor on that side (a cantilever); otherwise it is part of the floor.', [
    prop('outside', [side(), length('offset', true)], 'Hangs outside the floor on that side, OFFSET from the floor\'s corner along it (default: centred). Its door is on the room behind it.'),
    prop('covered', [], 'A roof over it at the top of the walls, with downlights: a verandah or a covered porch.'),
    prop('posts', [{ name: 'style', kind: 'choice', choices: ['square', 'round', 'classical'] }], 'Posts along its open edge, at each end and about every 10ft: square, round or classical (fluted, with base and capital).'),
  ]),
  { name: 'finish', group: 'finish', label: 'none', snippet: 'finish #{oak}', positional: [{ name: 'floor', kind: 'choice', choices: FLOOR_MATERIALS, optional: true }], props: [],
    doc: 'Finishes of this room: the floor material, then flooring zones, wall finishes and the ceiling indented under it.', children: ['flooring', 'wall', 'ceiling', 'facade'] },
  { name: 'dormer', group: 'structure', label: 'none', snippet: 'dormer #{s} #{5ft}', positional: [side(), length('width', true)],
    props: [prop('at', [length('offset')], 'From the wall’s west or north end (default: centred).')],
    doc: 'A dormer window standing on the roof slope that faces SIDE (default 5ft wide).', children: [] },
  { name: 'crossgable', group: 'structure', label: 'none', snippet: 'crossgable #{s} #{12ft}', positional: [side(), length('width', true)],
    props: [prop('at', [length('offset')], 'From the wall’s west or north end (default: centred).')],
    doc: 'A gable facing SIDE that breaks out of the roof slope, flush with the wall below (default 12ft wide).', children: [] },
  { name: 'facade', group: 'finish', label: 'none', snippet: 'facade #{s} #{stone} #{4ft} at #{2ft}',
    positional: [side(), { name: 'material', kind: 'choice', choices: FACADE_MATERIALS }, length('width', true)],
    props: [prop('at', [length('offset')], 'Offset along the wall from the room’s inside corner; a length or %.'), prop('height', [length('height')], 'Height (default: the full wall).'), prop('color', [color()], 'Paint colour.'), prop('slats', [], 'Vertical slats with gaps instead of a solid face: a wood screen.')],
    doc: 'The outside face of one of this room\'s exterior walls, or a stretch of it: a stone pillar, a wood panel, a painted band.', children: [] },
  { name: 'ceiling', group: 'finish', label: 'none', snippet: 'ceiling #{gypsum}', positional: [{ name: 'material', kind: 'choice', choices: CEILING_MATERIALS }],
    props: [prop('height', [length('height')], 'Ceiling height (default: the storey height less the slab).'), prop('color', [color()], 'Paints the ceiling.')],
    doc: 'The ceiling: its material and height. Seen in the 3D walk-through.', children: [] },
  { name: 'flooring', group: 'finish', label: 'none', snippet: 'flooring #{marble} #{50%} #{fill}',
    positional: [{ name: 'material', kind: 'choice', choices: FLOOR_MATERIALS }, size('width'), size('depth')],
    props: [prop('at', [length('x'), length('y')], 'Top-left corner from the room’s inside corner; lengths or % of the room.')],
    doc: 'A zone of another floor material. Sizes are lengths, % of the room, or fill (to the far side).', children: [] },
  { name: 'wall', group: 'finish', label: 'none', snippet: 'wall #{n} #{paint}',
    positional: [{ name: 'side', kind: 'choice', choices: [...SIDES, 'all'] }, { name: 'material', kind: 'choice', choices: WALL_MATERIALS }, length('width', true)],
    props: [prop('at', [length('offset')], 'Offset along the wall from the room’s inside corner; a length or %.'), prop('height', [length('height')], 'Height of the finish (default: full wall).'), prop('slats', [], 'Vertical wood (or other) slats with gaps: a slatted feature wall.'), prop('color', [color()], 'Paint colour: a name (sage, navy…) or hex. Tints any material.')],
    doc: 'Under finish: the inside face of one wall (or all of them), or a stretch of it (WIDTH at OFFSET): a painted feature wall, a media wall, wainscot, a tiled splashback. Straight under a space: a solid wall on that side (or a stretch of it), standing even where the room next door is open to this one.', children: [] },
  { name: 'halfwall', group: 'finish', label: 'none', snippet: 'halfwall #{s} #{3ft}',
    positional: [side(), length('height'), length('width', true)],
    props: [prop('at', [length('offset')], 'Offset along the wall from the room’s inside corner; a length or %.'), prop('above', [{ name: 'above', kind: 'choice', choices: ['grill', 'glass'] }], 'Fills the rest of the height above it: grill (iron bars) or glass. Without it the top is open.')],
    doc: 'A low wall on one side (or a stretch of it): HEIGHT high, open above or with a grill or glass up to the ceiling. Stands even where the room next door opens to it.', children: [] },
  { name: 'ledge', group: 'finish', label: 'none', snippet: 'ledge #{1ft}',
    positional: [side('side', true), length('width')],
    props: [prop('rail', [{ name: 'rail', kind: 'choice', choices: ['glass', 'metal', 'grill', 'none'] }], 'Balustrade on its inner edge (default glass).')],
    doc: 'In a double-height room: the floor above reaches WIDTH into the opening from one side (or all four with no side), a gallery or ledge. Repeat it for different widths per side.', children: [] },
  { name: 'window', group: 'opening', doc: 'A window on one wall of its room.', label: 'none', snippet: 'window #{n} #{4ft}',
    positional: [side(), length('width', true)], props: openingProps('window'), children: [] },
  { name: 'door', group: 'opening', doc: 'A door on one wall of its room (default 3ft).', label: 'none', snippet: 'door #{s} #{3ft}',
    positional: [side(), length('width', true)], props: openingProps('door'), children: [] },
  { name: 'glass', group: 'opening', doc: 'A glass partition instead of the wall on that side (all of it, or WIDTH at OFFSET).', label: 'none', snippet: 'glass #{e}',
    positional: [side(), length('width', true)], props: openingProps('glass'), children: [] },
  { name: 'open', group: 'opening', doc: 'Removes the wall on that side (all of it, or the width given). For no ceiling, the room\'s attribute  . open top.', label: 'none', snippet: 'open #{e}',
    positional: [{ name: 'side', kind: 'choice', choices: SIDES }, length('width', true)], props: openingProps('open'), children: [] },
  ...ITEM_GROUPS.map((group): KeywordSpec => ({
    name: group, group, label: 'none', positional: [], props: [], ...(group === 'fixtures' ? { aliases: ['appliances'] } : {}),
    doc: group === 'furniture' ? 'Furniture in this room: sofa, bed, table…' : group === 'fixtures' ? 'Fixtures and appliances in this room: kitchen counter, stove, toilet, shower…' : 'Electrical points in this room: lights, outlets, switches.',
    snippet: group, children: CATALOG.filter(entry => entry.layer === group).map(entry => entry.keyword),
  })),
  ...ITEM_KEYWORDS.map(itemSpec),
  ...SITE_FEATURES.map((feature): KeywordSpec => ({
    name: feature.keyword, group: 'site', label: 'optional',
    doc: `${feature.doc} On the plot it takes the first free spot outside the buildings, or at X Y from the plot corner.${ON_FEATURES.includes(feature.keyword) ? ' Under a lawn, garden, patio, porch or deck it stands on that, at X Y from its corner.' : ''}${FEATURE_HOSTS.has(feature.keyword) ? ' Trees, planters and outdoor furniture go indented under it.' : ''}`,
    snippet: `${feature.keyword} #{${feature.width}ft} #{${feature.depth}ft}`, positional: [size('width'), size('depth')],
    props: [prop('at', [length('x'), length('y')], 'Position from the plot’s top-left corner, or from the corner of the feature it stands on ("from" picks another corner).'), fromCornerProp],
    children: [...(VEHICLE_SURFACES.has(feature.keyword) ? ['car'] : []), ...(FEATURE_HOSTS.has(feature.keyword) ? ON_FEATURES : [])],
  })),
];

export const DOCUMENT_SPEC: KeywordSpec = {
  name: 'document', group: 'document', doc: 'Top level.', label: 'none', snippet: '', positional: [], props: [],
  children: ['units', 'rules', 'preset', 'plot'],
};

/** Another name a value's own line answers to: sides for side, and the other way round. */
const valueAliases = (name: string): readonly string[] => (name === 'side' ? ['sides'] : name === 'sides' ? ['side'] : []);

/**
 * Every value of a keyword's main line can also be a line of its own under it (`stair "S"`, then `width 5ft`),
 * so nothing has to be given in order.
 */
const withValueLines = (spec: KeywordSpec): KeywordSpec => {
  const item = ITEM_KEYWORDS.includes(spec.name);
  const added = spec.positional
    .filter(value => !value.repeat && !spec.props.some(each => each.name === value.name || (each.aliases ?? []).includes(value.name)))
    .map((value): PropSpec => ({
      name: value.name, values: [{ ...value, optional: false }], doc: `The ${value.name} on its own line, instead of on the ${spec.name} line.`,
      ...(value.name === 'depth' ? { aliases: ['length'] } : valueAliases(value.name).length ? { aliases: valueAliases(value.name) } : {}),
      // A piece of furniture reads its sizes itself: either may be given without the other.
      ofValue: item && (value.name === 'width' || value.name === 'depth') ? 'own' : 'merge',
    }));
  // Furniture sized by a preset name still takes plain width and depth lines.
  if (item && spec.positional.length) for (const name of ['width', 'depth']) {
    if (![...spec.props, ...added].some(each => each.name === name)) added.push({ name, values: [length(name)], doc: `The ${name} on its own line.`, ofValue: 'own', ...(name === 'depth' ? { aliases: ['length'] } : {}) });
  }
  return added.length ? { ...spec, props: [...spec.props, ...added] } : spec;
};
export const KEYWORDS: readonly KeywordSpec[] = GRAMMAR.map(withValueLines);

/**
 * A setting's values as lines under it (`wall`, then `thickness 4.5in`): a spec whose options are the values,
 * so the model, suggestions and the side panel read them by name.
 */
export function valuesSpec(prop: PropSpec): KeywordSpec {
  return {
    name: prop.name, group: 'document', doc: prop.doc, label: 'none', snippet: prop.name, positional: [], children: [],
    props: prop.values.map(value => ({ name: value.name, values: [{ ...value, optional: false }], doc: `The ${value.name} of ${prop.name}.`, aliases: valueAliases(value.name) })),
  };
}

const SPEC_BY_WORD: ReadonlyMap<string, KeywordSpec> = new Map(
  KEYWORDS.flatMap(spec => [[spec.name, spec] as const, ...(spec.aliases ?? []).map(alias => [alias, spec] as const)]),
);

export const keywordSpec = (word: string): KeywordSpec | undefined => SPEC_BY_WORD.get(word.toLowerCase());
export const isKeyword = (word: string): boolean => SPEC_BY_WORD.has(word.toLowerCase());

export function findProp(spec: KeywordSpec, word: string): PropSpec | undefined {
  const lower = word.toLowerCase();
  return spec.props.find(candidate => candidate.name === lower || (candidate.aliases ?? []).includes(lower));
}
/** Whether `word` names a thing that may sit under `spec` (a stove under a counter). */
export const holdsChild = (spec: KeywordSpec, word: string): boolean => spec.children.includes(word.toLowerCase()) || spec.children.includes(keywordSpec(word)?.name ?? '');

/**
 * The attribute a line under `parent` sets: a line marked `.` names one; an unmarked line too, where no thing of
 * that name may sit there (it warns). The top level has no attribute lines.
 */
export function attributeOf(parent: KeywordSpec, word: string, marked: boolean, firstValue?: string): PropSpec | undefined {
  const prop = findProp(parent, word);
  if (!prop || marked || !holdsChild(parent, word)) return prop;
  // Unmarked and also a thing's name (open top, open n): the attribute only when its word choice follows.
  const value = prop.values[0];
  return value?.kind === 'choice' && !!firstValue && !!value.choices?.includes(firstValue.toLowerCase()) ? prop : undefined;
}
export const ALL_PROP_NAMES: ReadonlySet<string> = new Set(KEYWORDS.flatMap(spec => spec.props.flatMap(p => [p.name, ...(p.aliases ?? [])])));

/** Plain-text syntax line, e.g. `door SIDE [WIDTH] · at hinge swing height`. */
export function signatureOf(spec: KeywordSpec): string {
  const label = spec.label === 'required' ? ' "NAME"' : spec.label === 'optional' ? ' ["NAME"]' : '';
  const positional = spec.positional.map(value => (value.optional ? `[${value.name.toUpperCase()}]` : value.name.toUpperCase())).join(' ');
  return `${spec.name}${label}${positional ? ' ' + positional : ''}`;
}
