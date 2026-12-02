/**
 * Checks a laid-out plan against its rules (`ruleLanguage.ts`). Each relation is a measurement written here; a
 * rule only combines them. Faults become warnings or errors on the element's line; preferences are scored.
 */
import { hasFront as HAS_FRONT, isRoomSubkind, KIND_NAME, kindIs, MATERIAL_BY_KEYWORD, materialsFor, ROOM_KINDS, type RoomKind, type Surface } from './catalog.ts';
import { spaceAcross } from './adjacency.ts';
import { blocksDoor } from './clearance.ts';
import type { FloorLayout, PlacedItem, PlacedOpening, PlacedSpace, Rect } from './layout.ts';
import type { Diagnostic, FloorplanDocument, Point, Side } from './model.ts';
import { ITEM_KEYWORDS, RELATION_WORDS, type Condition, type FloorScope, type ItemMatch, type Rule, type SideWord, type SpaceMatch } from './ruleLanguage.ts';
import { DOOR_ZONE } from './rules.ts';
import { formatDimension, parseLength } from './units.ts';

type Element =
  | { readonly type: 'room'; readonly floor: number; readonly index: number }
  | { readonly type: 'item'; readonly floor: number; readonly index: number }
  /** A door or window, seen from one of the spaces it joins (`from`): its front looks away from that space. */
  | { readonly type: 'door' | 'window'; readonly floor: number; readonly index: number; readonly from: number }
  | { readonly type: 'stair'; readonly floor: number; readonly index: number }
  /** The finishes of a space: its floor, walls and ceiling. */
  | { readonly type: 'finish'; readonly floor: number; readonly index: number }
  | { readonly type: 'floor'; readonly floor: number }
  | { readonly type: 'building'; readonly building: number };

/** What a relation found: whether it holds, the things it holds through (ids, for `ok`; `about` names each when it has targets). */
interface Finding { readonly holds: boolean; readonly targets: readonly string[]; readonly about: readonly string[] }
interface Passage { readonly opening: number; readonly from: number; readonly to: number | null; readonly across: Place }

interface Relation {
  readonly subjects: readonly Element['type'][];
  /** "opens into", for a message: "Kitchen" opens into a bath. */
  readonly phrase: string;
  /** Why these words do not fit, or null. */
  readonly words: (words: readonly string[]) => string | null;
  /** Takes a side: `back against wall`, `front faces any 2ft`. */
  readonly sided?: boolean;
  readonly measure: (world: World, element: Element, words: readonly string[], side: SideWord | null) => Finding;
}

/** Private rooms: what `room` means after a relation. */
export const PRIVATE_ROOM_KINDS: readonly RoomKind[] = ['bedroom', 'bath', 'closet'];
export const SHARED_ROOM_KINDS: readonly RoomKind[] = ['hall', 'living', 'dining'];
export const WET_ROOM_KINDS: readonly RoomKind[] = ['bath', 'kitchen', 'laundry'];
const SPACE_WORDS = ['any', 'room', 'shared', 'wet', 'open', 'outdoors', 'stair', 'balcony'];
/** Where a passage or a stair end leads: a space, open floor (no room drawn there), the outdoors, or a wall. */
type Place = PlacedSpace | 'open' | 'outdoors' | 'wall';
const SIDES: readonly Side[] = ['n', 'e', 's', 'w'];
const OPPOSITE: Readonly<Record<Side, Side>> = { n: 's', s: 'n', e: 'w', w: 'e' };
const SIDE_WORD: Readonly<Record<Side, string>> = { n: 'north', e: 'east', s: 'south', w: 'west' };
/** An item's own side (n is its back, s its front) turned to the floor. */
const turned = (local: Side, rotation: number): Side => SIDES[(SIDES.indexOf(local) + rotation / 90) % 4] as Side;

const isKindWord = (word: string): boolean => word !== 'other' && isRoomSubkind(word);
const isSpaceWord = (word: string): boolean => SPACE_WORDS.includes(word) || isKindWord(word);

function placeMatches(word: string, place: Place): boolean {
  if (word === 'any') return place !== 'wall';
  if (word === 'outdoors') return place === 'outdoors';
  if (place === 'open') return word === 'open' || word === 'shared';
  if (word === 'open' || place === 'wall' || place === 'outdoors') return false;
  if (word === 'stair' || word === 'balcony') return place.space.kind === word;
  if (place.space.kind !== 'room') return false;
  const kind = place.space.roomKind;
  if (word === 'room') return PRIVATE_ROOM_KINDS.includes(kind);
  if (word === 'shared') return SHARED_ROOM_KINDS.includes(kind);
  if (word === 'wet') return WET_ROOM_KINDS.includes(kind);
  return kindIs(place.space.subkind, word);
}
const placeName = (place: Place): string => (place === 'wall' ? 'a wall' : place === 'outdoors' ? 'the outdoors' : place === 'open' ? 'open floor' : `"${place.space.label}"`);

function overlaps(a: Rect, b: Rect, margin = 0.05): boolean {
  return a.x < b.x + b.width - margin && b.x < a.x + a.width - margin && a.y < b.y + b.height - margin && b.y < a.y + a.height - margin;
}
const between = (value: number, from: number, to: number): boolean => value >= from - 0.01 && value <= to + 0.01;
const contains = (rect: Rect, [x, y]: Point): boolean => x > rect.x && x < rect.x + rect.width && y > rect.y && y < rect.y + rect.height;

class World {
  private readonly passageCache = new Map<number, Passage[]>();
  readonly document: FloorplanDocument;
  readonly floors: readonly FloorLayout[];
  constructor(document: FloorplanDocument, floors: readonly FloorLayout[]) {
    this.document = document;
    this.floors = floors;
  }

