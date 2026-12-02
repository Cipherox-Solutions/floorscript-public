/** Things placed inside a room. Sizes in feet: width along the front, depth front-to-back, height for 3D. */
export type ItemLayer = 'furniture' | 'fixtures' | 'electrical';
export type Mount = 'floor' | 'wall' | 'ceiling';

/** A room's family: what the catalog, adjacency and layout go by. */
export const ROOM_KINDS = ['kitchen', 'bath', 'bedroom', 'living', 'dining', 'garage', 'laundry', 'office', 'closet', 'hall', 'store', 'retail', 'food', 'plant', 'lift', 'other'] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

interface KindInfo {
  /** The family a narrower kind belongs to; a family is its own. */
  readonly family: RoomKind;
  readonly name: string;
  /** Words of a space's name that read as this kind. */
  readonly nameWords: string;
}
/**
 * Every kind a space may be: the families, then narrower kinds that are each one of a family (a toilet is a bath).
 * Written as `kind`, or read from the name (the last word that names a kind wins: "Master bath" is a bath).
 */
const KIND_TABLE = {
  kitchen: { family: 'kitchen', name: 'a kitchen', nameWords: 'kitchen' },
  kitchenette: { family: 'kitchen', name: 'a kitchenette', nameWords: 'kitchenette' },
  bath: { family: 'bath', name: 'a bathroom', nameWords: 'bath bathroom ensuite shower washroom' },
  toilet: { family: 'bath', name: 'a toilet', nameWords: 'toilet wc powder restroom lavatory' },
  bedroom: { family: 'bedroom', name: 'a bedroom', nameWords: 'bed bedroom master guest kids' },
  nursery: { family: 'bedroom', name: 'a nursery', nameWords: 'nursery' },
  living: { family: 'living', name: 'a living room', nameWords: 'living' },
  lounge: { family: 'living', name: 'a lounge', nameWords: 'lounge family den sitting' },
  media: { family: 'living', name: 'a media room', nameWords: 'media cinema theater theatre' },
  dining: { family: 'dining', name: 'a dining room', nameWords: 'dining breakfast' },
  garage: { family: 'garage', name: 'a garage', nameWords: 'garage carport parking carpark park' },
  laundry: { family: 'laundry', name: 'a laundry', nameWords: 'laundry' },
  utility: { family: 'laundry', name: 'a utility room', nameWords: 'utility' },
  office: { family: 'office', name: 'an office', nameWords: 'office workshop' },
  study: { family: 'office', name: 'a study', nameWords: 'study library' },
  closet: { family: 'closet', name: 'a closet', nameWords: 'closet wardrobe walk' },
  dressing: { family: 'closet', name: 'a dressing room', nameWords: 'dressing' },
  hall: { family: 'hall', name: 'a hall', nameWords: 'hall hallway gallery landing passage' },
  foyer: { family: 'hall', name: 'a foyer', nameWords: 'foyer entry entrance' },
  corridor: { family: 'hall', name: 'a corridor', nameWords: 'corridor' },
  lobby: { family: 'hall', name: 'a lobby', nameWords: 'lobby' },
  store: { family: 'store', name: 'a store room', nameWords: 'store storage pantry warehouse stock shed' },
  retail: { family: 'retail', name: 'a shop', nameWords: 'shop retail boutique anchor showroom supermarket kiosk pharmacy' },
  food: { family: 'food', name: 'a restaurant or food court', nameWords: 'restaurant cafe food eatery bistro' },
  plant: { family: 'plant', name: 'a plant room', nameWords: 'plant mechanical mep electrical boiler generator switchgear' },
  lift: { family: 'lift', name: 'a lift', nameWords: 'lift elevator' },
  other: { family: 'other', name: 'a room', nameWords: '' },
} as const satisfies Record<string, KindInfo>;
export type RoomSubkind = keyof typeof KIND_TABLE;
export const ROOM_SUBKINDS = Object.keys(KIND_TABLE) as readonly RoomSubkind[];
export const isRoomSubkind = (word: string): word is RoomSubkind => Object.hasOwn(KIND_TABLE, word);
export const familyOf = (kind: RoomSubkind): RoomKind => KIND_TABLE[kind].family;
export const KIND_NAME: Readonly<Record<RoomSubkind, string>> = Object.fromEntries(ROOM_SUBKINDS.map(kind => [kind, KIND_TABLE[kind].name])) as Record<RoomSubkind, string>;
/** The narrower kinds of a family, the family first. */
export const kindsIn = (family: RoomKind): readonly RoomSubkind[] => ROOM_SUBKINDS.filter(kind => familyOf(kind) === family);
/** A space of this kind is a WORD: the word is its kind or its family (a toilet is a bath). */
export const kindIs = (kind: RoomSubkind, word: string): boolean => kind === word || familyOf(kind) === word;
/** A kind in words: "a toilet, one of bath", or "a bathroom; its kinds: toilet". */
/** The words of a space's name that read as this kind. */
export const kindNameWords = (kind: RoomSubkind): readonly string[] => KIND_TABLE[kind].nameWords.split(' ').filter(Boolean);
export function kindDoc(kind: RoomSubkind): string {
  const family = familyOf(kind), narrower = kindsIn(family).filter(each => each !== family);
  if (family !== kind) return `${KIND_NAME[kind]}, one of ${family}: a rule about ${family} covers it`;
  return narrower.length ? `${KIND_NAME[kind]}; also covers ${narrower.join(', ')}` : KIND_NAME[kind];
}
const KIND_WORDS: ReadonlyMap<string, RoomSubkind> = new Map(ROOM_SUBKINDS.flatMap(kind => kindNameWords(kind).map(word => [word, kind] as const)));
export function subkindFromName(label: string): RoomSubkind {
  let kind: RoomSubkind = 'other';
  for (const word of label.toLowerCase().split(/[^a-z]+/)) kind = KIND_WORDS.get(word) ?? KIND_WORDS.get(word.replace(/s$/, '')) ?? kind;
  return kind;
}

/** Free floor an item wants: in front, on both sides, all round, or on at least one side (a bed). */
export interface Clearance { readonly front?: number; readonly sides?: number; readonly around?: number; readonly beside?: number; readonly why: string }

/** A look of an item; its own size, height above the floor, or a place on a wall when it differs. */
export interface ItemStyle { readonly doc: string; readonly size?: readonly [number, number]; readonly elevation?: number; readonly onWall?: boolean }

