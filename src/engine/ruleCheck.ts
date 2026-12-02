/**
 * Checks a laid-out plan against its rules (`ruleLanguage.ts`). Each relation is a measurement written here; a
 * rule only combines them. Faults become warnings or errors on the element's line; preferences are scored.
 */
import { ROOM_KIND_NAME, type RoomKind } from './catalog.ts';
import { spaceAcross } from './adjacency.ts';
import { blocksDoor } from './clearance.ts';
import type { FloorLayout, PlacedItem, PlacedOpening, PlacedSpace, Rect } from './layout.ts';
import type { Diagnostic, FloorplanDocument, Point, Side } from './model.ts';
import { roomKindOf, type Condition, type FloorScope, type Rule } from './ruleLanguage.ts';
import { DOOR_ZONE } from './rules.ts';
import { formatDimension, parseLength } from './units.ts';

type Element =
  | { readonly type: 'room'; readonly floor: number; readonly index: number }
  | { readonly type: 'item'; readonly floor: number; readonly index: number }
  | { readonly type: 'door'; readonly floor: number; readonly index: number }
  | { readonly type: 'stair'; readonly floor: number; readonly index: number }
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
  readonly measure: (world: World, element: Element, words: readonly string[]) => Finding;
}

/** Private rooms: what `room` means after a relation. */
const PRIVATE: readonly RoomKind[] = ['bedroom', 'bath', 'closet'];
const SHARED: readonly RoomKind[] = ['hall', 'living', 'dining'];
const WET: readonly RoomKind[] = ['bath', 'kitchen', 'laundry'];
const SPACE_WORDS = ['any', 'room', 'shared', 'wet', 'open', 'outdoors', 'stair', 'balcony'];
/** Where a passage or a stair end leads: a space, open floor (no room drawn there), the outdoors, or a wall. */
type Place = PlacedSpace | 'open' | 'outdoors' | 'wall';
const SIDES: readonly Side[] = ['n', 'e', 's', 'w'];
const OPPOSITE: Readonly<Record<Side, Side>> = { n: 's', s: 'n', e: 'w', w: 'e' };
const SIDE_WORD: Readonly<Record<Side, string>> = { n: 'north', e: 'east', s: 'south', w: 'west' };
/** An item's own side (n is its back, s its front) turned to the floor. */
const turned = (local: Side, rotation: number): Side => SIDES[(SIDES.indexOf(local) + rotation / 90) % 4] as Side;

const isSpaceWord = (word: string): boolean => SPACE_WORDS.includes(word) || roomKindOf(word) !== null;

function placeMatches(word: string, place: Place): boolean {
  if (word === 'any') return place !== 'wall';
  if (word === 'outdoors') return place === 'outdoors';
  if (place === 'open') return word === 'open' || word === 'shared';
  if (word === 'open' || place === 'wall' || place === 'outdoors') return false;
  if (word === 'stair' || word === 'balcony') return place.space.kind === word;
  if (place.space.kind !== 'room') return false;
  const kind = place.space.roomKind;
  if (word === 'room') return PRIVATE.includes(kind);
  if (word === 'shared') return SHARED.includes(kind);
  if (word === 'wet') return WET.includes(kind);
  return roomKindOf(word) === kind;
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
      ? [{ opening, from: placed.spaceIndex, to: spaceAcross(placed, layout.spaces), across: this.across(floor, placed) }] : []));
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
    if (through) { const across = spaceAcross(through, layout.spaces); return across === null ? this.across(floor, through) : layout.spaces[across] ?? 'wall'; }
    const candidates = layout.spaces.filter(placed => placed.space.kind !== 'void' && contains(placed, point));
    candidates.sort((a, b) => a.width * a.height - b.width * b.height);
    return candidates[0] ?? (layout.openAreas.some(area => contains(area, point)) ? 'open' : 'wall');
  }
  /** What lies past an opening with no room across: open floor, or the outdoors. */
  private across(floor: number, placed: PlacedOpening): Place {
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
    if (element.type !== 'room') throw new Error('not a room');
    const found = this.layout(element.floor).spaces[element.index];
    if (!found) throw new Error(`No room ${element.index}`);
    return found;
  }
  opening(element: Element): PlacedOpening {
    if (element.type !== 'door') throw new Error('not a door');
    const found = this.layout(element.floor).openings[element.index];
    if (!found) throw new Error(`No door ${element.index}`);
    return found;
  }
  name(element: Element): string {
    switch (element.type) {
      case 'room': return `"${this.room(element).space.label}"`;
      case 'item': return `"${this.item(element).item.label}"`;
      case 'door': { const placed = this.opening(element); return `The door on the ${SIDE_WORD[placed.band.side]} wall of "${this.layout(element.floor).spaces[placed.spaceIndex]?.space.label ?? ''}"`; }
      case 'stair': { const layout = this.layout(element.floor); return `"${layout.spaces[layout.stairs[element.index]?.spaceIndex ?? -1]?.space.label ?? 'Stair'}"`; }
      case 'floor': return `"${this.layout(element.floor).floor.label}"`;
      case 'building': return `"${this.document.buildings[element.building]?.label ?? 'Building'}"`;
    }
  }
  line(element: Element): number {
    switch (element.type) {
      case 'room': return this.room(element).space.line;
      case 'item': return this.item(element).item.line;
      case 'door': return this.opening(element).opening.line;
      case 'stair': { const layout = this.layout(element.floor); return layout.spaces[layout.stairs[element.index]?.spaceIndex ?? -1]?.space.line ?? layout.floor.line; }
      case 'floor': return this.layout(element.floor).floor.line;
      case 'building': return this.document.buildings[element.building]?.line ?? 0;
    }
  }
}