  layout(floor: number): FloorLayout {
    const found = this.floors[floor];
    if (!found) throw new Error(`No floor ${floor}`);
    return found;
  }
  /** Doors and open walls of a floor, each joining its room to what is across. */
  passages(floor: number): Passage[] {
    const cached = this.passageCache.get(floor);
    if (cached) return cached;
    const layout = this.layout(floor);
    const found = layout.openings.flatMap((placed, opening) => (placed.opening.type === 'door' || placed.opening.type === 'open'
      ? [{ opening, from: placed.spaceIndex, to: spaceAcross(placed, layout.spaces), across: this.beyond(floor, placed) }] : []));
    this.passageCache.set(floor, found);
    return found;
  }
  /** The floor above in the same building, or null. */
  above(floor: number): number | null {
    const here = this.layout(floor).floor;
    const index = this.floors.findIndex(each => each.floor.building === here.building && each.floor.level === here.level + 1);
    return index < 0 ? null : index;
  }
  /** The space at a point of a floor (floor coordinates): a room, open floor, or a wall when neither is. */
  placeAt(floor: number, point: Point, through?: PlacedOpening): Place {
    const layout = this.layout(floor);
    if (through) { const across = spaceAcross(through, layout.spaces); return across === null ? this.beyond(floor, through) : layout.spaces[across] ?? 'wall'; }
    const candidates = layout.spaces.filter(placed => placed.space.kind !== 'void' && contains(placed, point));
    candidates.sort((a, b) => a.width * a.height - b.width * b.height);
    return candidates[0] ?? (layout.openAreas.some(area => contains(area, point)) ? 'open' : 'wall');
  }
  /** What lies past an opening with no room across: open floor, or the outdoors. */
  beyond(floor: number, placed: PlacedOpening): Place {
    const { band } = placed, middle = (placed.start + placed.end) / 2, out = band.outerFace - band.inward * 0.5;
    const point: Point = band.horizontal ? [middle, out] : [out, middle];
    return this.layout(floor).openAreas.some(area => contains(area, point)) ? 'open' : 'outdoors';
  }
  /** Where each end of a stair leads: past its bottom on its floor, past its top on the floor above. */
  stairEnds(floor: number, stairIndex: number): { end: 'bottom' | 'top'; place: Place }[] {
    const layout = this.layout(floor), stair = layout.stairs[stairIndex];
    const space = stair ? layout.spaces[stair.spaceIndex] : undefined;
    if (!stair || !space) throw new Error(`No stair ${stairIndex} on floor ${floor}`);
    const path = stair.plan.path;
    const first = path[0], second = path[1], last = path[path.length - 1], before = path[path.length - 2];
    if (!first || !second || !last || !before) return [];
    // Walks from an end of the flight away from it, out of the stair's space, and one foot on.
    const leave = (from: Point, toward: Point): { point: Point; side: Side } => {
      const length = Math.hypot(toward[0] - from[0], toward[1] - from[1]) || 1;
      const step: Point = [(toward[0] - from[0]) / length, (toward[1] - from[1]) / length];
      let point: Point = from;
      for (let walked = 0; walked < 200 && contains(space, point); walked += 0.25) point = [from[0] + step[0] * walked, from[1] + step[1] * walked];
      const side: Side = Math.abs(step[0]) > Math.abs(step[1]) ? (step[0] > 0 ? 'e' : 'w') : step[1] > 0 ? 's' : 'n';
      return { point: [point[0] + step[0], point[1] + step[1]], side };
    };
    const bottom = leave(first, [2 * first[0] - second[0], 2 * first[1] - second[1]]);
    // A door or open wall of the stair where the flight ends leads where it leads, the outdoors too.
    const through = layout.openings.find(opening => opening.spaceIndex === stair.spaceIndex && (opening.opening.type === 'door' || opening.opening.type === 'open')
      && opening.band.side === bottom.side && between(bottom.side === 'n' || bottom.side === 's' ? bottom.point[0] : bottom.point[1], opening.start, opening.end));
    const ends: { end: 'bottom' | 'top'; place: Place }[] = [{ end: 'bottom', place: this.placeAt(floor, bottom.point, through) }];
    const upper = this.above(floor);
    if (upper !== null) {
      const top = leave(last, [2 * last[0] - before[0], 2 * last[1] - before[1]]);
      const here = layout.floor.at, there = this.layout(upper).floor.at;
      const above = this.layout(upper).floor;
      const onUpper = ([x, y]: Point): Point => [x + here.x - there.x, y + here.y - there.y];
      const outside = ([x, y]: Point): boolean => x < 0 || y < 0 || x > above.width || y > above.depth;
      // A flight that ends past the edge of the floor above comes out in the open: a car ramp up to the street.
      ends.push({ end: 'top', place: outside(onUpper(last)) ? 'outdoors' : this.placeAt(upper, onUpper(top.point)) });
    }
    return ends;
  }

  item(element: Element): PlacedItem {
    if (element.type !== 'item') throw new Error('not an item');
    const found = this.layout(element.floor).items[element.index];
    if (!found) throw new Error(`No item ${element.index}`);
    return found;
  }
  room(element: Element): PlacedSpace {
    if (element.type !== 'room' && element.type !== 'finish') throw new Error('not a room or its finish');
    const found = this.layout(element.floor).spaces[element.index];
    if (!found) throw new Error(`No room ${element.index}`);
    return found;
  }
  opening(element: Element): PlacedOpening {
    if (element.type !== 'door' && element.type !== 'window') throw new Error('not an opening');
    const found = this.layout(element.floor).openings[element.index];
    if (!found) throw new Error(`No door ${element.index}`);
    return found;
  }
  name(element: Element): string {
    switch (element.type) {
      case 'room': return `"${this.room(element).space.label}"`;
      case 'finish': return `The finish of "${this.room(element).space.label}"`;
      case 'item': return `"${this.item(element).item.label}"`;
      case 'door': case 'window': { const placed = this.opening(element); return `The ${element.type} on the ${SIDE_WORD[placed.band.side]} wall of "${this.layout(element.floor).spaces[placed.spaceIndex]?.space.label ?? ''}"`; }
      case 'stair': { const layout = this.layout(element.floor); return `"${layout.spaces[layout.stairs[element.index]?.spaceIndex ?? -1]?.space.label ?? 'Stair'}"`; }
      case 'floor': return `"${this.layout(element.floor).floor.label}"`;
      case 'building': return `"${this.document.buildings[element.building]?.label ?? 'Building'}"`;
    }
  }
  line(element: Element): number {
    switch (element.type) {
      case 'room': case 'finish': return this.room(element).space.line;
      case 'item': return this.item(element).item.line;
      case 'door': case 'window': return this.opening(element).opening.line;
      case 'stair': { const layout = this.layout(element.floor); return layout.spaces[layout.stairs[element.index]?.spaceIndex ?? -1]?.space.line ?? layout.floor.line; }
      case 'floor': return this.layout(element.floor).floor.line;
      case 'building': return this.document.buildings[element.building]?.line ?? 0;
    }
  }
}