export interface CatalogEntry {
  /** Looks to pick from; the first is the default. */
  readonly styles?: Readonly<Record<string, ItemStyle>>;
  /** Always hangs on a wall: it is placed against the nearest one, never out in the room. */
  readonly onWall?: boolean;
  readonly keyword: string;
  readonly name: string;
  readonly layer: ItemLayer;
  readonly mount: Mount;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** Height of its underside above the floor (wall cabinets, hoods). */
  readonly elevation?: number;
  /** Named sizes, e.g. bed queen. */
  readonly presets?: Readonly<Record<string, readonly [number, number]>>;
  /** Rooms it belongs in; absent: anywhere. */
  readonly rooms?: readonly RoomKind[];
  /** Elsewhere is an error, not a warning (a car is never parked in a bedroom). */
  readonly strict?: boolean;
  readonly doc: string;
  readonly clearance?: Clearance;
}

const CATALOG_ITEMS: readonly CatalogEntry[] = [
  { keyword: 'sofa', name: 'Sofa', layer: 'furniture', mount: 'floor', width: 7, depth: 3, height: 2.8, doc: 'Sofa; its back goes against the wall you name. A sectional is L-shaped.',
    presets: { '1seater': [3, 3], '2seater': [5.5, 3], '3seater': [7, 3], '4seater': [8.5, 3.2], '5seater': [10, 3.2], sectional: [9, 7] } },
  { keyword: 'recliner', name: 'Recliner', layer: 'furniture', mount: 'floor', width: 3, depth: 3.2, height: 3.4, doc: 'Reclining armchair.' },
  { keyword: 'ottoman', name: 'Ottoman', layer: 'furniture', mount: 'floor', width: 2, depth: 2, height: 1.5, doc: 'Ottoman or pouf.' },
  { keyword: 'sideboard', name: 'Sideboard', layer: 'furniture', mount: 'floor', width: 6, depth: 1.6, height: 2.8, doc: 'Sideboard or console.' },
  { keyword: 'bench', name: 'Bench', layer: 'furniture', mount: 'floor', width: 4, depth: 1.4, height: 1.5, doc: 'Bench.' },
  { keyword: 'crib', name: 'Crib', layer: 'furniture', mount: 'floor', width: 2.5, depth: 4.5, height: 3, rooms: ['bedroom'], doc: 'Baby crib.' },
  { keyword: 'bunkbed', name: 'Bunk bed', layer: 'furniture', mount: 'floor', width: 3.5, depth: 6.7, height: 5.5, rooms: ['bedroom'], doc: 'Bunk bed.' },
  { keyword: 'shelving', name: 'Shelving', layer: 'furniture', mount: 'floor', width: 4, depth: 1.2, height: 7, doc: 'Open shelving; `fill` width makes a full wall of it.' },
  { keyword: 'armchair', name: 'Armchair', layer: 'furniture', mount: 'floor', width: 2.8, depth: 2.8, height: 2.8, doc: 'Single armchair.' },
  { keyword: 'bed', name: 'Bed', layer: 'furniture', mount: 'floor', width: 5, depth: 6.67, height: 2, rooms: ['bedroom', 'office'], doc: 'Bed; the headboard goes against the wall you name.',
    presets: { twin: [3.25, 6.25], full: [4.5, 6.25], queen: [5, 6.67], king: [6.33, 6.67] } },
  { keyword: 'nightstand', name: 'Nightstand', layer: 'furniture', mount: 'floor', width: 1.6, depth: 1.4, height: 2, rooms: ['bedroom'], doc: 'Bedside table.' },
  { keyword: 'wardrobe', name: 'Wardrobe', layer: 'furniture', mount: 'floor', width: 6, depth: 2, height: 8, doc: 'Wardrobe, drawers and hanging; `wardrobe fill against e` turns the whole wall into a closet.' },
  { keyword: 'dresser', name: 'Dresser', layer: 'furniture', mount: 'floor', width: 5, depth: 1.6, height: 3, doc: 'Chest of drawers.' },
  { keyword: 'desk', name: 'Desk', layer: 'furniture', mount: 'floor', width: 4, depth: 2, height: 2.5, doc: 'Desk.' },
  { keyword: 'chair', name: 'Chair', layer: 'furniture', mount: 'floor', width: 1.6, depth: 1.6, height: 3, doc: 'Single chair.' },
  { keyword: 'table', name: 'Table', layer: 'furniture', mount: 'floor', width: 6, depth: 3, height: 2.5, doc: 'Dining table, drawn with its chairs.',
    presets: { '2seater': [2.6, 2.6], '4seater': [4, 3], '6seater': [6, 3.3], '8seater': [8, 3.5], round: [4.5, 4.5] } },
  { keyword: 'coffeetable', name: 'Coffee table', layer: 'furniture', mount: 'floor', width: 4, depth: 2, height: 1.4, doc: 'Low table in front of a sofa.' },
  { keyword: 'tv', name: 'TV unit', layer: 'furniture', mount: 'floor', width: 5, depth: 1.4, height: 1.8, doc: 'TV console.' },
  { keyword: 'bookshelf', name: 'Bookshelf', layer: 'furniture', mount: 'floor', width: 3, depth: 1, height: 6, doc: 'Bookshelf.' },
  { keyword: 'sidetable', name: 'Side table', layer: 'furniture', mount: 'floor', width: 1.8, depth: 1.8, height: 2, doc: 'Small table beside a sofa or chair.' },
  { keyword: 'stool', name: 'Bar stool', layer: 'furniture', mount: 'floor', width: 1.3, depth: 1.3, height: 2.5, doc: 'Stool at a counter or breakfast bar.' },
  { keyword: 'beanbag', name: 'Bean bag', layer: 'furniture', mount: 'floor', width: 3, depth: 3, height: 2, doc: 'Bean bag seat.' },
  { keyword: 'floorlamp', name: 'Floor lamp', layer: 'furniture', mount: 'floor', width: 1.3, depth: 1.3, height: 5.5, doc: 'Standing lamp.' },
  { keyword: 'fireplace', name: 'Fireplace', layer: 'furniture', mount: 'floor', width: 5, depth: 1.5, height: 4, doc: 'Fireplace or electric fire with its mantel.' },
  { keyword: 'aquarium', name: 'Aquarium', layer: 'furniture', mount: 'floor', width: 4, depth: 1.5, height: 4.5, doc: 'Fish tank on a stand.' },
  { keyword: 'piano', name: 'Piano', layer: 'furniture', mount: 'floor', width: 4.9, depth: 2, height: 4, presets: { upright: [4.9, 2], grand: [5, 6] }, doc: 'Piano: upright against a wall, or a grand.' },
  { keyword: 'pooltable', name: 'Pool table', layer: 'furniture', mount: 'floor', width: 8, depth: 4.5, height: 2.7, doc: 'Billiards table; keep about 5ft clear round it.' },
  { keyword: 'pingpong', name: 'Table tennis', layer: 'furniture', mount: 'floor', width: 9, depth: 5, height: 2.5, doc: 'Table tennis table.' },
  { keyword: 'swing', name: 'Swing', layer: 'furniture', mount: 'floor', width: 5, depth: 2.2, height: 7, doc: 'Indoor or verandah swing (jhoola).' },
  { keyword: 'shoerack', name: 'Shoe cabinet', layer: 'furniture', mount: 'floor', width: 3, depth: 1.2, height: 3, doc: 'Shoe cabinet by the entrance.' },
  { keyword: 'coatrack', name: 'Coat stand', layer: 'furniture', mount: 'floor', width: 1.5, depth: 1.5, height: 6, doc: 'Coat and hat stand.' },
  { keyword: 'dressingtable', name: 'Dressing table', layer: 'furniture', mount: 'floor', width: 3.5, depth: 1.6, height: 5, doc: 'Dressing table with a mirror.' },
  { keyword: 'mirror', name: 'Standing mirror', layer: 'furniture', mount: 'floor', width: 2, depth: 0.6, height: 6, doc: 'Full length mirror.' },
  { keyword: 'officechair', name: 'Office chair', layer: 'furniture', mount: 'floor', width: 2.1, depth: 2.1, height: 3.5, doc: 'Desk chair on castors.' },
  { keyword: 'filecabinet', name: 'Filing cabinet', layer: 'furniture', mount: 'floor', width: 1.5, depth: 2, height: 4.3, doc: 'Filing cabinet.' },
  { keyword: 'toybox', name: 'Toy box', layer: 'furniture', mount: 'floor', width: 3, depth: 1.6, height: 1.8, doc: 'Toy chest.' },
  { keyword: 'treadmill', name: 'Treadmill', layer: 'furniture', mount: 'floor', width: 2.8, depth: 6.2, height: 4.5, doc: 'Running machine.' },
  { keyword: 'exercisebike', name: 'Exercise bike', layer: 'furniture', mount: 'floor', width: 2, depth: 3.5, height: 4, doc: 'Exercise bike.' },
  { keyword: 'weightbench', name: 'Weight bench', layer: 'furniture', mount: 'floor', width: 4.5, depth: 4.5, height: 4, doc: 'Bench with a bar and weights.' },
  { keyword: 'prayermat', name: 'Prayer mat', layer: 'furniture', mount: 'floor', width: 2.2, depth: 3.8, height: 0.05, doc: 'Prayer mat.' },
  { keyword: 'stairshelves', name: 'Under-stair shelves', layer: 'furniture', mount: 'floor', width: 8, depth: 1.2, height: 6, doc: 'Shelves built to the slope under a stair: put it in the stair.' },
  { keyword: 'planterbox', name: 'Planter box', layer: 'furniture', mount: 'floor', width: 4, depth: 1.4, height: 1.8, doc: 'A long planter with greenery, by a door or along a porch.' },
  { keyword: 'painting', name: 'Painting', layer: 'furniture', mount: 'floor', width: 4, depth: 0.15, height: 2.6, elevation: 3.5, doc: 'A picture on the wall: landscape, portrait or a gallery of three.' },
  { keyword: 'rug', name: 'Rug', layer: 'furniture', mount: 'floor', width: 8, depth: 5, height: 0.03, doc: 'Rug.' },
  { keyword: 'plant', name: 'Plant', layer: 'furniture', mount: 'floor', width: 1.6, depth: 1.6, height: 3.5, doc: 'Potted plant.' },
  { keyword: 'counter', name: 'Counter', layer: 'fixtures', mount: 'floor', width: 8, depth: 2, height: 3, rooms: ['kitchen', 'laundry', 'store', 'dining', 'bath', 'garage'], doc: 'Kitchen counter run with base cabinets.' },
  { keyword: 'island', name: 'Island', layer: 'fixtures', mount: 'floor', width: 6, depth: 3, height: 3, rooms: ['kitchen'], doc: 'Kitchen island.' },
  { keyword: 'stove', name: 'Stove', layer: 'fixtures', mount: 'floor', width: 2.5, depth: 2, height: 3, rooms: ['kitchen'], doc: 'Cooktop / range.' },
  { keyword: 'fridge', name: 'Fridge', layer: 'fixtures', mount: 'floor', width: 3, depth: 2.5, height: 6, presets: { single: [2.6, 2.4], double: [3.4, 2.6], sidebyside: [3.6, 2.6], french: [3.6, 2.8], mini: [1.8, 1.8] }, doc: 'Refrigerator, anywhere: single, double (freezer on top), sidebyside (two doors), french (two doors over a freezer drawer) or mini.' },
  { keyword: 'sink', name: 'Sink', layer: 'fixtures', mount: 'floor', width: 2.5, depth: 2, height: 3, rooms: ['kitchen', 'laundry', 'store'], doc: 'Kitchen sink in a counter.' },
  { keyword: 'toilet', name: 'Toilet', layer: 'fixtures', mount: 'floor', width: 1.7, depth: 2.4, height: 2.6, rooms: ['bath'], doc: 'Toilet; the tank goes against the wall.' },
  { keyword: 'vanity', name: 'Vanity', layer: 'fixtures', mount: 'floor', width: 3, depth: 1.8, height: 2.8, rooms: ['bath', 'bedroom', 'closet'], presets: { single: [3, 1.8], double: [5, 1.8] }, doc: 'Bathroom vanity with one basin, or double.' },
  { keyword: 'shower', name: 'Shower', layer: 'fixtures', mount: 'floor', width: 3, depth: 3, height: 0.3, rooms: ['bath'], doc: 'Shower tray.' },
  { keyword: 'tub', name: 'Bathtub', layer: 'fixtures', mount: 'floor', width: 5, depth: 2.5, height: 1.8, rooms: ['bath'], presets: { standard: [5, 2.5], freestanding: [5.5, 2.7], corner: [4.5, 4.5] }, doc: 'Bathtub: standard, freestanding or corner.' },
  { keyword: 'washer', name: 'Washer/dryer', layer: 'fixtures', mount: 'floor', width: 2.5, depth: 2.5, height: 3.2, rooms: ['laundry', 'bath', 'kitchen', 'garage', 'store'], doc: 'Washer and dryer.' },
  { keyword: 'uppercabinet', name: 'Upper cabinets', layer: 'fixtures', mount: 'floor', width: 6, depth: 1.1, height: 2.5, elevation: 4.5, rooms: ['kitchen', 'laundry', 'store', 'dining', 'bath', 'garage'], doc: 'Wall cabinets above a counter (drawn dashed in plan); `fill` width runs the whole wall.' },
  { keyword: 'pantry', name: 'Pantry', layer: 'fixtures', mount: 'floor', width: 2.5, depth: 2, height: 7.5, rooms: ['kitchen', 'store', 'dining'], doc: 'Tall pantry or oven cabinet.' },
  { keyword: 'dishwasher', name: 'Dishwasher', layer: 'fixtures', mount: 'floor', width: 2, depth: 2, height: 3, rooms: ['kitchen'], doc: 'Dishwasher under the counter.' },
  { keyword: 'barcounter', name: 'Breakfast bar', layer: 'fixtures', mount: 'floor', width: 6, depth: 1.8, height: 3.5, doc: 'Raised counter to eat or serve at; put stools along it.' },
  { keyword: 'freezer', name: 'Freezer', layer: 'fixtures', mount: 'floor', width: 2.5, depth: 2.5, height: 3, doc: 'Chest or upright freezer.' },
  { keyword: 'oven', name: 'Oven tower', layer: 'fixtures', mount: 'floor', width: 2.5, depth: 2, height: 7, rooms: ['kitchen', 'store', 'dining'], doc: 'Built-in oven in a tall cabinet.' },
  { keyword: 'microwave', name: 'Microwave', layer: 'fixtures', mount: 'floor', width: 2, depth: 1.4, height: 1, elevation: 4, rooms: ['kitchen', 'store', 'dining', 'office'], doc: 'Microwave on a shelf above the counter.' },
  { keyword: 'winecooler', name: 'Wine cooler', layer: 'fixtures', mount: 'floor', width: 2, depth: 2, height: 3, doc: 'Under-counter drinks or wine cooler.' },
  { keyword: 'watercooler', name: 'Water dispenser', layer: 'fixtures', mount: 'floor', width: 1.2, depth: 1.2, height: 4, doc: 'Water cooler or dispenser.' },
  { keyword: 'wetbar', name: 'Wet bar', layer: 'fixtures', mount: 'floor', width: 5, depth: 2, height: 3.5, doc: 'Bar cabinet with a small sink.' },
  { keyword: 'dryer', name: 'Dryer', layer: 'fixtures', mount: 'floor', width: 2.5, depth: 2.5, height: 3.2, rooms: ['laundry', 'bath', 'garage', 'store', 'kitchen'], doc: 'Clothes dryer.' },
  { keyword: 'laundrysink', name: 'Laundry sink', layer: 'fixtures', mount: 'floor', width: 2, depth: 2, height: 3, rooms: ['laundry', 'garage', 'store'], doc: 'Deep sink for washing by hand.' },
  { keyword: 'ironingboard', name: 'Ironing board', layer: 'fixtures', mount: 'floor', width: 4.5, depth: 1.3, height: 3, doc: 'Ironing board.' },
  { keyword: 'dryingrack', name: 'Drying rack', layer: 'fixtures', mount: 'floor', width: 4, depth: 2.2, height: 3.5, doc: 'Clothes drying rack.' },
  { keyword: 'waterheater', name: 'Water heater', layer: 'fixtures', mount: 'floor', width: 1.8, depth: 1.8, height: 4, doc: 'Geyser or water heater tank.' },
  { keyword: 'basin', name: 'Wash basin', layer: 'fixtures', mount: 'floor', width: 1.8, depth: 1.5, height: 2.8, rooms: ['bath', 'dining', 'hall', 'laundry', 'other'], doc: 'Hand wash basin.' },
  { keyword: 'bidet', name: 'Bidet', layer: 'fixtures', mount: 'floor', width: 1.4, depth: 2, height: 1.4, rooms: ['bath'], doc: 'Bidet.' },
  { keyword: 'towelrail', name: 'Towel rail', layer: 'fixtures', mount: 'floor', width: 2, depth: 0.4, height: 4, rooms: ['bath', 'laundry'], doc: 'Towel rail on the wall.' },
  { keyword: 'jacuzzi', name: 'Hot tub', layer: 'fixtures', mount: 'floor', width: 6.5, depth: 6.5, height: 2.5, rooms: ['bath', 'other', 'hall'], doc: 'Hot tub or jacuzzi.' },
  { keyword: 'trashbin', name: 'Waste bin', layer: 'fixtures', mount: 'floor', width: 1.1, depth: 1.1, height: 2, doc: 'Bin.' },
  { keyword: 'car', name: 'Car', layer: 'fixtures', mount: 'floor', width: 6.5, depth: 15, height: 4.8, rooms: ['garage'], strict: true, doc: 'A parked car: on a driveway, parking bay, porch or patio, or in a garage’s fixtures. Its front faces the way it would drive out.' },
  { keyword: 'bay', name: 'Parking bay', layer: 'fixtures', mount: 'floor', width: 9, depth: 18, height: 0.02, rooms: ['garage'], doc: 'A painted parking bay, 9 × 18ft; its front opens onto the drive aisle. Rows: bay against n align start count 10, and a car on it.', clearance: { front: 22, why: 'a two-way drive aisle to reverse out' } },
  { keyword: 'checkout', name: 'Checkout', layer: 'fixtures', mount: 'floor', width: 6, depth: 3, height: 3.2, rooms: ['retail', 'food'], doc: 'A checkout or cash counter with a till; the cashier stands at its back.', clearance: { front: 4, why: 'a queue in front' } },
  { keyword: 'gondola', name: 'Gondola shelving', layer: 'fixtures', mount: 'floor', width: 8, depth: 4, height: 5.5, rooms: ['retail', 'store'], doc: 'Free-standing double-sided shop shelving; rows of them with count make the aisles.', clearance: { front: 4, why: 'a shopping aisle' } },
  { keyword: 'rack', name: 'Clothes rail', layer: 'fixtures', mount: 'floor', width: 4, depth: 2, height: 5, rooms: ['retail', 'closet'], doc: 'A rail of hanging clothes on a stand.' },
  { keyword: 'display', name: 'Display case', layer: 'fixtures', mount: 'floor', width: 4, depth: 2, height: 3.5, rooms: ['retail', 'food', 'hall'], doc: 'A glass-topped display counter.' },
  { keyword: 'hood', name: 'Range hood', layer: 'fixtures', mount: 'floor', width: 3, depth: 1.6, height: 1.2, elevation: 5.5, rooms: ['kitchen'], doc: 'Range hood over the stove.' },
  { keyword: 'ceilingfan', name: 'Ceiling fan', layer: 'electrical', mount: 'ceiling', width: 4, depth: 4, height: 0.8, doc: 'Ceiling fan.' },
  { keyword: 'chandelier', name: 'Chandelier', layer: 'electrical', mount: 'ceiling', width: 2.5, depth: 2.5, height: 2.5, doc: 'Chandelier.' },
  { keyword: 'pendant', name: 'Pendant light', layer: 'electrical', mount: 'ceiling', width: 1.2, depth: 1.2, height: 2, doc: 'Light hanging over a table or island.' },
  { keyword: 'acunit', name: 'AC unit', layer: 'electrical', mount: 'wall', width: 3, depth: 0.8, height: 1, doc: 'Split air conditioner high on a wall.' },
  { keyword: 'exhaust', name: 'Exhaust fan', layer: 'electrical', mount: 'wall', width: 1, depth: 0.3, height: 1, doc: 'Exhaust fan high on a wall.' },
  { keyword: 'light', name: 'Ceiling light', layer: 'electrical', mount: 'ceiling', width: 1, depth: 1, height: 0.3, doc: 'Ceiling light: centred, or at X Y.' },
  { keyword: 'outlet', name: 'Outlet', layer: 'electrical', mount: 'wall', width: 0.5, depth: 0.25, height: 0.4, doc: 'Wall socket on a side, at an offset.' },
  { keyword: 'sconce', name: 'Wall light', layer: 'electrical', mount: 'wall', width: 0.5, depth: 0.4, height: 1, doc: 'A wall light at 6ft; with  outside  it lights the facade.' },
  { keyword: 'switch', name: 'Switch', layer: 'electrical', mount: 'wall', width: 0.5, depth: 0.25, height: 0.4, doc: 'Light switch on a side, at an offset.' },
];