/** A room, item, door or stair: where it is. */
function spot(element: Element): { floor: number; index: number } {
  if (element.type === 'floor' || element.type === 'building') throw new Error(`A ${element.type} has no place on a floor`);
  return element;
}

const key = (element: Element): string => (element.type === 'building' ? `b${element.building}` : element.type === 'floor' ? `f${element.floor}` : `${element.type[0]}${element.floor}:${element.index}`);

const lengthWord = (word: string | undefined): number | null => (word ? parseLength(word, 'ft')?.value ?? null : null);
const needSpaces = (words: readonly string[]): string | null =>
  !words.length ? 'name the spaces: a room kind, room, shared, wet, stair, outdoors or any' : words.find(word => !isSpaceWord(word)) ? `"${words.find(word => !isSpaceWord(word)) ?? ''}" is not a space: write a room kind, room, shared, wet, stair, outdoors or any` : null;

/** The item's back (its `against` wall) and front, on the floor. */
const backOf = (placed: PlacedItem): Side => turned('n', placed.rotation);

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
    subjects: ['item'], phrase: 'stands against', words: words => (words.length === 1 && ['wall', 'window', 'glass', 'door'].includes(words[0] ?? '') ? null : 'against takes wall, window, glass or door'),
    measure(world, element, words) {
      const on = spot(element);
      const placed = world.item(element), layout = world.layout(on.floor);
      const room = layout.spaces[placed.spaceIndex];
      if (!room) return { holds: false, targets: [], about: [] };
      const back = backOf(placed), rect = placed.rect, clear = room.clear;
      const gap = back === 'n' ? rect.y - clear.y : back === 's' ? clear.y + clear.height - (rect.y + rect.height) : back === 'w' ? rect.x - clear.x : clear.x + clear.width - (rect.x + rect.width);
      const onWall = gap < 0.5;
      if (words[0] === 'wall') return { holds: onWall, targets: [], about: onWall ? [] : [`its back is ${formatDimension(Math.max(0, gap), world.document.units)} off the ${SIDE_WORD[back]} wall`] };
      const type = words[0] === 'window' ? 'window' : words[0] === 'glass' ? 'glass' : 'door';
      const from = back === 'n' || back === 's' ? rect.x : rect.y, to = from + (back === 'n' || back === 's' ? rect.width : rect.height);
      const behind = layout.openings.filter(opening => opening.spaceIndex === placed.spaceIndex && opening.band.side === back && opening.opening.type === type && opening.start < to && opening.end > from);
      return { holds: onWall && behind.length > 0, targets: [], about: behind.length ? [`a ${type} is behind it`] : [] };
    },
  },
  faces: {
    subjects: ['item'], phrase: 'faces', words: words => (words.length ? null : 'faces takes an item (tv, sofa…) or door'),
    measure(world, element, words) {
      const on = spot(element);
      const placed = world.item(element), layout = world.layout(on.floor);
      const room = layout.spaces[placed.spaceIndex];
      if (!room) return { holds: false, targets: [], about: [] };
      const front = OPPOSITE[backOf(placed)], rect = placed.rect, clear = room.clear;
      const ahead: Rect = front === 's' ? { x: rect.x, y: rect.y + rect.height, width: rect.width, height: clear.y + clear.height - rect.y - rect.height + 0.5 }
        : front === 'n' ? { x: rect.x, y: clear.y - 0.5, width: rect.width, height: rect.y - clear.y + 0.5 }
          : front === 'e' ? { x: rect.x + rect.width, y: rect.y, width: clear.x + clear.width - rect.x - rect.width + 0.5, height: rect.height }
            : { x: clear.x - 0.5, y: rect.y, width: rect.x - clear.x + 0.5, height: rect.height };
      const items = layout.items.filter((other, index) => index !== on.index && other.spaceIndex === placed.spaceIndex && words.includes(other.item.entry.keyword) && overlaps(ahead, other.rect));
      const doors = words.includes('door') ? layout.openings.filter(opening => opening.opening.type === 'door' && opening.spaceIndex === placed.spaceIndex && opening.band.side === front
        && opening.start < (front === 'n' || front === 's' ? rect.x + rect.width : rect.y + rect.height) && opening.end > (front === 'n' || front === 's' ? rect.x : rect.y)) : [];
      return { holds: items.length + doors.length > 0, targets: [], about: [...items.map(other => `"${other.item.label}"`), ...doors.map(() => 'the door')] };
    },
  },
  blocked: {
    subjects: ['door'], phrase: 'is blocked',
    words: words => (words[0] === 'swing' && words.length === 1) || (words[0] === 'front' && lengthWord(words[1]) !== null && (words.length === 2 || (words.length === 3 && words[2] === 'both-sides'))) ? null : 'blocked takes swing, or front LENGTH with both-sides: blocked front 2ft6in both-sides',
    measure(world, element, words) {
      const on = spot(element);
      const placed = world.opening(element), layout = world.layout(on.floor), band = placed.band;
      const zones: Rect[] = [];
      const strip = (face: number, toward: 1 | -1, depth: number): Rect => (band.horizontal
        ? { x: placed.start, y: toward > 0 ? face : face - depth, width: placed.end - placed.start, height: depth }
        : { x: toward > 0 ? face : face - depth, y: placed.start, width: depth, height: placed.end - placed.start });
      if (words[0] === 'swing') {
        const depth = placed.width * DOOR_ZONE.swing[placed.opening.style];
        if (depth > 0) zones.push(placed.opening.swing === 'in' ? strip(band.innerFace, band.inward, depth) : strip(band.outerFace, band.inward > 0 ? -1 : 1, depth));
      } else {
        const depth = lengthWord(words[1]) ?? 0;
        zones.push(strip(band.innerFace, band.inward, depth));
        if (words[2] === 'both-sides') zones.push(strip(band.outerFace, band.inward > 0 ? -1 : 1, depth));
      }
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
          for (const item of layout.items) if (item.spaceIndex === element.index && words.includes(item.item.entry.keyword)) found.push(`"${item.item.label}"`);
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
  narrower: {
    subjects: ['room', 'door', 'stair'], phrase: 'is narrower than', words: words => (words.length === 1 && lengthWord(words[0]) !== null ? null : 'narrower takes a length: narrower 3ft'),
    measure(world, element, words) {
      const on = spot(element);
      const limit = lengthWord(words[0]) ?? 0, units = world.document.units;
      const width = element.type === 'door' ? world.opening(element).width
        : element.type === 'stair' ? world.layout(on.floor).stairs[on.index]?.plan.width ?? 0
          : Math.min(world.room(element).clear.width, world.room(element).clear.height);
      return { holds: width < limit - 0.01, targets: [], about: [`${formatDimension(width, units)} wide`] };
    },
  },
};

/** The length of wall two rooms share. */
/** The relations, what each is about and the space words: the editor's suggestions. */
export const RULE_VOCABULARY = {
  relations: Object.entries(RELATIONS).map(([name, relation]) => ({ name, phrase: relation.phrase, subjects: relation.subjects })),
  spaces: SPACE_WORDS,
} as const;

function sharedWall(a: Rect, b: Rect): number {
  const touchX = Math.abs(a.x + a.width - b.x) < 1 || Math.abs(b.x + b.width - a.x) < 1;
  const touchY = Math.abs(a.y + a.height - b.y) < 1 || Math.abs(b.y + b.height - a.y) < 1;
  const alongY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const alongX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  return Math.max(touchX ? alongY : 0, touchY ? alongX : 0);
}

/** Why a rule cannot be checked as written, or null. */
export function ruleProblem(rule: Rule): string | null {
  for (const group of rule.alternatives) {
    for (const condition of group) {
      const relation = RELATIONS[condition.relation];
      if (!relation) return `"${condition.relation}" is not a relation yet: ${Object.keys(RELATIONS).join(', ')}`;
      if (!relation.subjects.includes(rule.subject.type)) return `${condition.relation} does not measure a ${rule.subject.type}: it takes ${relation.subjects.join(', ')}`;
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

/** Every element a rule is about. */
function elementsOf(world: World, rule: Rule): Element[] {
  const { subject } = rule, found: Element[] = [];
  // `room` as a subject is the private rooms, as it is after a relation.
  const roomFits = (space: PlacedSpace | undefined, word: string, kind: RoomKind | null): boolean => space !== undefined && space.space.kind === 'room'
    && (kind !== null ? space.space.roomKind === kind : word !== 'room' || PRIVATE.includes(space.space.roomKind));
  world.floors.forEach((layout, floor) => {
    if (!inScope(world, floor, rule.scope)) return;
    if (subject.type === 'room') layout.spaces.forEach((space, index) => { if (roomFits(space, subject.word, subject.roomKind) && space.beneath === undefined) found.push({ type: 'room', floor, index }); });
    if (subject.type === 'item') {
      layout.items.forEach((item, index) => {
        if (subject.itemKeyword !== null && item.item.entry.keyword !== subject.itemKeyword) return;
        if (subject.inside && !roomFits(layout.spaces[item.spaceIndex], subject.inside.word, subject.inside.roomKind)) return;
        found.push({ type: 'item', floor, index });
      });
    }
    if (subject.type === 'door') layout.openings.forEach((opening, index) => { if (opening.opening.type === 'door' && (subject.word !== 'entrance' || opening.opening.entrance)) found.push({ type: 'door', floor, index }); });
    if (subject.type === 'stair') layout.stairs.forEach((stair, index) => { if (subject.word !== 'ramp' || layout.spaces[stair.spaceIndex]?.space.stairType === 'ramp') found.push({ type: 'stair', floor, index }); });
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
  const finding = relation.measure(world, element, condition.words);
  const allowed = covered?.get(condition.relation);
  if (!allowed || !finding.targets.length || condition.negated) return finding;
  const kept = finding.targets.map((target, index) => ({ target, about: finding.about[index] })).filter(({ target }) => !allowed.has(target));
  if (kept.length === finding.targets.length) return finding;
  return { holds: kept.length > 0, targets: kept.map(each => each.target), about: kept.flatMap(each => (each.about === undefined ? [] : [each.about])) };
}

/** Rules about a kind win over those about every room, an `on` rule over one for every floor, the plan's over a built-in one. */
const specificity = (rule: Rule): number => (rule.subject.roomKind || (rule.subject.itemKeyword && !rule.subject.inside) ? 2 : 0) + (rule.subject.inside?.roomKind ? 2 : 0) + (rule.scope ? 4 : 0) + (rule.line === null ? 0 : 8);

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
  // What `ok` rules allow: targets per relation, and elements per situation. A built-in `ok` does not silence
  // a rule the plan writes itself; the plan's own `ok` silences both.
  const everyOk = { targets: new Map<string, Set<string>>(), elements: new Map<string, Set<string>>() };
  const planOk = { targets: new Map<string, Set<string>>(), elements: new Map<string, Set<string>>() };
  const add = (map: Map<string, Set<string>>, name: string, value: string): void => { map.set(name, (map.get(name) ?? new Set()).add(value)); };
  for (const rule of checkable.filter(each => each.level === 'ok')) {
    for (const element of elementsOf(world, rule)) {
      const outcome = evaluate(world, rule, element, null);
      if (!outcome.holds) continue;
      for (const covered of rule.line === null ? [everyOk] : [everyOk, planOk]) {
        if (outcome.relation && outcome.targets.length) for (const target of outcome.targets) add(covered.targets, outcome.relation, target);
        else add(covered.elements, situationOf(rule), key(element));
      }
    }
  }
  const best = new Map<string, { rule: Rule; element: Element; outcome: Outcome }>();
  let met = 0, total = 0;
  const missed: RuleScore['missed'][number][] = [];
  for (const rule of checkable.filter(each => each.level !== 'ok' && each.level !== 'off')) {
    for (const element of elementsOf(world, rule)) {
      const covered = rule.line === null ? everyOk : planOk;
      if (covered.elements.get(situationOf(rule))?.has(key(element))) continue;
      const outcome = evaluate(world, rule, element, covered.targets);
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
};

/** A rule in words: "opens into a bath", "does not open into any space". */
function describe(rule: Rule): string {
  return rule.alternatives.map(group => group.map(condition => {
    const relation = RELATIONS[condition.relation];
    const words = condition.words.map(word => WORD_NAME[word] ?? (roomKindOf(word) ? ROOM_KIND_NAME[roomKindOf(word) ?? 'other'] : word)).join(' or ');
    return `${condition.negated ? 'does not ' : ''}${condition.negated ? (relation?.phrase ?? condition.relation).replace(/^is /, 'be ').replace(/^opens/, 'open').replace(/^rises/, 'rise').replace(/^stands/, 'stand').replace(/^swings/, 'swing').replace(/^has /, 'have ').replace(/^faces/, 'face') : relation?.phrase ?? condition.relation} ${words}`.trim();
  }).join(' and ')).join(', or ');
}