/** Words a finish relation takes: materials of that surface, waterproof, or any (finished at all). */
const FINISH_GROUPS = ['any', 'waterproof'];
/** The materials written on a space's surface: the floor's finish and its flooring zones, each wall finish, the ceiling. Unwritten is unfinished. */
function surfaceMaterials(placed: PlacedSpace, surface: Surface): string[] {
  const space = placed.space;
  if (surface === 'floor') return [...(space.finish ? [space.finish] : []), ...space.flooring.map(zone => zone.material)];
  if (surface === 'wall') return space.wallFinishes.map(finish => finish.material);
  return space.ceiling ? [space.ceiling.material] : [];
}
const materialMatches = (material: string, word: string): boolean => word === 'any' || word === material || (word === 'waterproof' && MATERIAL_BY_KEYWORD.get(material)?.waterproof === true);
/** `floor tile stone`, `walls paint`, `ceiling any`: one of the space's materials on that surface is one of the words. */
function finished(surface: Surface): Relation {
  const name = surface === 'wall' ? 'walls' : surface, allowed = materialsFor(surface);
  return {
    subjects: ['finish'], phrase: surface === 'wall' ? 'has walls of' : `has a ${surface} of`,
    words: words => {
      if (!words.length) return `name the materials: ${allowed.slice(0, 6).join(', ')}…, waterproof or any`;
      const wrong = words.find(word => !FINISH_GROUPS.includes(word) && !allowed.includes(word));
      return wrong ? `"${wrong}" is not a ${surface} material: ${allowed.join(', ')}, waterproof or any` : null;
    },
    measure(world, element, words) {
      if (element.type !== 'finish') throw new Error(`${name} measures finishes`);
      const materials = surfaceMaterials(world.room(element), surface);
      const found = [...new Set(materials.filter(material => words.some(word => materialMatches(material, word))))];
      return { holds: found.length > 0, targets: [], about: materials.length ? [`${name} ${[...new Set(materials)].join(', ')}`] : [`no ${surface} finish written`] };
    },
  };
}

/** A room, item, door or stair: where it is. */
function spot(element: Element): { floor: number; index: number } {
  if (element.type === 'floor' || element.type === 'building') throw new Error(`A ${element.type} has no place on a floor`);
  return element;
}

const key = (element: Element): string => (element.type === 'building' ? `b${element.building}` : element.type === 'floor' ? `f${element.floor}`
  : `${element.type[0]}${element.floor}:${element.index}${element.type === 'door' || element.type === 'window' ? `@${element.from}` : ''}`);

const lengthWord = (word: string | undefined): number | null => (word ? parseLength(word, 'ft')?.value ?? null : null);
const needSpaces = (words: readonly string[]): string | null =>
  !words.length ? 'name the spaces: a room kind, room, shared, wet, stair, outdoors or any' : words.find(word => !isSpaceWord(word)) ? `"${words.find(word => !isSpaceWord(word)) ?? ''}" is not a space: write a room kind, room, shared, wet, stair, outdoors or any` : null;

/** The item's back (its `against` wall) and front, on the floor. */
const backOf = (placed: PlacedItem): Side => turned('n', placed.rotation);
/** Turning left from facing one way: facing south, your left is east. */
const LEFT_OF: Readonly<Record<Side, Side>> = { s: 'e', e: 'n', n: 'w', w: 's' };
/** How close `against` is: a gap under this is touching. */
const AGAINST = 0.5;

/** What `faces` and `against` look for: anything, a wall, an opening, a stair, an item, furniture or a fixture, or a space. */
const LOOK_WORDS = ['any', 'wall', 'door', 'window', 'glass', 'stair', 'furniture', 'fixture'];
const isLookWord = (word: string): boolean => LOOK_WORDS.includes(word) || ITEM_KEYWORDS.has(word) || isSpaceWord(word);
function targetProblem(words: readonly string[], reach: boolean, relation: string): string | null {
  const targets = words.filter(word => !reach || lengthWord(word) === null);
  if (!targets.length) return `${relation} takes what is there: any, wall, door, window, stair, furniture, fixture, an item (sofa…) or a space (outdoors, bath…)${reach ? ', then how far: faces any 2ft' : ''}`;
  const wrong = targets.find(word => !isLookWord(word));
  if (wrong) return `"${wrong}" is not something to face: any, wall, door, window, stair, furniture, fixture, an item or a space`;
  if (words.length - targets.length > 1 || (reach && lengthWord(words[words.length - 1]) === null && targets.length !== words.length)) return `${relation} takes one distance, last: faces any 2ft`;
  return null;
}
const reachOf = (words: readonly string[]): number | null => {
  const length = words.find(word => lengthWord(word) !== null);
  return length === undefined ? null : lengthWord(length);
};
const itemIs = (item: PlacedItem, word: string): boolean => word === item.item.entry.keyword || (word === 'furniture' && item.item.entry.layer === 'furniture')
  || (word === 'fixture' && item.item.entry.layer !== 'furniture');

/** One side of an element: the strip of floor out from it, the space that strip starts in, and the floor side it looks to. */
interface Look { readonly strip: Rect; readonly room: PlacedSpace | null; readonly place: Place; readonly toward: Side; readonly gap: number | null }

/** A strip `depth` deep off one side of a rectangle. */
function stripOff(rect: Rect, toward: Side, depth: number): Rect {
  if (toward === 'n') return { x: rect.x, y: rect.y - depth, width: rect.width, height: depth };
  if (toward === 's') return { x: rect.x, y: rect.y + rect.height, width: rect.width, height: depth };
  if (toward === 'e') return { x: rect.x + rect.width, y: rect.y, width: depth, height: rect.height };
  return { x: rect.x - depth, y: rect.y, width: depth, height: rect.height };
}
/** How far a rectangle's side is from the wall of the room it stands in. */
function gapToWall(rect: Rect, toward: Side, clear: Rect): number {
  if (toward === 'n') return rect.y - clear.y;
  if (toward === 's') return clear.y + clear.height - (rect.y + rect.height);
  if (toward === 'w') return rect.x - clear.x;
  return clear.x + clear.width - (rect.x + rect.width);
}