const sit = 'to pull a chair out and walk round', reach = 'to stand there and use it', swing = 'to open it', walk = 'to walk past';
const CLEARANCES: Readonly<Record<string, Clearance>> = {
  table: { around: 2.5, why: sit }, desk: { front: 2.5, why: 'to sit at it' }, dressingtable: { front: 2.5, why: 'to sit at it' },
  bed: { beside: 2, front: 1.5, why: 'to get in and walk round' }, sofa: { front: 1.25, why: 'for legroom' },
  wardrobe: { front: 2.5, why: swing }, dresser: { front: 2.5, why: 'to pull a drawer out' }, shelving: { front: 2, why: reach }, bookshelf: { front: 2, why: reach }, shoerack: { front: 2, why: reach }, filecabinet: { front: 2.5, why: 'to pull a drawer out' },
  stove: { front: 3.5, why: 'to cook safely' }, fridge: { front: 3, why: swing }, freezer: { front: 2.5, why: swing }, oven: { front: 3, why: swing }, dishwasher: { front: 3, why: 'to load it' }, sink: { front: 3, why: reach }, counter: { front: 3, why: reach },
  island: { around: 3, why: 'to work round it' }, barcounter: { front: 2.5, why: 'to sit at it' }, wetbar: { front: 2.5, why: reach },
  washer: { front: 2.5, why: swing }, dryer: { front: 2.5, why: swing }, laundrysink: { front: 2.5, why: reach }, ironingboard: { front: 2, why: reach },
  toilet: { front: 2, sides: 0.4, why: 'to use it comfortably' }, vanity: { front: 2, why: reach }, basin: { front: 1.75, why: reach }, bidet: { front: 1.75, why: reach }, tub: { front: 2, why: 'to get in and out' }, shower: { front: 1.5, why: 'to get in and out' },
  piano: { front: 2.5, why: 'to sit and play' }, fireplace: { front: 3, why: 'to keep things away from the fire' }, pooltable: { around: 4.5, why: 'to swing a cue' }, pingpong: { around: 3, why: 'to play' },
  treadmill: { front: 2, sides: 1.5, why: 'to step off safely' }, weightbench: { around: 2, why: 'to lift safely' }, crib: { front: 2, why: reach },
};

