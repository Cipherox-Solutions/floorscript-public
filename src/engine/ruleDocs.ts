/** What each word of the rule language means: the Rules tab's hover and suggestions, and docs/reference.md. */
import { MATERIALS } from './catalog.ts';
import { PRIVATE_ROOM_KINDS, RULE_VOCABULARY, SHARED_ROOM_KINDS, WET_ROOM_KINDS } from './ruleCheck.ts';
import { RELATION_WORDS, RULE_SCOPES, SUBJECT_KEYWORDS, type RuleLevel, type SideWord } from './ruleLanguage.ts';

const list = (words: readonly string[]): string => `${words.slice(0, -1).join(', ')} or ${words[words.length - 1] ?? ''}`;

export const WATERPROOF_MATERIALS: readonly string[] = MATERIALS.filter(material => material.waterproof).map(material => material.keyword);

export const RULE_RELATION_DOCS: Readonly<Record<string, string>> = {
  'open-in': 'open-in SPACES: a door or open wall joins it to one of these (a room, a door, a stair\'s ends).',
  'rises-to': 'rises-to SPACES: the top of a stair arrives in one of these.',
  'next-to': 'next-to SPACES: shares at least 2ft of wall with one of these.',
  against: '[SIDE] against WHAT: touching it on that side (an item\'s back, a door\'s or window\'s front, when no side is given): wall, window, door, an item…',
  faces: '[SIDE] faces WHAT [DISTANCE]: looking out from that side (the front when no side is given), WHAT is there, within the distance or up to the wall.',
  blocked: 'blocked swing: an item stands where the door swings.',
  'swing-into': 'swing-into SPACES: the door swings over one of these.',
  has: 'has WHAT: the space, floor or building has one of these items or spaces.',
  floors: 'floors over N | under N: the building has more or fewer floors.',
  smaller: 'smaller WIDTH DEPTH: the room is smaller than this inside.',
  floor: 'Under finish: floor MATERIALS: the floor\'s finish or a flooring zone is one of these (waterproof, any).',
  walls: 'Under finish: walls MATERIALS: a wall finish is one of these (waterproof, any).',
  ceiling: 'Under finish: ceiling MATERIALS: the ceiling is one of these (any).',
  narrower: 'narrower LENGTH: the room, door, window or stair is narrower than this.',
};
if (Object.keys(RULE_RELATION_DOCS).join() !== RELATION_WORDS.join()) throw new Error('RULE_RELATION_DOCS must describe the relations of RELATION_WORDS, in order');

/** Words that start a subject line, and `finish`, which only goes under a space. */
export const RULE_SUBJECT_DOCS: Readonly<Record<(typeof SUBJECT_KEYWORDS)[number] | 'finish', string>> = {
  space: 'space kind KIND… · space named "NAME" · space: every space. Rules under it are about those spaces; door, window, furniture, fixture or finish blocks under it about theirs.',
  furniture: 'furniture kind KIND… · furniture named "NAME" · furniture: every piece.',
  fixture: 'fixture kind KIND… · fixture named "NAME" · fixture: every fixture, light and outlet.',
  door: 'Doors; under a space, the doors of that space, seen from it.',
  entrance: 'Entrance doors.',
  window: 'Windows and glass walls; the front looks outside.',
  floor: 'Each floor (storey) of a building.',
  building: 'Each building.',
  finish: 'Under a space: its floor, walls and ceiling, with  - floor MATERIALS,  - walls …,  - ceiling …. A finish not written counts as none.',
};

/** The joining words of subject and rule lines. */
export const RULE_WORD_DOCS: Readonly<Record<string, string>> = {
  kind: 'By kind: the kind the plan gives a space (or reads from its name), or a catalog item.',
  named: 'By the quoted name the plan gives it.',
  not: 'The opposite of the relation after it (before or after a side).',
  and: 'Both hold.',
  or: 'Either holds.',
  have: 'have ITEM …: about those items in these spaces.',
  on: 'on ground | upper | basement | top | "Floor name": only rules on those floors.',
  rules: 'rules SET…: the built-in sets this plan is checked by · rules "NAME": a set of your own, or overrides of a built-in one.',
};

export const RULE_SIDE_DOCS: Readonly<Record<SideWord, string>> = {
  front: 'the side it is used from; a door or window: away from its space',
  back: 'the side opposite its front; a door or window: into its space',
  left: 'its left, facing out from its front',
  right: 'its right, facing out from its front',
  sides: 'its left or right',
  around: 'any side',
};

export const RULE_LEVEL_DOCS: Readonly<Record<RuleLevel, string>> = {
  error: 'this is a fault',
  warn: 'this is worth a warning',
  preferred: 'this is wanted: scored, a hint when missed',
  ok: 'this is allowed: other rules let it be',
  off: 'turns this built-in rule off',
};

export const RULE_SCOPE_DOCS: Readonly<Record<(typeof RULE_SCOPES)[number] | '"NAME"', string>> = {
  ground: 'the ground floor (level 0)',
  upper: 'every floor above the ground',
  basement: 'every floor below the ground',
  top: 'the highest floor of each building',
  '"NAME"': 'the floor with that name',
};

/** What faces and against look for, besides an item keyword or a space word. */
export const RULE_LOOK_DOCS: Readonly<Record<string, string>> = {
  any: 'anything: an item, a wall or a stair',
  wall: 'a wall',
  door: 'a door in the wall it reaches',
  window: 'a window in the wall it reaches',
  glass: 'a glass wall in the wall it reaches',
  stair: 'a stair',
  furniture: 'any furniture',
  fixture: 'any fixture',
};

/** What a space word after a relation matches; a space kind matches itself and its narrower kinds. */
export const RULE_SPACE_WORD_DOCS: Readonly<Record<string, string>> = {
  any: 'any space, open floor or the outdoors: anything but a wall',
  room: `a private room: ${list(PRIVATE_ROOM_KINDS)}`,
  shared: `a shared space: ${list(SHARED_ROOM_KINDS)}, or open floor`,
  wet: `a wet room: ${list(WET_ROOM_KINDS)}`,
  open: 'open floor, where no room is drawn',
  outdoors: 'the outdoors',
  stair: 'a stair',
  balcony: 'a balcony',
};
if (Object.keys(RULE_SPACE_WORD_DOCS).join() !== RULE_VOCABULARY.spaces.join()) throw new Error('RULE_SPACE_WORD_DOCS must describe the space words of RULE_VOCABULARY, in order');