/** The sides a side word names, as looks out from the element; reach null: up to the wall (items) or just past (openings). */
function looksOf(world: World, element: Element, side: SideWord, reach: number | null): Look[] {
  const on = spot(element), layout = world.layout(on.floor);
  if (element.type === 'item') {
    const placed = world.item(element), room = layout.spaces[placed.spaceIndex] ?? null;
    const front = OPPOSITE[backOf(placed)], left = LEFT_OF[front];
    const sides: Side[] = side === 'front' ? [front] : side === 'back' ? [OPPOSITE[front]] : side === 'left' ? [left] : side === 'right' ? [OPPOSITE[left]]
      : side === 'sides' ? [left, OPPOSITE[left]] : SIDES.slice();
    return sides.map(toward => {
      const gap = room ? gapToWall(placed.rect, toward, room.clear) : null;
      return { strip: stripOff(placed.rect, toward, reach ?? Math.max(0, gap ?? 0) + AGAINST), room, place: room ?? 'open', toward, gap };
    });
  }
  if (element.type !== 'door' && element.type !== 'window') throw new Error(`A ${element.type} has no sides`);
  const placed = world.opening(element), band = placed.band;
  const across = spaceAcross(placed, layout.spaces);
  const seenFromOwn = element.from === placed.spaceIndex;
  const awayFromOwn: Side = band.side;
  const own = layout.spaces[placed.spaceIndex] ?? null, other = across === null ? null : layout.spaces[across] ?? null;
  const outerPlace: Place = other ?? world.beyond(on.floor, placed);
  const span: Rect = band.horizontal ? { x: placed.start, y: Math.min(band.innerFace, band.outerFace), width: placed.end - placed.start, height: Math.abs(band.outerFace - band.innerFace) }
    : { x: Math.min(band.innerFace, band.outerFace), y: placed.start, width: Math.abs(band.outerFace - band.innerFace), height: placed.end - placed.start };
  // The opening's own room lies inward of the wall; `awayFromOwn` is the wall's side of that room.
  const outward: Look = { strip: stripOff(span, awayFromOwn, reach ?? 1), room: other, place: outerPlace, toward: awayFromOwn, gap: null };
  const inward: Look = { strip: stripOff(span, OPPOSITE[awayFromOwn], reach ?? 1), room: own, place: own ?? 'open', toward: OPPOSITE[awayFromOwn], gap: null };
  const [front, back] = seenFromOwn ? [outward, inward] : [inward, outward];
  return side === 'front' ? [front] : side === 'back' ? [back] : [front, back];
}

/** Whether something named is on a side within reach: the finding holds when any looked-at side has one. */
function looking(world: World, element: Element, side: SideWord, words: readonly string[], reach: number | null): Finding {
  const on = spot(element), layout = world.layout(on.floor), units = world.document.units;
  const self = element.type === 'item' ? world.item(element) : null;
  const about: string[] = [];
  let holds = false;
  for (const look of looksOf(world, element, side, reach)) {
    const found: string[] = [];
    const items = layout.items.filter(other => other !== self && overlaps(look.strip, other.rect));
    for (const item of items) if (words.some(word => word === 'any' || itemIs(item, word))) found.push(`"${item.item.label}"`);
    // A wall: the strip runs past the clear floor of the space it starts in.
    const room = look.room;
    const wallHit = room !== null && !insideRect(look.strip, room.clear);
    if (wallHit && words.some(word => word === 'any' || word === 'wall')) found.push('a wall');
    for (const type of ['door', 'window', 'glass'] as const) {
      if (!words.includes(type) || !room) continue;
      const along = look.toward === 'n' || look.toward === 's';
      const from = along ? look.strip.x : look.strip.y, to = from + (along ? look.strip.width : look.strip.height);
      const index = layout.spaces.indexOf(room);
      if (wallHit && layout.openings.some(opening => opening.spaceIndex === index && opening.band.side === look.toward && opening.opening.type === type && opening.start < to && opening.end > from)) found.push(`a ${type}`);
    }
    const stairs = layout.spaces.filter(space => space.space.kind === 'stair' && space !== room && overlaps(look.strip, space));
    if (stairs.length && words.some(word => word === 'any' || word === 'stair')) found.push(...stairs.map(space => `"${space.space.label}"`));
    if (element.type !== 'item' && words.some(word => isSpaceWord(word) && word !== 'any' && word !== 'stair' && placeMatches(word, look.place))) found.push(placeName(look.place));
    if (found.length) holds = true;
    about.push(...found.map(what => (side === 'around' || side === 'sides' ? `${sideName(side, look)}: ${what}` : what)));
    if (!found.length && words.includes('wall') && look.gap !== null && look.gap >= AGAINST) about.push(`its ${sideName(side, look)} is ${formatDimension(Math.max(0, look.gap), units)} off the ${SIDE_WORD[look.toward]} wall`);
  }
  return { holds, targets: [], about: [...new Set(about)] };
}
const sideName = (side: SideWord, look: Look): string => (side === 'around' || side === 'sides' ? `${SIDE_WORD[look.toward]} side` : side);
const insideRect = (inner: Rect, outer: Rect): boolean => inner.x >= outer.x - 0.05 && inner.y >= outer.y - 0.05 && inner.x + inner.width <= outer.x + outer.width + 0.05 && inner.y + inner.height <= outer.y + outer.height + 0.05;