/** What a cabinet's front can be, bay by bay. */
export const FRONTS = ['door', 'doors', 'drawers', 'open', 'glass', 'oven', 'microwave', 'vent', 'mirror', 'hanging', 'shoes', 'carousel', 'blank'] as const;
export type Front = (typeof FRONTS)[number];
/** The bays a kind of cabinet can have: a wardrobe hangs clothes, a kitchen run takes an oven. */
export const frontsFor = (keyword: string): readonly Front[] =>
  (keyword === 'wardrobe' ? ['door', 'doors', 'glass', 'mirror', 'hanging', 'drawers', 'open', 'shoes', 'carousel', 'blank'] : ['door', 'doors', 'drawers', 'open', 'glass', 'oven', 'microwave', 'vent', 'blank']);
/** Items whose fronts are designed bay by bay (`fronts doors drawers vent`). */
export const CABINETS: ReadonlySet<string> = new Set(['counter', 'island', 'uppercabinet', 'pantry', 'wardrobe']);
/** Without `fronts`: a door about every 2ft. */
export const defaultFronts = (width: number): Front[] => Array.from({ length: Math.max(1, Math.round(width / 2)) }, () => 'door');
/** Items that other items may be set into, written indented under them. */
export const ITEM_HOSTS: ReadonlySet<string> = new Set(['counter', 'island', 'uppercabinet', 'pantry', 'barcounter']);
export const SET_IN_ITEMS: readonly string[] = ['stove', 'sink', 'dishwasher', 'microwave', 'oven', 'hood', 'fridge', 'winecooler', 'washer', 'dryer', 'laundrysink', 'basin', 'trashbin'];

