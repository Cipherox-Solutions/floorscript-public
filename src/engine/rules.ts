/**
 * The design rules the compiler checks, one table per concern: the checks read these tables, and
 * `designRules()` words the same tables for people and for an AI drafting a plan.
 */
import { ROOM_KIND_NAME, type RoomKind } from './catalog.ts';
import type { DoorStyle } from './model.ts';
import { BUILT_IN_RULES, DEFAULT_RULE_SETS } from './ruleSets.ts';

/** A machine-readable name for a design-rule diagnostic, so a repair loop can pick the ones it sends back. */
export type DiagnosticCode = 'item-overlap' | 'door-zone' | 'adjacency-inside' | 'adjacency-opens-onto';

/** Two things on one floor never stand in the same place. */
export const OVERLAP = {
  /** No taller than this: a rug or a mat lies under whatever stands on it. */
  flatHeight: 0.1,
  /** Seats that tuck under a top. */
  seats: ['chair', 'stool', 'officechair', 'bench'],
  tops: ['table', 'desk', 'island', 'barcounter', 'wetbar', 'counter', 'dressingtable', 'piano'],
  /** Cabinet and storage runs: two on walls meeting in a corner share that corner. */
  runs: ['counter', 'uppercabinet', 'pantry', 'shelving', 'wardrobe', 'bookshelf', 'barcounter', 'wetbar'],
  /** Sofa shapes whose box is not all seat, and what may stand in the space they wrap. */
  hollowSofas: ['lshape', 'lshapeleft', 'ushape', 'sectional'],
  insideSofas: ['coffeetable', 'sidetable', 'ottoman', 'rug', 'floorlamp'],
  /** D-0012: written to keep an intended overlap, an attribute line (D-0007). */
  force: '. overlap ok',
} as const;

/** What must stay free inside a door: its leaf's swing, and room to stand in front of it. */
export const DOOR_ZONE = {
  /** Feet kept free inside every door, whatever its leaf does. */
  clear: 2.5,
  /** How deep a door's leaves swing into the room, as a share of its width. */
  swing: { hinged: 1, glass: 1, pivot: 0.5, double: 0.5, french: 0.5, bifold: 0.25, sliding: 0, pocket: 0, barn: 0, garage: 0 },
  /** What a door opens onto by design: a shower door onto its tray, a garage door onto the car. */
  exempt: ['shower', 'car'],
  /** Higher off the floor than this, a thing is above where people stand. */
  above: 3,
  /** A room shallower than this behind its door is reached into, not walked into: only the swing stays free. */
  reachIn: 5,
} as const satisfies { readonly clear: number; readonly swing: Readonly<Record<DoorStyle, number>>; readonly exempt: readonly string[]; readonly above: number; readonly reachIn: number };

/**
 * Which rooms may open off which, joined by a door or an open wall. `inside`: every way into the room leads
 * through a host, so it is reached only through one. `opens-onto`: one of its doors opens straight onto a host.
 */
export interface AdjacencyRule {
  readonly relation: 'inside' | 'opens-onto';
  readonly rooms: readonly RoomKind[];
  readonly hosts: readonly RoomKind[];
  /** For the wording only: the rooms named this way, not by their kinds. */
  readonly roomWords?: string;
}
export const ADJACENCY_NEVER: readonly AdjacencyRule[] = [
  { relation: 'inside', rooms: ['bath', 'laundry'], hosts: ['kitchen', 'dining'], roomWords: 'a bathroom, WC or laundry' },
  { relation: 'inside', rooms: ['kitchen'], hosts: ['bedroom'] },
  { relation: 'opens-onto', rooms: ['bath'], hosts: ['kitchen'], roomWords: 'a bathroom or WC' },
];
/** Allowed on purpose: worded in the rules so nobody "fixes" them. */
export const ADJACENCY_FINE: readonly AdjacencyRule[] = [
  { relation: 'inside', rooms: ['store'], hosts: ['kitchen'], roomWords: 'a pantry or store' },
  { relation: 'inside', rooms: ['closet', 'bath'], hosts: ['bedroom'], roomWords: 'a walk-in closet or en-suite bath' },
];

const or = (words: readonly string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1] ?? ''}`);
const kindsWords = (list: readonly RoomKind[]): string => or(list.map(kind => ROOM_KIND_NAME[kind]));
const roomsOf = (rule: AdjacencyRule): string => rule.roomWords ?? kindsWords(rule.rooms);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const feet = (value: number): string => `${Math.floor(value)}ft${Math.round((value % 1) * 12) ? `${Math.round((value % 1) * 12)}in` : ''}`;

/** The rules above in plain English, one sentence each; a drafting prompt can quote them as they are. */
export function designRules(): string[] {
  return [
    `Furniture and fixtures never overlap on a floor (item-overlap). Fine: a rug or mat under things, something hung above another (upper cabinets over a counter, a painting over a sofa), a stove, sink or fridge set into a counter run, two runs meeting in a corner, seats tucked under a table, desk or counter, and a coffee table inside an L- or U-shaped sofa. Write \`${OVERLAP.force}\` on an item to keep an overlap on purpose. An item written \`against SIDE\` without \`at\` slides along that wall to the nearest spot clear of other items and doors by itself; \`at\` pins it.`,
    `Nothing stands in a door's keep-clear zone: the swing of its leaf, and at least ${feet(DOOR_ZONE.clear)} just inside it (door-zone). A closet shallower than ${feet(DOOR_ZONE.reachIn)} keeps only the swing free; a shower tray behind a shower door and a car behind a garage door are fine; \`clear 0\` on an item allows it.`,
    ...ADJACENCY_NEVER.map(rule => (rule.relation === 'inside'
      ? `${capital(roomsOf(rule))} is never reached only through ${kindsWords(rule.hosts)}: give it a door from a hall, the entry or another room (adjacency-inside).`
      : `${capital(roomsOf(rule))} door never opens straight onto ${kindsWords(rule.hosts)} (adjacency-opens-onto).`)),
    `Fine: ${ADJACENCY_FINE.map(rule => `${roomsOf(rule)} reached through ${kindsWords(rule.hosts)}`).join('; ')}.`,
    `A plan is also checked by rule sets: core always, then ${DEFAULT_RULE_SETS.join(' and ')} unless it picks others with \`rules commercial\` or \`rules feng-shui\`. ${BUILT_IN_RULES.filter(set => set.name === 'core' || DEFAULT_RULE_SETS.includes(set.name)).flatMap(set => set.rules).filter(rule => rule.message && (rule.level === 'error' || rule.level === 'warn')).map(rule => `${rule.message ?? ''} (${rule.id}).`).join(' ')}`,
  ];
}