const RELATIONS: Readonly<Record<string, Relation>> = {
  'open-in': {
    subjects: ['room', 'door', 'stair'], phrase: 'opens into', words: needSpaces,
    measure(world, element, words) {
      const on = spot(element);
      if (element.type === 'stair') {
        const ends = world.stairEnds(on.floor, on.index);
        const missing = ends.filter(end => !words.some(word => placeMatches(word, end.place)));
        return { holds: ends.length > 0 && !missing.length, targets: [], about: (missing.length ? missing : ends).map(end => `its ${end.end} opens into ${placeName(end.place)}`) };
      }
      const passages = world.passages(on.floor);
      const layout = world.layout(on.floor);
      const place = (passage: Passage, index: number | null): Place => (index === null ? passage.across : layout.spaces[index] ?? passage.across);
      const across = element.type === 'door'
        ? passages.filter(passage => passage.opening === on.index).flatMap(passage => [{ passage, other: place(passage, passage.from) }, { passage, other: place(passage, passage.to) }])
        : passages.filter(passage => passage.from === on.index || passage.to === on.index).map(passage => ({ passage, other: place(passage, passage.from === on.index ? passage.to : passage.from) }));
      const matched = across.filter(({ other }) => words.some(word => placeMatches(word, other)));
      return { holds: matched.length > 0, targets: matched.map(({ passage }) => `p${on.floor}:${passage.opening}`), about: matched.map(({ other }) => placeName(other)) };
    },
  },
  'rises-to': {
    subjects: ['stair'], phrase: 'rises to', words: needSpaces,
    measure(world, element, words) {
      const on = spot(element);
      if (element.type !== 'stair') throw new Error('rises-to measures stairs');
      const top = world.stairEnds(on.floor, on.index).find(end => end.end === 'top');
      if (!top) return { holds: true, targets: [], about: [] };
      return { holds: words.some(word => placeMatches(word, top.place)), targets: [], about: [`its top arrives in ${placeName(top.place)}`] };
    },
  },
  'next-to': {
    subjects: ['room'], phrase: 'is next to', words: needSpaces,
    measure(world, element, words) {
      const on = spot(element);
      const room = world.room(element), layout = world.layout(on.floor);
      const touching = layout.spaces.filter((other, index) => index !== on.index && other.space.kind !== 'void' && sharedWall(room, other) >= 2);
      const matched = touching.filter(other => words.some(word => placeMatches(word, other)));
      return { holds: matched.length > 0, targets: matched.map(other => `s${on.floor}:${layout.spaces.indexOf(other)}`), about: matched.map(other => `"${other.space.label}"`) };
    },
  },
  against: {
    subjects: ['item', 'door', 'window'], sided: true, phrase: 'stands against',
    words: words => targetProblem(words, false, 'against'),
    measure: (world, element, words, side) => looking(world, element, side ?? (element.type === 'item' ? 'back' : 'front'), words, AGAINST),
  },
  faces: {
    subjects: ['item', 'door', 'window'], sided: true, phrase: 'faces',
    words: words => targetProblem(words, true, 'faces'),
    measure: (world, element, words, side) => looking(world, element, side ?? 'front', words.filter(word => lengthWord(word) === null), reachOf(words)),
  },
  blocked: {
    subjects: ['door'], phrase: 'is blocked',
    words: words => (words[0] === 'swing' && words.length === 1 ? null : 'blocked takes swing; for what stands near a door write  - back faces any 2ft6in  or  - around faces any 2ft6in'),
    measure(world, element) {
      const on = spot(element);
      const placed = world.opening(element), layout = world.layout(on.floor), band = placed.band;
      const zones: Rect[] = [];
      const strip = (face: number, toward: 1 | -1, depth: number): Rect => (band.horizontal
        ? { x: placed.start, y: toward > 0 ? face : face - depth, width: placed.end - placed.start, height: depth }
        : { x: toward > 0 ? face : face - depth, y: placed.start, width: depth, height: placed.end - placed.start });
      const depth = placed.width * DOOR_ZONE.swing[placed.opening.style];
      if (depth > 0) zones.push(placed.opening.swing === 'in' ? strip(band.innerFace, band.inward, depth) : strip(band.outerFace, band.inward > 0 ? -1 : 1, depth));
      const blocking = layout.items.filter(item => zones.some(zone => blocksDoor(item, zone)));
      return { holds: blocking.length > 0, targets: blocking.map(item => `i${on.floor}:${layout.items.indexOf(item)}`), about: blocking.map(item => `"${item.item.label}" is in the way`) };
    },
  },
  'swing-into': {
    subjects: ['door'], phrase: 'swings into', words: needSpaces,
    measure(world, element, words) {
      const on = spot(element);
      const placed = world.opening(element), layout = world.layout(on.floor), band = placed.band;
      const depth = placed.width * DOOR_ZONE.swing[placed.opening.style];
      if (depth <= 0 || placed.opening.type !== 'door') return { holds: false, targets: [], about: [] };
      const inward = placed.opening.swing === 'in' ? band.inward : (band.inward > 0 ? -1 : 1);
      const face = placed.opening.swing === 'in' ? band.innerFace : band.outerFace;
      const arc: Rect = band.horizontal
        ? { x: placed.start, y: inward > 0 ? face : face - depth, width: placed.end - placed.start, height: depth }
        : { x: inward > 0 ? face : face - depth, y: placed.start, width: depth, height: placed.end - placed.start };
      // A room under a stair sits inside the stair's rectangle; its door swings into the room, not over the steps.
      const own = layout.spaces[placed.spaceIndex];
      const hit = layout.spaces.filter(space => space !== own && space.space.kind !== 'void' && !(own && overlaps(own, space, 0.2))
        && words.some(word => placeMatches(word, space)) && overlaps(arc, space.clear, 0.2));
      return { holds: hit.length > 0, targets: [], about: hit.map(space => `"${space.space.label}"`) };
    },
  },
  has: {
    subjects: ['room', 'floor', 'building'], phrase: 'has', words: words => (words.length ? null : 'has takes an item or a space'),
    measure(world, element, words) {
      const floors = element.type === 'building' ? world.floors.flatMap((layout, index) => (layout.floor.building === element.building ? [index] : [])) : [element.floor];
      const found: string[] = [];
      for (const floor of floors) {
        const layout = world.layout(floor);
        if (element.type === 'room') {
          for (const item of layout.items) if (item.spaceIndex === element.index && words.some(word => itemIs(item, word))) found.push(`"${item.item.label}"`);
        } else {
          for (const space of layout.spaces) if (words.some(word => isSpaceWord(word) && placeMatches(word, space))) found.push(`"${space.space.label}"`);
        }
      }
      return { holds: found.length > 0, targets: [], about: found };
    },
  },
  floors: {
    subjects: ['building'], phrase: 'has floors',
    words: words => ((words[0] === 'over' || words[0] === 'under') && /^\d+$/.test(words[1] ?? '') && words.length === 2 ? null : 'floors takes over N or under N: floors over 3'),
    measure(world, element, words) {
      if (element.type !== 'building') throw new Error('floors measures buildings');
      const count = world.floors.filter(layout => layout.floor.building === element.building && layout.floor.level >= 0).length, limit = Number(words[1]);
      return { holds: words[0] === 'over' ? count > limit : count < limit, targets: [], about: [`${count} floors`] };
    },
  },
  smaller: {
    subjects: ['room'], phrase: 'is smaller than',
    words: words => (words.length === 2 && words.every(word => lengthWord(word) !== null) ? null : 'smaller takes two lengths: smaller 9ft 10ft'),
    measure(world, element, words) {
      const on = spot(element);
      const clear = world.room(element).clear, [a, b] = words.map(word => lengthWord(word) ?? 0) as [number, number];
      const short = Math.min(clear.width, clear.height), long = Math.max(clear.width, clear.height);
      const units = world.document.units;
      return { holds: short < Math.min(a, b) - 0.01 || long < Math.max(a, b) - 0.01, targets: [], about: [`${formatDimension(clear.width, units)} × ${formatDimension(clear.height, units)} inside`] };
    },
  },
  floor: finished('floor'),
  walls: finished('wall'),
  ceiling: finished('ceiling'),
  narrower: {
    subjects: ['room', 'door', 'window', 'stair'], phrase: 'is narrower than', words: words => (words.length === 1 && lengthWord(words[0]) !== null ? null : 'narrower takes a length: narrower 3ft'),
    measure(world, element, words) {
      const on = spot(element);
      const limit = lengthWord(words[0]) ?? 0, units = world.document.units;
      const width = element.type === 'door' || element.type === 'window' ? world.opening(element).width
        : element.type === 'stair' ? world.layout(on.floor).stairs[on.index]?.plan.width ?? 0
          : Math.min(world.room(element).clear.width, world.room(element).clear.height);
      return { holds: width < limit - 0.01, targets: [], about: [`${formatDimension(width, units)} wide`] };
    },
  },
};