const CABINET_LOOKS: Readonly<Record<string, ItemStyle>> = { flat: { doc: 'plain fronts' }, shaker: { doc: 'framed fronts with a recessed middle' }, slatted: { doc: 'fronts with vertical grooves' } };

const STYLES: Readonly<Record<string, Readonly<Record<string, ItemStyle>>>> = {
  counter: CABINET_LOOKS, island: CABINET_LOOKS, uppercabinet: CABINET_LOOKS, pantry: CABINET_LOOKS,
  sofa: {
    classic: { doc: 'arms and a back' }, lshape: { doc: 'L-shaped, the chaise on the right', size: [8, 6] }, lshapeleft: { doc: 'L-shaped, the chaise on the left', size: [8, 6] },
    ushape: { doc: 'U-shaped, seats on three sides', size: [10, 7] }, loveseat: { doc: 'two seats', size: [5, 3] }, chesterfield: { doc: 'deep buttoned, arms as high as the back' }, modern: { doc: 'low and armless, on thin legs' },
  },
  armchair: { classic: { doc: 'arms and a back' }, wingback: { doc: 'a tall back with side wings' }, modern: { doc: 'a shell on thin legs' } },
  bed: { classic: { doc: 'frame and headboard' }, platform: { doc: 'a low platform' }, canopy: { doc: 'four posts and a frame above' }, storage: { doc: 'drawers in the base' } },
  tv: { console: { doc: 'screen on a low console' }, large: { doc: 'a big screen on a wide console', size: [7, 1.6] }, stand: { doc: 'screen on a slim stand', size: [3.6, 1.4] }, wall: { doc: 'screen hung on the wall, no furniture', size: [4.6, 0.3], elevation: 3.2, onWall: true } },
  wardrobe: { hinged: { doc: 'hinged doors' }, sliding: { doc: 'sliding doors' }, open: { doc: 'open shelves and rails' }, shaker: { doc: 'framed doors' }, slatted: { doc: 'grooved doors' } },
  desk: { simple: { doc: 'a plain top' }, drawers: { doc: 'with a drawer unit' }, lshape: { doc: 'an L-shaped desk', size: [5, 4] } },
  chair: { dining: { doc: 'upright chair' }, lounge: { doc: 'low lounge chair', size: [2.6, 2.6] }, office: { doc: 'on a central post', size: [2, 2] }, stool: { doc: 'a round seat, no back', size: [1.3, 1.3] } },
  basin: { pedestal: { doc: 'on a pedestal, a mirror over it' }, wall: { doc: 'hung on the wall, with a mirror' }, counter: { doc: 'a bowl on a wooden shelf, a round mirror' }, plain: { doc: 'no mirror' } },
  vanity: { framed: { doc: 'cabinet and a framed mirror' }, backlit: { doc: 'floating, the mirror lit from behind' }, round: { doc: 'cabinet and a round mirror' }, plain: { doc: 'no mirror' } },
  mirror: { standing: { doc: 'free-standing, full length' }, wall: { doc: 'hung on the wall', size: [2, 0.15], elevation: 3, onWall: true } },
  painting: { landscape: { doc: 'one wide picture', size: [4, 0.15] }, portrait: { doc: 'one tall picture', size: [2, 0.15] }, gallery: { doc: 'a row of three frames', size: [6, 0.15] } },
  fireplace: { classic: { doc: 'with a mantel' }, modern: { doc: 'a long low flame in a dark surround', size: [6, 1.2] } },
  table: { wood: { doc: 'wooden top' }, glass: { doc: 'glass top' }, marble: { doc: 'marble top' }, round: { doc: 'round, four chairs', size: [4, 4] } },
  coffeetable: { block: { doc: 'a wooden block' }, round: { doc: 'round', size: [3, 3] }, oval: { doc: 'oval' }, glass: { doc: 'glass top' }, nesting: { doc: 'two tables, one under the other' }, storage: { doc: 'with a shelf below' } },
  rug: { plain: { doc: 'one colour' }, bordered: { doc: 'with a border' }, striped: { doc: 'striped' } },
  plant: { bush: { doc: 'a leafy bush' }, palm: { doc: 'a tall palm' } },
};
const ON_WALL: ReadonlySet<string> = new Set(['uppercabinet', 'hood', 'towelrail', 'waterheater', 'painting']);

export const CATALOG: readonly CatalogEntry[] = CATALOG_ITEMS.map(entry => {
  const clearance = CLEARANCES[entry.keyword], styles = STYLES[entry.keyword];
  return { ...entry, ...(clearance ? { clearance } : {}), ...(styles ? { styles } : {}), ...(ON_WALL.has(entry.keyword) ? { onWall: true } : {}) };
});

/** Items alike on every side: no front to use them from, so rules about them look `around`. Every other item has a front. */
export const ALIKE_ALL_ROUND: ReadonlySet<string> = new Set([
  'ottoman', 'table', 'coffeetable', 'sidetable', 'stool', 'beanbag', 'floorlamp', 'aquarium', 'pooltable', 'pingpong', 'rug', 'plant', 'planterbox', 'weightbench',
  'gondola', 'trashbin', 'dryingrack', 'jacuzzi', 'ceilingfan', 'chandelier', 'pendant', 'light',
]);
export const hasFront = (keyword: string): boolean => !ALIKE_ALL_ROUND.has(keyword);

/** Whether an item may stand in a room of this kind; a room of no known kind takes anything but strict items. */
export const belongsIn = (entry: CatalogEntry, kind: RoomKind): boolean =>
  !entry.rooms || entry.rooms.includes(kind) || (kind === 'other' && !entry.strict);

/**
 * Where an item is offered when it has no `rooms` of its own (those warn elsewhere; this only shapes
 * suggestions). What is in neither list is offered everywhere.
 */
const OFFERED: Readonly<Record<string, readonly RoomKind[]>> = Object.fromEntries(([
  ['living bedroom office hall', 'sofa'],
  ['living bedroom office', 'armchair recliner sidetable'],
  ['living bedroom', 'ottoman beanbag toybox'],
  ['living dining hall', 'sideboard piano'],
  ['hall bedroom dining living bath garage', 'bench'],
  ['bedroom closet hall store', 'wardrobe'],
  ['bedroom closet hall', 'dresser coatrack'],
  ['bedroom closet', 'dressingtable'],
  ['office bedroom living', 'desk'],
  ['office bedroom', 'officechair'],
  ['office store', 'filecabinet'],
  ['living dining bedroom office kitchen hall', 'chair'],
  ['dining kitchen living', 'table barcounter'],
  ['living office', 'coffeetable'],
  ['living bedroom dining', 'tv fireplace'],
  ['living office bedroom hall', 'bookshelf'],
  ['kitchen dining bedroom closet bath', 'stool'],
  ['living bedroom office dining hall', 'floorlamp rug'],
  ['living office dining hall', 'aquarium'],
  ['living garage store', 'pooltable pingpong'],
  ['living', 'swing'],
  ['hall closet bedroom garage store', 'shoerack'],
  ['bedroom closet hall bath living', 'mirror'],
  ['bedroom living store garage', 'treadmill exercisebike weightbench'],
  ['bedroom living office hall', 'prayermat'],
  ['hall store', 'stairshelves'],
  ['hall living', 'planterbox'],
  ['kitchen dining store garage', 'fridge'],
  ['kitchen store garage laundry', 'freezer'],
  ['kitchen dining living store', 'winecooler'],
  ['kitchen dining hall office store', 'watercooler'],
  ['living dining kitchen', 'wetbar'],
  ['laundry bedroom closet store', 'ironingboard'],
  ['laundry bath store', 'dryingrack'],
  ['bath laundry store garage kitchen', 'waterheater'],
  ['kitchen bath office laundry garage', 'trashbin'],
  ['bedroom living office dining kitchen hall', 'acunit'],
  ['kitchen bath laundry garage store', 'exhaust'],
] as const).flatMap(([kinds, keywords]) => keywords.split(' ').map(keyword => [keyword, kinds.split(' ') as RoomKind[]])));

/** Whether suggestions for a room of this kind include the item; a room of no known kind is offered all but strict ones. */
export const offeredIn = (entry: CatalogEntry, kind: RoomKind): boolean =>
  kind === 'other' ? !entry.strict : (entry.rooms ?? OFFERED[entry.keyword])?.includes(kind) ?? true;

/** Made for this kind of room (a toilet in a bathroom), so offered first. */
export const madeFor = (entry: CatalogEntry, kind: RoomKind): boolean => !!entry.rooms && entry.rooms.length <= 3 && entry.rooms.includes(kind);