/** The length of wall two rooms share. */
if (Object.keys(RELATIONS).join() !== RELATION_WORDS.join()) throw new Error('RELATION_WORDS in ruleLanguage.ts must list the relations in RELATIONS, in order');

/** The relations, what each is about and the space words: the editor's suggestions. */
export const RULE_VOCABULARY = {
  relations: Object.entries(RELATIONS).map(([name, relation]) => ({ name, phrase: relation.phrase, subjects: relation.subjects, sided: relation.sided === true })),
  spaces: SPACE_WORDS,
} as const;

function sharedWall(a: Rect, b: Rect): number {
  const touchX = Math.abs(a.x + a.width - b.x) < 1 || Math.abs(b.x + b.width - a.x) < 1;
  const touchY = Math.abs(a.y + a.height - b.y) < 1 || Math.abs(b.y + b.height - a.y) < 1;
  const alongY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const alongX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  return Math.max(touchX ? alongY : 0, touchY ? alongX : 0);
}

/** Why a side does not fit: a relation with no sides, a door's left, or the front of an item alike all round. */
function sideProblemOf(rule: Rule, condition: Condition, relation: Relation): string | null {
  const side = condition.side;
  if (side && !relation.sided) return `${condition.relation} has no sides: only faces and against take front, back, left, right, sides or around`;
  if (!relation.sided) return null;
  const type = rule.subject.type;
  if ((type === 'door' || type === 'window') && (side === 'left' || side === 'right' || side === 'sides')) return `a ${type} has a front (away from its space) and a back (into it): write front, back or around`;
  const keywords = rule.subject.item?.keywords;
  if (type === 'item' && keywords && side !== 'around') {
    const alike = keywords.find(keyword => !HAS_FRONT(keyword));
    if (alike) return `a ${alike} is alike on every side, so it has no ${side ?? (condition.relation === 'against' ? 'back' : 'front')}: write  - around ${condition.relation} …`;
  }
  return null;
}

/** Why a rule cannot be checked as written, or null. */
export function ruleProblem(rule: Rule): string | null {
  for (const group of rule.alternatives) {
    for (const condition of group) {
      const relation = RELATIONS[condition.relation];
      if (!relation) return `"${condition.relation}" is not a relation yet: ${Object.keys(RELATIONS).join(', ')}`;
      if (!relation.subjects.includes(rule.subject.type)) {
        if (relation.subjects.includes('finish')) return `${condition.relation} is about a finish: write it under  finish  in a space (space kind bath, then finish, then  - ${condition.relation} tile)`;
        if (rule.subject.type === 'finish') return `a finish takes floor, walls or ceiling:  - floor tile stone preferred`;
        return `${condition.relation} does not measure a ${rule.subject.type}: it takes ${relation.subjects.join(', ')}`;
      }
      const sideProblem = sideProblemOf(rule, condition, relation);
      if (sideProblem) return sideProblem;
      const wrong = relation.words(condition.words);
      if (wrong) return `${condition.relation}: ${wrong}`;
    }
  }
  return null;
}

function inScope(world: World, floor: number, scope: FloorScope | null): boolean {
  if (!scope) return true;
  const here = world.layout(floor).floor;
  if (scope.kind === 'named') return here.label.toLowerCase() === scope.name.toLowerCase();
  if (scope.kind === 'ground') return here.level === 0;
  if (scope.kind === 'upper') return here.level > 0;
  if (scope.kind === 'basement') return here.level < 0;
  return here.level === Math.max(...world.floors.filter(each => each.floor.building === here.building).map(each => each.floor.level));
}

/** A space a rule names: by its name, or a room or balcony of one of the kinds. */
function spaceFits(space: PlacedSpace | undefined, match: SpaceMatch): boolean {
  if (!space) return false;
  if (match.name !== null) return space.space.statement.label?.toLowerCase() === match.name.toLowerCase();
  if (space.space.kind !== 'room' && space.space.kind !== 'balcony') return false;
  if (match.kinds === null) return true;
  const subkind = space.space.subkind;
  return space.space.kind === 'balcony' ? match.kinds.includes('balcony') : match.kinds.some(word => kindIs(subkind, word));
}