export const CATALOG_BY_KEYWORD: ReadonlyMap<string, CatalogEntry> = new Map(CATALOG.map(entry => [entry.keyword, entry]));

/** Outdoor features on the plot. elevation: top surface height in ft (negative = sunk, like a pool). */
export interface SiteFeature {
  readonly keyword: string;
  readonly name: string;
  readonly width: number;
  readonly depth: number;
  readonly elevation: number;
  readonly color: string;
  readonly doc: string;
}

export const SITE_FEATURES: readonly SiteFeature[] = [
  { keyword: 'lawn', name: 'Lawn', width: 20, depth: 15, elevation: 0.02, color: '#cfe3bf', doc: 'Grass.' },
  { keyword: 'garden', name: 'Garden', width: 10, depth: 6, elevation: 0.3, color: '#b9d3a3', doc: 'Planting bed.' },
  { keyword: 'pool', name: 'Pool', width: 24, depth: 12, elevation: -4, color: '#9fd3ea', doc: 'Swimming pool, sunk into the ground.' },
  { keyword: 'porch', name: 'Porch', width: 12, depth: 6, elevation: 0.5, color: '#e4d3bb', doc: 'Covered entry platform.' },
  { keyword: 'patio', name: 'Patio', width: 14, depth: 10, elevation: 0.25, color: '#e6e2da', doc: 'Paved outdoor area.' },
  { keyword: 'deck', name: 'Deck', width: 14, depth: 10, elevation: 1, color: '#d9bf9a', doc: 'Raised wooden deck.' },
  { keyword: 'driveway', name: 'Driveway', width: 10, depth: 20, elevation: 0.05, color: '#dcdad5', doc: 'Driveway.' },
  { keyword: 'parking', name: 'Parking', width: 10, depth: 18, elevation: 0.05, color: '#cfcdc8', doc: 'Parking bay.' },
  { keyword: 'path', name: 'Path', width: 4, depth: 12, elevation: 0.05, color: '#e3ddd1', doc: 'Walkway.' },
  { keyword: 'steps', name: 'Steps', width: 6, depth: 3, elevation: 0.5, color: '#d8d3c8', doc: 'Entrance steps up to a door or porch.' },
  { keyword: 'tree', name: 'Tree', width: 10, depth: 10, elevation: 18, color: '#6f9a5a', doc: 'A tree; its size is the canopy.' },
  { keyword: 'shrub', name: 'Shrub', width: 3, depth: 3, elevation: 3, color: '#7fa66a', doc: 'A shrub.' },
  { keyword: 'hedge', name: 'Hedge', width: 12, depth: 2, elevation: 4, color: '#5f8a4f', doc: 'A hedge row.' },
  { keyword: 'planterwall', name: 'Planter wall', width: 8, depth: 1.6, elevation: 1.8, color: '#5a5c60', doc: 'A low raised bed along a path or facade, planted.' },
  { keyword: 'pot', name: 'Planter', width: 2, depth: 2, elevation: 2.5, color: '#c98d6b', doc: 'A planter pot with a plant.' },
  { keyword: 'lounger', name: 'Lounger', width: 2.5, depth: 6.5, elevation: 1.2, color: '#ece7dc', doc: 'A sun lounger.' },
  { keyword: 'seat', name: 'Outdoor chair', width: 2.5, depth: 2.5, elevation: 2.8, color: '#e3dccd', doc: 'An outdoor chair.' },
  { keyword: 'patiotable', name: 'Outdoor table', width: 4, depth: 4, elevation: 2.4, color: '#c9b18e', doc: 'An outdoor dining table with its chairs.' },
  { keyword: 'umbrella', name: 'Umbrella', width: 8, depth: 8, elevation: 8, color: '#efe2c8', doc: 'A shade umbrella; its size is the canopy.' },
  { keyword: 'shade', name: 'Shade sail', width: 14, depth: 10, elevation: 9, color: '#f1ead9', doc: 'A shade sail on four posts.' },
  { keyword: 'pergola', name: 'Pergola', width: 12, depth: 12, elevation: 9, color: '#b58a5c', doc: 'A pergola: posts and open beams.' },
  { keyword: 'bollard', name: 'Bollard light', width: 1, depth: 1, elevation: 3, color: '#3a3c40', doc: 'A garden light on a short post, lit in the evening.' },
  { keyword: 'firepit', name: 'Fire pit', width: 4, depth: 4, elevation: 1, color: '#8f8c89', doc: 'A fire pit.' },
  { keyword: 'watertank', name: 'UG water tank', width: 8, depth: 6, elevation: 0.15, color: '#cfe0ea', doc: 'Underground water tank: only its cover shows. It may lie under a driveway or patio.' },
  { keyword: 'septictank', name: 'Septic tank', width: 8, depth: 4, elevation: 0.15, color: '#d9d2c4', doc: 'Underground septic tank with inspection covers.' },
  { keyword: 'manhole', name: 'Manhole', width: 2, depth: 2, elevation: 0.08, color: '#9a9ca0', doc: 'Inspection chamber on a drain.' },
  { keyword: 'gullytrap', name: 'Gully trap', width: 1.5, depth: 1.5, elevation: 0.08, color: '#8d9196', doc: 'Gully trap: where waste water enters the outside drain.' },
  { keyword: 'borewell', name: 'Borewell', width: 1.5, depth: 1.5, elevation: 1, color: '#6b6e73', doc: 'Borewell head with its pipe.' },
  { keyword: 'standtank', name: 'Tank on a stand', width: 5, depth: 5, elevation: 14, color: '#2f3133', doc: 'A water tank raised on a steel stand.' },
  { keyword: 'generator', name: 'Generator', width: 6, depth: 3, elevation: 4, color: '#7b8f62', doc: 'Standby generator.' },
  { keyword: 'condenser', name: 'AC outdoor unit', width: 3, depth: 1.2, elevation: 2.5, color: '#e4e6e8', doc: 'Air conditioner outdoor unit.' },
];

/** Below ground: only a cover shows, and other things may lie over them. */
export const BURIED_FEATURES: ReadonlySet<string> = new Set(['watertank', 'septictank', 'manhole', 'gullytrap']);

/** Features that stand on another one (a tree on the lawn, a lounger on the patio), placed relative to it. */
export const ON_FEATURES: readonly string[] = ['watertank', 'septictank', 'manhole', 'gullytrap', 'borewell', 'generator', 'tree', 'shrub', 'hedge', 'pot', 'planterwall', 'bollard', 'lounger', 'seat', 'patiotable', 'umbrella', 'shade', 'pergola', 'firepit'];
/** Features that take them. */
export const FEATURE_HOSTS: ReadonlySet<string> = new Set(['lawn', 'garden', 'patio', 'porch', 'deck', 'driveway', 'parking']);

/** Finish materials. surfaces: where a material may go; pattern: how the 2D plan draws it. */
export type Surface = 'floor' | 'wall' | 'ceiling' | 'cladding' | 'ground' | 'roof';
export type MaterialPattern = 'planks' | 'tiles' | 'large-tiles' | 'speckle' | 'bricks' | 'plain';

export interface Material {
  readonly keyword: string;
  readonly name: string;
  readonly surfaces: readonly Surface[];
  readonly color: string;
  readonly pattern: MaterialPattern;
  /** Takes standing water: fit for a wet room's floor or a shower wall. */
  readonly waterproof?: true;
}

export const MATERIALS: readonly Material[] = [
  { keyword: 'wood', name: 'Wood', surfaces: ['floor', 'wall', 'ceiling', 'cladding'], color: '#c9a77c', pattern: 'planks' },
  { keyword: 'oak', name: 'Oak', surfaces: ['floor', 'wall', 'ceiling'], color: '#d6b98f', pattern: 'planks' },
  { keyword: 'walnut', name: 'Walnut', surfaces: ['floor', 'wall', 'ceiling'], color: '#7a5233', pattern: 'planks' },
  { keyword: 'laminate', name: 'Laminate', surfaces: ['floor'], color: '#cfb08a', pattern: 'planks' },
  { keyword: 'vinyl', name: 'Vinyl', surfaces: ['floor'], color: '#c4bcae', pattern: 'planks', waterproof: true },
  { keyword: 'tile', name: 'Ceramic tile', surfaces: ['floor', 'wall'], color: '#c9d0d6', pattern: 'tiles', waterproof: true },
  { keyword: 'porcelain', name: 'Porcelain tile', surfaces: ['floor', 'wall'], color: '#e4e1da', pattern: 'large-tiles', waterproof: true },
  { keyword: 'marble', name: 'Marble', surfaces: ['floor', 'wall'], color: '#ece8e1', pattern: 'speckle', waterproof: true },
  { keyword: 'granite', name: 'Granite', surfaces: ['floor', 'wall'], color: '#8f8c89', pattern: 'speckle', waterproof: true },
  { keyword: 'terrazzo', name: 'Terrazzo', surfaces: ['floor'], color: '#ddd5ca', pattern: 'speckle', waterproof: true },
  { keyword: 'carpet', name: 'Carpet', surfaces: ['floor'], color: '#d8d0c2', pattern: 'plain' },
  { keyword: 'concrete', name: 'Concrete', surfaces: ['floor', 'wall', 'ceiling', 'cladding', 'ground', 'roof'], color: '#b5b3ad', pattern: 'plain', waterproof: true },
  { keyword: 'stone', name: 'Stone', surfaces: ['floor', 'wall', 'cladding', 'ground'], color: '#cfc8bb', pattern: 'large-tiles', waterproof: true },
  { keyword: 'deck', name: 'Deck boards', surfaces: ['floor'], color: '#a98560', pattern: 'planks' },
  { keyword: 'paint', name: 'Paint', surfaces: ['wall', 'ceiling'], color: '#f3f1ed', pattern: 'plain' },
  { keyword: 'plaster', name: 'Plaster', surfaces: ['wall', 'ceiling', 'cladding'], color: '#ebe6dc', pattern: 'plain' },
  { keyword: 'wallpaper', name: 'Wallpaper', surfaces: ['wall'], color: '#e3d3bd', pattern: 'plain' },
  { keyword: 'brick', name: 'Brick', surfaces: ['wall', 'cladding'], color: '#b5563c', pattern: 'bricks' },
  { keyword: 'glass', name: 'Glass', surfaces: ['wall', 'cladding'], color: '#bfd9e6', pattern: 'plain' },
  { keyword: 'metal', name: 'Metal panel', surfaces: ['cladding', 'roof'], color: '#9aa0a6', pattern: 'plain' },
  { keyword: 'gypsum', name: 'Gypsum board', surfaces: ['ceiling'], color: '#f6f4f0', pattern: 'plain' },
  { keyword: 'cove', name: 'Cove-lit false ceiling', surfaces: ['ceiling'], color: '#f8f3ea', pattern: 'plain' },
  { keyword: 'shingle', name: 'Asphalt shingles', surfaces: ['roof'], color: '#5a5f66', pattern: 'tiles' },
  { keyword: 'clay', name: 'Clay tiles', surfaces: ['roof'], color: '#b5653f', pattern: 'tiles' },
  { keyword: 'slate', name: 'Slate', surfaces: ['roof'], color: '#4c535c', pattern: 'tiles' },
  { keyword: 'grass', name: 'Grass', surfaces: ['ground', 'roof'], color: '#b9d6a3', pattern: 'plain' },
  { keyword: 'chips', name: 'Gravel chips', surfaces: ['ground'], color: '#ddd3bf', pattern: 'speckle' },
  { keyword: 'gravel', name: 'Gravel', surfaces: ['ground'], color: '#c9c2b4', pattern: 'speckle' },
  { keyword: 'pavers', name: 'Pavers', surfaces: ['ground'], color: '#d4c6ae', pattern: 'tiles' },
  { keyword: 'soil', name: 'Soil', surfaces: ['ground'], color: '#a3825f', pattern: 'plain' },
];

/** Named paint colours; any colour also works as hex, quoted when it starts with # ("#8fa89b") or bare (8fa89b). */
export const PAINT_COLORS: Readonly<Record<string, string>> = {
  white: '#f5f3ee', ivory: '#f3ecdc', cream: '#efe3c8', beige: '#ddcdb0', greige: '#c9c0b1', grey: '#a9aaa8', charcoal: '#4a4c4f', black: '#26272a',
  sage: '#a9b8a0', olive: '#7d8158', teal: '#3f7a78', navy: '#2d3e5a', sky: '#bcd3e3', blush: '#e8c8c0', terracotta: '#c0704e', mustard: '#d1a43c',
};
/** Door leaves and window frames. */
export const DOOR_MATERIALS = ['wood', 'oak', 'walnut', 'white', 'black', 'metal', 'glass'] as const;
export const WINDOW_FRAMES = ['white', 'black', 'wood', 'aluminium', 'bronze'] as const;
export const FRAME_COLORS: Readonly<Record<string, string>> = {
  wood: '#b58a5c', oak: '#d6b98f', walnut: '#6e4f33', white: '#f2f0ea', black: '#26272a', metal: '#6d7176', aluminium: '#b9bdc1', bronze: '#6b5440', glass: '#bfd9e6',
};

export const MATERIAL_BY_KEYWORD: ReadonlyMap<string, Material> = new Map(MATERIALS.map(material => [material.keyword, material]));
export const materialsFor = (surface: Surface): string[] => MATERIALS.filter(m => m.surfaces.includes(surface)).map(m => m.keyword);