function itemFits(item: PlacedItem, match: ItemMatch): boolean {
  if (!match.layers.includes(item.item.entry.layer)) return false;
  if (match.name !== null) return item.item.statement.label?.toLowerCase() === match.name.toLowerCase();
  return match.keywords === null || match.keywords.includes(item.item.entry.keyword);
}

/** Every element a rule is about. */
function elementsOf(world: World, rule: Rule): Element[] {
  const { subject } = rule, found: Element[] = [];
  // A table has no front: rules about fronts and backs of every item pass it by.
  const usesFront = rule.alternatives.some(group => group.some(condition => RELATIONS[condition.relation]?.sided && condition.side !== 'around'));
  world.floors.forEach((layout, floor) => {
    if (!inScope(world, floor, rule.scope)) return;
    const spaces = subject.space;
    if (spaces) layout.spaces.forEach((space, index) => { if (spaceFits(space, spaces) && space.beneath === undefined) found.push({ type: 'room', floor, index }); });
    if (subject.type === 'item') {
      layout.items.forEach((item, index) => {
        if (subject.item && !itemFits(item, subject.item)) return;
        if (usesFront && !HAS_FRONT(item.item.entry.keyword)) return;
        if (subject.inside && !spaceFits(layout.spaces[item.spaceIndex], subject.inside)) return;
        found.push({ type: 'item', floor, index });
      });
    }
    if (subject.type === 'door' || subject.type === 'window') {
      const type = subject.type, inside = subject.inside;
      layout.openings.forEach((opening, index) => {
        const kind = opening.opening.type;
        if (type === 'door' ? kind !== 'door' : kind !== 'window' && kind !== 'glass') return;
        if (subject.only === 'entrance' && !opening.opening.entrance) return;
        // Under a space: the openings of that space, its own or written on the room across.
        const from = inside ? [opening.spaceIndex, spaceAcross(opening, layout.spaces)].filter((each): each is number => each !== null && spaceFits(layout.spaces[each], inside)) : [opening.spaceIndex];
        for (const each of from) found.push({ type, floor, index, from: each });
      });
    }
    if (subject.type === 'stair') layout.stairs.forEach((stair, index) => { if (subject.only !== 'ramp' || layout.spaces[stair.spaceIndex]?.space.stairType === 'ramp') found.push({ type: 'stair', floor, index }); });
    if (subject.type === 'finish' && subject.inside) {
      const inside = subject.inside;
      layout.spaces.forEach((space, index) => { if (spaceFits(space, inside) && space.beneath === undefined) found.push({ type: 'finish', floor, index }); });
    }
    if (subject.type === 'floor') found.push({ type: 'floor', floor });
  });
  if (subject.type === 'building') world.document.buildings.forEach((_, building) => found.push({ type: 'building', building }));
  return found;
}

interface Outcome { readonly holds: boolean; readonly targets: readonly string[]; readonly about: readonly string[]; readonly relation: string | null }

function evaluate(world: World, rule: Rule, element: Element, covered: ReadonlyMap<string, ReadonlySet<string>> | null): Outcome {
  let last: Outcome = { holds: false, targets: [], about: [], relation: null };
  for (const group of rule.alternatives) {
    const parts = group.map(condition => ({ condition, finding: measure(world, condition, element, covered) }));
    const holds = parts.every(({ condition, finding }) => finding.holds !== condition.negated);
    const outcome = { holds, targets: parts.flatMap(({ condition, finding }) => (condition.negated ? [] : finding.targets)), about: parts.flatMap(({ finding }) => finding.about), relation: group.length === 1 ? group[0]?.relation ?? null : null };
    if (holds) return outcome;
    last = outcome;
  }
  // `- have fridge error`: no condition, the item being there is the situation.
  if (!rule.alternatives.length || rule.alternatives.every(group => !group.length)) return { holds: true, targets: [], about: [], relation: null };
  return last;
}

/** A relation's finding, less the targets an `ok` rule allows (a fault through an allowed door is no fault). */
function measure(world: World, condition: Condition, element: Element, covered: ReadonlyMap<string, ReadonlySet<string>> | null): Finding {
  const relation = RELATIONS[condition.relation];
  if (!relation) throw new Error(`Unknown relation ${condition.relation}`);
  const finding = relation.measure(world, element, condition.words, condition.side);
  const allowed = covered?.get(condition.relation);
  if (!allowed || !finding.targets.length || condition.negated) return finding;
  const kept = finding.targets.map((target, index) => ({ target, about: finding.about[index] })).filter(({ target }) => !allowed.has(target));
  if (kept.length === finding.targets.length) return finding;
  return { holds: kept.length > 0, targets: kept.map(each => each.target), about: kept.flatMap(each => (each.about === undefined ? [] : [each.about])) };
}

/** Rules about a kind win over those about every room, an `on` rule over one for every floor, the plan's over a built-in one. */
const specificity = (rule: Rule): number => narrowness(rule.subject.space ?? rule.subject.item) + narrowness(rule.subject.inside) + (rule.scope ? 4 : 0) + (rule.line === null ? 0 : 8);
/** A name is narrower than one kind, a narrower kind (toilet) than its family (bath), one kind than several, several than every. */
const narrowness = (match: SpaceMatch | ItemMatch | null): number => {
  if (!match) return 0;
  if (match.name !== null) return 3;
  const listed = 'kinds' in match ? match.kinds : match.keywords;
  if (listed === null) return 0;
  if (listed.length > 1) return 1;
  return 'kinds' in match && isRoomSubkind(listed[0] ?? '') && !(ROOM_KINDS as readonly string[]).includes(listed[0] ?? '') ? 2.5 : 2;
};

/** What a rule is about apart from its subject: an `ok` or a more specific rule with the same situation replaces it. */
const situationOf = (rule: Rule): string => `${rule.subject.inside ? `have ${rule.subject.word} ` : ''}${rule.situation}`;

/** The preferred rules: how many the plan meets, and the ones it misses (hints, not problems: they stay out of the diagnostics). */
export interface RuleScore { readonly met: number; readonly total: number; readonly missed: readonly Required<Pick<Diagnostic, 'line' | 'message' | 'code'>>[] }

/** Checks the plan; problems go to `diagnostics`; returns how many preferences the plan meets. */
export function checkRules(document: FloorplanDocument, floors: readonly FloorLayout[], rules: readonly Rule[], diagnostics: Diagnostic[]): RuleScore {
  const world = new World(document, floors);
  const checkable = rules.filter(rule => {
    const problem = ruleProblem(rule);
    if (!problem) return true;
    if (rule.line === null) throw new Error(`Built-in rule ${rule.id}: ${problem}`);
    diagnostics.push({ severity: 'error', line: rule.line, message: problem });
    return false;
  });
  for (const rule of checkable) {
    const name = rule.subject.space?.name ?? rule.subject.item?.name ?? rule.subject.inside?.name ?? null;
    if (name !== null && rule.line !== null && !elementsOf(world, { ...rule, scope: null }).length) {
      diagnostics.push({ severity: 'warn', line: rule.line, message: `Nothing in the plan is named "${name}": this rule checks nothing.`, code: rule.id });
    }
  }
  // What `ok` rules allow, with how specific each ok is: targets per relation, and elements per situation.
  // An ok silences a rule no more specific than itself, so a built-in ok never silences the plan's own rule.
  const okTargets = new Map<string, Map<string, number>>(), okElements = new Map<string, Map<string, number>>();
  const allow = (map: Map<string, Map<string, number>>, name: string, value: string, weight: number): void => {
    const values = map.get(name) ?? new Map<string, number>();
    values.set(value, Math.max(values.get(value) ?? -1, weight));
    map.set(name, values);
  };
  for (const rule of checkable.filter(each => each.level === 'ok')) {
    for (const element of elementsOf(world, rule)) {
      const outcome = evaluate(world, rule, element, null);
      if (!outcome.holds) continue;
      if (outcome.relation && outcome.targets.length) for (const target of outcome.targets) allow(okTargets, outcome.relation, target, specificity(rule));
      else allow(okElements, situationOf(rule), key(element), specificity(rule));
    }
  }
  /** The targets the oks at least as specific as this rule allow, per relation. */
  const allowedFor = (weight: number): Map<string, Set<string>> =>
    new Map([...okTargets].map(([relation, targets]) => [relation, new Set([...targets].filter(([, okWeight]) => okWeight >= weight).map(([target]) => target))]));
  const best = new Map<string, { rule: Rule; element: Element; outcome: Outcome }>();
  let met = 0, total = 0;
  const missed: RuleScore['missed'][number][] = [];
  for (const rule of checkable.filter(each => each.level !== 'ok' && each.level !== 'off')) {
    const weight = specificity(rule), allowed = allowedFor(weight);
    for (const element of elementsOf(world, rule)) {
      if ((okElements.get(situationOf(rule))?.get(key(element)) ?? -1) >= weight) continue;
      const outcome = evaluate(world, rule, element, allowed);
      const slot = `${key(element)}|${rule.level === 'preferred' ? 'p' : 'f'}|${situationOf(rule)}`;
      const kept = best.get(slot);
      if (kept && specificity(kept.rule) >= specificity(rule)) continue;
      best.set(slot, { rule, element, outcome });
    }
  }
  for (const { rule, element, outcome } of best.values()) {
    if (rule.level === 'preferred') {
      total++;
      if (outcome.holds) { met++; continue; }
    } else if (!outcome.holds) continue;
    const name = world.name(element);
    const about = outcome.about.length ? `: ${[...new Set(outcome.about)].join(', ')}` : '';
    const said = rule.message ?? `${name} ${describe(rule)}`;
    const message = `${said}${rule.message ? ` (${name}${about})` : about}.`;
    if (rule.level === 'preferred') missed.push({ line: world.line(element), message, code: rule.id });
    else diagnostics.push({ severity: rule.level === 'error' ? 'error' : 'warn', line: world.line(element), message, code: rule.id });
  }
  return { met, total, missed: missed.sort((a, b) => a.line - b.line) };
}

const WORD_NAME: Readonly<Record<string, string>> = {
  any: 'any space', room: 'a private room', shared: 'a hall, living or dining room', wet: 'a bathroom, kitchen or laundry',
  open: 'open floor', outdoors: 'the outdoors', stair: 'a stair', balcony: 'a balcony',
  wall: 'a wall', door: 'a door', window: 'a window', glass: 'glass', furniture: 'furniture', fixture: 'a fixture',
};

/** A rule in words: "opens into a bath", "does not open into any space". */
const FINISH_WORD_NAME: Readonly<Record<string, string>> = { any: 'any material', waterproof: 'a waterproof material' };

function describe(rule: Rule): string {
  return rule.alternatives.map(group => group.map(condition => {
    const relation = RELATIONS[condition.relation];
    const sided = relation?.sided === true;
    const reach = sided ? condition.words.find(word => lengthWord(word) !== null) : undefined;
    const finish = relation?.subjects.includes('finish') === true;
    const named = condition.words.filter(word => word !== reach).map(word => (finish ? FINISH_WORD_NAME[word] ?? MATERIAL_BY_KEYWORD.get(word)?.name.toLowerCase() ?? word
      : sided && word === 'any' ? 'anything' : WORD_NAME[word] ?? (isRoomSubkind(word) ? KIND_NAME[word] : word))).join(' or ');
    const side = !sided || !condition.side ? '' : condition.side === 'around' ? ', on any side' : condition.side === 'sides' ? ', on its left or right' : `, at its ${condition.side}`;
    const phrase = condition.negated ? (relation?.phrase ?? condition.relation).replace(/^is /, 'be ').replace(/^opens/, 'open').replace(/^rises/, 'rise').replace(/^stands/, 'stand').replace(/^swings/, 'swing').replace(/^has /, 'have ').replace(/^faces/, 'face') : relation?.phrase ?? condition.relation;
    return `${condition.negated ? 'does not ' : ''}${phrase} ${named}${reach ? ` within ${reach}` : ''}${side}`.trim();
  }).join(' and ')).join(', or ');
}
