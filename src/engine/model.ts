import { belongsIn, CATALOG_BY_KEYWORD, PAINT_COLORS, KIND_NAME, SITE_FEATURES, familyOf, isRoomSubkind, subkindFromName, type CatalogEntry, type RoomKind, type RoomSubkind, type SiteFeature, type Clearance, FRONTS, ITEM_HOSTS, type Front } from './catalog.ts';
import type { Statement, Token } from './parse.ts';
import { facing, insetPolygon } from './geometry.ts';
import { pitchOf } from './roof.ts';
import type { StairOptions, StairType } from './stairs.ts';
import {
  CEILING_MATERIALS, CLADDING_MATERIALS, DOCUMENT_SPEC, FACADE_MATERIALS, FLOOR_MATERIALS, GROUND_MATERIALS, ROOF_MATERIALS, ROOF_TYPES, ITEM_GROUPS, ITEM_KEYWORDS, WALL_MATERIALS, keywordSpec, findProp, SIDES, SPACE_KEYWORDS,
  type KeywordSpec, type PropSpec, valuesSpec, attributeOf, holdsChild,
} from './schema.ts';
import { formatDimension, parseAngle, parseLength, type DocUnits, type LengthUnit } from './units.ts';
import { STAIR_MATERIALS, STAIR_TYPES, type StairMaterial } from './stairs.ts';

/** info: a spacing tip; nothing is wrong with the plan. */
/** Whether an item lives on a wall: wall devices, cabinets and hoods, a hung TV or mirror. */
export const hangsOnWall = (item: Item): boolean => item.entry.mount === 'wall' || !!item.entry.onWall || !!(item.style && item.entry.styles?.[item.style]?.onWall);

export type Severity = 'error' | 'warn' | 'info';
export interface Diagnostic {
  readonly severity: Severity;
  readonly line: number;
  readonly message: string;
  /** Set on design-rule findings: a built-in check's DiagnosticCode (`rules.ts`) or a rule's id (`ruleLanguage.ts`). */
  readonly code?: string;
}

export type Side = (typeof SIDES)[number];
/** A material keyword from the catalog. */
export type Finish = string;

/** A length, a share of the whole (50%), or fill (to the far side). */
export type Measure = { readonly kind: 'fixed'; readonly value: number } | { readonly kind: 'percent'; readonly value: number } | { readonly kind: 'fill' };

export interface FlooringZone {
  readonly line: number;
  readonly material: Finish;
  readonly width: Measure;
  readonly depth: Measure;
  readonly x: Measure;
  readonly y: Measure;
}

export interface WallFinish {
  readonly line: number;
  readonly side: Side;
  readonly material: Finish;
  /** null: the whole wall. */
  readonly width: Measure | null;
  readonly at: Measure;
  readonly height: number | null;
  /** Paint colour (#rrggbb) over the material; null: the material's own colour. */
  readonly color: string | null;
  /** A screen of vertical slats (a facade) rather than a solid face. */
  readonly slats: boolean;
}
/** Something standing out of a roof slope: a dormer window, or a gable breaking out over the wall. */
export interface RoofExtra { readonly line: number; readonly kind: 'dormer' | 'crossgable'; readonly side: Side; readonly width: number; readonly at: number | null }
export type SpaceKind = 'room' | 'stair' | 'void' | 'balcony';
export type Point = readonly [number, number];

export type SizeSpec =
  | { readonly kind: 'fixed'; readonly value: number; readonly unit: LengthUnit; readonly tokens: readonly Token[] }
  /** Of what the room or group sits in: the floor, or its group. */
  | { readonly kind: 'percent'; readonly value: number; readonly tokens: readonly Token[] }
  | { readonly kind: 'share'; readonly weight: number };
export const SHARE_ONE: SizeSpec = { kind: 'share', weight: 1 };

export interface Plot {
  readonly line: number;
  readonly sides: readonly number[];
  /** Clear space kept inside each side of the plot. */
  readonly setback: Readonly<Record<Side, number>>;
  readonly polygon: readonly Point[] | null;
  readonly isRectangle: boolean;
  /** Where the outline ends when it does not close. */
  readonly gapEnd: Point | null;
  /** A wall around the plot, with its finishes, lamps and fences. */
  readonly boundary: BoundarySpec | null;
  /** What covers the plot where nothing else is. */
  readonly ground: Finish;
}

export type SideOrAll = Side | 'all';
export interface Roof {
  readonly line: number;
  readonly extras: readonly RoofExtra[];
  readonly type: 'gable' | 'hip' | 'shed' | 'flat';
  /** Rise per foot of run. */
  readonly pitch: number;
  readonly ridge: 'n-s' | 'e-w' | null;
  /** A shed roof slopes down toward this side. */
  readonly slope: Side;
  readonly overhang: number;
  readonly parapet: number;
  readonly material: Finish;
  readonly color: string | null;
  /** A flat roof with a railing instead of a parapet. */
  readonly rail: 'glass' | 'metal' | null;
}
export interface BoundarySpec {
  readonly line: number;
  readonly height: number;
  readonly thickness: number;
  /** Finish of the whole wall, and per side (later lines win). */
  readonly material: Finish;
  readonly color: string | null;
  readonly walls: readonly { readonly line: number; readonly side: SideOrAll; readonly material: Finish; readonly color: string | null }[];
  readonly lamps: readonly { readonly line: number; readonly side: SideOrAll; readonly every: number }[];
  readonly fences: readonly { readonly line: number; readonly side: SideOrAll; readonly height: number; readonly color: string | null }[];
  /** Sloped strips outside a side, falling `drop` over `reach`. */
  readonly aprons: readonly { readonly line: number; readonly side: SideOrAll; readonly reach: number; readonly drop: number }[];
  /** Stretches left open (`open n`): the whole side, or a width `at` an offset (null: centred). */
  readonly gaps: readonly { readonly line: number; readonly side: Side; readonly width: number | null; readonly at: number | null }[];
}

export interface ColumnGrid {
  readonly line: number;
  readonly size: number;
  readonly span: number;
  readonly baseFloorLabel: string | null;
  /** Longest slab span between supports before the structure check warns. */
  readonly maxSpan: number | null;
  /** A regular grid, x and y spacing: columns at every crossing instead of on the walls. */
  readonly grid: { readonly x: number; readonly y: number } | null;
}
/** size null: the building's column size. */
export interface ExtraColumn { readonly line: number; readonly x: number; readonly y: number; readonly name: string | null; readonly size: number | null }
/** A size for grid columns by name: one crossing ("B3") or a whole grid line ("B", "3"). */
export interface ColumnResize { readonly line: number; readonly grid: string; readonly size: number }
/** A beam between two named columns of a building. */
export interface Beam { readonly line: number; readonly from: string; readonly to: string }

/** How you get up to an entrance on a raised building; reach null: worked out from the rise. */
export interface Access { readonly way: 'steps' | 'ramp'; readonly reach: number | null }

export interface Opening {
  readonly access: Access | null;
  readonly type: 'window' | 'door' | 'open' | 'glass';
  readonly style: DoorStyle;
  /** The way into the building. */
  readonly entrance: boolean;
  readonly statement: Statement;
  readonly line: number;
  readonly side: Side | null;
  readonly sideToken: Token | null;
  readonly width: number | null;
  readonly at: number | null;
  readonly atToken: Token | null;
  readonly hinge: 'l' | 'r';
  readonly swing: 'in' | 'out';
  readonly sill: number | null;
  readonly height: number | null;
  /** Door leaf material and paint (3D). */
  readonly material: string;
  readonly color: string | null;
  /** Window frame and grill (3D). */
  readonly frame: string;
  readonly grill: 'bars' | 'grid' | null;
  /** A slab over it outside, this deep. */
  readonly canopy: number | null;
  /** A band framing it outside. */
  readonly surround: Finish | null;
}

export const DOOR_STYLES = ['hinged', 'double', 'french', 'sliding', 'pocket', 'barn', 'bifold', 'pivot', 'garage', 'glass'] as const;
export type DoorStyle = (typeof DOOR_STYLES)[number];

export type Placement =
  | { readonly mode: 'at'; readonly x: number; readonly y: number; readonly from: Corner }
  | { readonly mode: 'against'; readonly side: Side; readonly along: number | null; /** How far out from the wall (default 0). */ readonly off?: number; /** Pushed to this end of the wall; `along` then counts from it. */ readonly end?: Side }
  | { readonly mode: 'center' };

export type Rotation = 0 | 90 | 180 | 270;

export interface Item {
  /** Written under a counter or cabinet: it is set into it. */
  readonly setIn: boolean;
  /** A cabinet's bays, left to right; empty for the usual doors. */
  readonly fronts: readonly Front[];
  /** A wardrobe's top cupboards: their height, or null. */
  readonly loft: number | null;
  readonly entry: CatalogEntry;
  readonly statement: Statement;
  readonly line: number;
  readonly label: string;
  readonly width: number;
  readonly depth: number;
  /** `fill` width: as long as the wall it stands against (or the room). */
  readonly fillWidth: boolean;
  /** The named size it was given (sofa sectional, table round). */
  readonly variant: string | null;
  readonly placement: Placement;
  readonly rotation: Rotation | null;
  /** Tokens of against/at/center (keys and values), replaced when the item is dragged. */
  readonly placementTokens: readonly Token[];
  readonly rotationTokens: readonly Token[];
  /** A wall device on the outside face (a facade light). */
  readonly outside: boolean;
  /** Lined up along the wall it is against, in the order written, this far after the one before (or the corner). */
  readonly align: 'start' | 'center' | 'end' | null;
  readonly gap: number;
  readonly count: number;
  /** The look picked (`style`), or the first; null for items without looks. */
  readonly style: string | null;
  /** Its paint colour (#rrggbb). */
  readonly color: string | null;
  /** Free space it wants (spacing tips); null: none. `clearOverride` is what `clear` wrote. */
  readonly clearance: Clearance | null;
  readonly clearOverride: number | null;
  /** `. overlap ok`: an overlap with it is meant, not a fault. */
  readonly overlapOk: boolean;
}

export interface Space {
  readonly type: 'space';
  readonly kind: SpaceKind;
  readonly statement: Statement;
  readonly line: number;
  readonly label: string;
  readonly width: SizeSpec | null;
  readonly depth: SizeSpec | null;
  /** Floor material of the whole room. */
  readonly finish: Finish | null;
  readonly flooring: readonly FlooringZone[];
  readonly wallFinishes: readonly WallFinish[];
  /** Outside faces of its exterior walls (a stone pillar, a wood panel). */
  readonly facades: readonly WallFinish[];
  /** Walls this room insists on (a stretch or a whole side), standing where a neighbour's `open` would remove them. */
  readonly solidWalls: readonly { readonly line: number; readonly side: Side; readonly width: Measure | null; readonly at: Measure }[];
  /** Extra height of its walls and flat roof above the floor's: a taller volume. */
  readonly raise: number;
  /** How far this room's floor stands above (+) or below (−) the storey floor, in feet. */
  readonly floorLevel: number;
  /** What closes it above instead of the slab or roof: a grating, a skylight, or nothing. */
  readonly top: 'grill' | 'glass' | 'none' | null;
  /** How many floors above stay open over it (a void on each): 1 for double height. */
  readonly rises: number;
  /** Written as `open top`: no ceiling, and open to the sky when no floor is above. */
  readonly openTop: boolean;
  /** How far the floor above reaches into the opening, per side, and the balustrade on that edge. */
  readonly ledges: readonly { readonly line: number; readonly side: Side; readonly width: number; readonly rail: 'glass' | 'metal' | 'grill' | null }[];
  /** Low walls: their height, and what fills the rest above. */
  readonly halfWalls: readonly { readonly line: number; readonly side: Side; readonly height: number; readonly width: Measure | null; readonly at: Measure; readonly above: 'grill' | 'glass' | null }[];
  /** A balcony with a roof over it, and posts at its outer corners. */
  readonly covered: boolean;
  readonly posts: 'square' | 'round' | 'classical' | null;
  readonly ceiling: { readonly material: Finish; readonly height: number | null; readonly color: string | null } | null;
  /** What the room is for, written as kind or read from its name: its family (what the catalog and adjacency go by), and its `subkind`, which may be narrower (a toilet is a bath). */
  readonly roomKind: RoomKind;
  readonly subkind: RoomSubkind;
  readonly steps: number | null;
  readonly up: Side | null;
  readonly stairType: StairType;
  readonly stairOptions: StairOptions;
  /** Its own roof (a lean-to on a wing that has no floor over it). */
  readonly roof: Roof | null;
  /** What the space under a stair is: filled, free, or walled in. */
  readonly under: 'solid' | 'open' | 'enclosed';
  /** The room built under a stair, filling its high part. */
  readonly below: Space | null;
  /** Floating treads, and the balustrade on the flights' open edges. */
  readonly openRisers: boolean;
  readonly stairRail: 'glass' | 'metal' | 'grill' | null;
  readonly stairMaterial: StairMaterial | null;
  readonly openings: readonly Opening[];
  readonly items: readonly Item[];
  /** Pinned position (floor coordinates); null = first spot where it fits. */
  readonly at: PinnedPosition | null;
  /** A balcony outside the floor: the side it hangs off and its offset along it (null: centred). */
  readonly outside: { readonly side: Side; readonly offset: number | null } | null;
}

/** Which corner of what holds it a position is measured from. */
export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export interface PinnedPosition { readonly x: number; readonly y: number; readonly from: Corner; readonly xToken: Token; readonly yToken: Token }

export interface SiteItem {
  readonly feature: SiteFeature;
  readonly statement: Statement;
  readonly line: number;
  readonly label: string;
  readonly width: SizeSpec | null;
  readonly depth: SizeSpec | null;
  /** Plot coordinates; null = first free spot outside the building. */
  readonly at: PinnedPosition | null;
  /** Cars on it, placed relative to it. */
  readonly items: readonly Item[];
  /** Features standing on it (a tree on the lawn), `at` relative to its corner. */
  readonly children: readonly SiteItem[];
}

export type Construction = 'wood' | 'masonry' | 'concrete' | 'steel';

/** What a construction type implies, unless the plan says otherwise. Thicknesses and spans in feet. */
export const CONSTRUCTION_DEFAULTS: Readonly<Record<Construction, { readonly wall: number; readonly inner: number; readonly maxSpan: number; readonly needsColumns: boolean }>> = {
  wood: { wall: 0.5, inner: 0.375, maxSpan: 14, needsColumns: false },
  masonry: { wall: 0.75, inner: 0.375, maxSpan: 16, needsColumns: false },
  concrete: { wall: 0.75, inner: 0.375, maxSpan: 18, needsColumns: true },
  steel: { wall: 0.67, inner: 0.375, maxSpan: 30, needsColumns: true },
};

export interface Building {
  readonly line: number;
  readonly label: string;
  readonly construction: Construction;
  readonly columns: ColumnGrid | null;
  readonly extraColumns: readonly ExtraColumn[];
  /** Grid columns given their own size, in order: a later one wins. */
  readonly resized: readonly ColumnResize[];
  readonly beams: readonly Beam[];
  /** Slab span the structure check allows. */
  readonly maxSpan: number;
  /** Height of the base the building stands on, with steps up to its entrances. */
  readonly plinth: number;
}

/** A layout area holding rooms (and blocks): it only steers placement, it draws nothing. */
export interface Block {
  readonly type: 'block';
  readonly statement: Statement;
  readonly line: number;
  readonly label: string;
  readonly width: SizeSpec | null;
  readonly depth: SizeSpec | null;
  readonly flow: 'across' | 'down' | null;
  /** Pinned position inside its floor or outer block. */
  readonly at: PinnedPosition | null;
  readonly members: readonly (Space | Block)[];
}

export interface Floor {
  readonly statement: Statement;
  readonly line: number;
  /** Index into the document's buildings. */
  readonly building: number;
  /** 0 the ground floor, 1 and up above it, -1 and down for basements. */
  readonly level: number;
  readonly label: string;
  readonly width: number;
  readonly depth: number;
  /** Thickness of the outside walls: in general, and per side (a side may be given its own). */
  readonly exteriorWall: number;
  readonly exteriorWalls: Readonly<Record<Side, number>>;
  readonly partition: number;
  /** Plot coordinates of its top-left corner. */
  readonly at: { readonly x: number; readonly y: number };
  readonly storeyHeight: number;
  /** What reaches past the floor below hangs on an engineered frame instead of columns. */
  readonly cantilever: boolean;
  /** Outside finish of the exterior walls (its own, or its building's), and its paint colour. */
  readonly cladding: Finish | null;
  readonly claddingColor: string | null;
  /** The roof over this floor (its own, or its building's on the top floor). */
  readonly roof: Roof | null;
  readonly widthToken: Token | null;
  readonly depthToken: Token | null;
  /** Every room, those inside blocks too. */
  readonly spaces: readonly Space[];
  /** What is placed, in order: pinned first, then the rest as written; blocks hold their own. */
  readonly order: readonly (Space | Block)[];
  /** Outer outline in floor coordinates when the floor follows the plot (shape plot); null for a rectangle. */
  readonly outline: readonly Point[] | null;
}

export interface Gate {
  readonly line: number;
  readonly label: string;
  readonly side: Side;
  readonly width: number;
  readonly at: number | null;
  readonly role: 'main' | 'back' | 'service' | null;
  readonly style: 'swing' | 'sliding';
  readonly color: string | null;
  /** How far a ramp reaches out of the gate, or null for none. */
  readonly ramp: number | null;
}

export interface FloorplanDocument {
  readonly units: DocUnits;
  readonly plot: Plot | null;
  readonly buildings: readonly Building[];
  /** Every building's floors, building by building, lowest level first. */
  readonly floors: readonly Floor[];
  readonly site: readonly SiteItem[];
  readonly gates: readonly Gate[];
}

// ------------------------------------------------------------------ reading statements against the schema

/** values: as written, in order; named: each by its value's name (a value may be left out, or given on a line under the option). */
interface PropUse { readonly key: Token; readonly values: readonly Token[]; readonly named: ReadonlyMap<string, Token>; readonly spec: PropSpec }
interface ReadStatement {
  readonly positional: readonly Token[];
  readonly props: ReadonlyMap<string, PropUse>;
  readonly elements: readonly Statement[];
}

class BuildContext {
  readonly diagnostics: Diagnostic[] = [];
  readonly units: DocUnits;
  /** Preset name → its lines, read before the plot. */
  readonly presets = new Map<string, readonly Statement[]>();
  constructor(units: DocUnits) { this.units = units; }
  error(line: number, message: string): void { this.diagnostics.push({ severity: 'error', line, message }); }
  warn(line: number, message: string): void { this.diagnostics.push({ severity: 'warn', line, message }); }
  length(token: Token | undefined, what: string, line: number): number | null {
    const parsed = token ? parseLength(token.text, this.units) : null;
    if (!parsed) { this.error(token?.line ?? line, `${what} needs a length like 12ft, 4'6" or 3.5m${token ? ` (got "${token.text}")` : ''}.`); return null; }
    return parsed.value;
  }
  dimension(feet: number): string { return formatDimension(feet, this.units); }
  /** A named or hex colour as #rrggbb. */
  color(token: Token | undefined, line: number): string | null {
    if (!token) return null;
    const named = PAINT_COLORS[token.text.toLowerCase()];
    if (named) return named;
    const hex = HEX.exec(token.text)?.[1];
    if (hex) return `#${(hex.length === 3 ? [...hex].map(c => c + c).join('') : hex).toLowerCase()}`;
    this.error(token.line ?? line, `"${token.text}" is not a colour. Use a name (${Object.keys(PAINT_COLORS).slice(0, 6).join(', ')}…) or hex like "#8fa89b".`);
    return null;
  }
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const isColorWord = (text: string): boolean => text.toLowerCase() in PAINT_COLORS || HEX.test(text);

function closest(word: string, candidates: readonly string[]): string | null {
  let best: string | null = null, bestDistance = 3;
  for (const candidate of candidates) {
    const distance = editDistance(word, candidate);
    if (distance < bestDistance) { bestDistance = distance; best = candidate; }
  }
  return best;
}
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j] ?? 0;
      row[j] = Math.min((row[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length] ?? 0;
}

const valueLooksLike = (token: Token, spec: PropSpec, index: number, units: DocUnits): boolean => {
  const value = spec.values[Math.min(index, spec.values.length - 1)];
  if (!value || token.quoted) return (value?.kind === 'name' || value?.kind === 'color') && token.quoted;
  if (value.kind === 'color') return isColorWord(token.text);
  if (value.kind === 'length' || value.kind === 'size') return parseLength(token.text, units) !== null || token.text === '/' || /deg$|°$/.test(token.text) || (value.choices ?? []).includes(token.text.toLowerCase()) || /^\d*\.?\d+%$/.test(token.text);
  if (value.kind === 'choice') return (value.choices ?? []).includes(token.text.toLowerCase());
  if (value.kind === 'count' || value.kind === 'angle') return /^\d/.test(token.text);
  return true;
};

/** Splits a statement into positional values, props (inline or on their own lines) and element children. */
function readStatement(statement: Statement, spec: KeywordSpec, context: BuildContext): ReadStatement {
  // A keyword without a label takes a quoted word as a value (columns base "Ground"); a `. name` line is not one.
  const nameLine = statement.children.find(child => child.mark && child.keyword === 'name');
  if (nameLine && spec.label === 'none') context.error(nameLine.line, `A ${spec.name} has no name.`);
  const inline = spec.label === 'none' && statement.labelToken && statement.labelToken.line === statement.line
    ? [...statement.args, statement.labelToken].sort((a, b) => a.start - b.start)
    : [...statement.args];
  const streams: Token[][] = [inline];
  const elements: Statement[] = [];
  const nestedValues = new Map<string, readonly Statement[]>();
  for (const child of statement.children) {
    if (child === nameLine) continue;
    const childProp = attributeOf(spec, child.keyword, !!child.mark, child.args[0]?.text);
    const isElement = holdsChild(spec, child.keyword);
    // A line starting with `.` sets attributes (several may share it); a line without one is a thing of its own.
    if (child.mark && !childProp) {
      context.error(child.line, `"${child.keyword}" is not an attribute of ${spec.name === 'document' ? 'the top level' : `a ${spec.name}`}.${isElement ? ` It is a thing of its own here: drop the ".".` : ` Its attributes: ${spec.props.map(p => p.name).join(', ')}.`}`);
    } else if (childProp) {
      if (!child.mark && spec.name !== 'document') context.warn(child.line, `An attribute line starts with ".":  . ${child.keyword}${child.args.length ? ' …' : ''}  (Beautify adds it).`);
      streams.push([child.keywordToken, ...(child.labelToken ? [child.labelToken] : []), ...child.args]);
      if (child.children.length) nestedValues.set(childProp.name, child.children);
    } else if (isElement) {
      elements.push(child);
    } else {
      const allowed = [...spec.children, ...spec.props.map(p => p.name)];
      const suggestion = closest(child.keyword, allowed);
      const elsewhere = keywordSpec(child.keyword);
      context.error(child.line, elsewhere
        ? `"${child.keyword}" cannot go inside ${spec.name === 'document' ? 'the top level' : `a ${spec.name}`}. ${placementHint(elsewhere.name)}`
        : `Unknown "${child.keyword}".${suggestion ? ` Did you mean "${suggestion}"?` : ''} Here you can use: ${allowed.join(', ')}.`);
    }
  }
  const positional: Token[] = [];
  const props = new Map<string, PropUse>();
  for (const stream of streams) {
    for (let index = 0; index < stream.length; index++) {
      const token = stream[index];
      if (!token) continue;
      const propSpec = token.quoted ? undefined : findProp(spec, token.text);
      if (!propSpec) { positional.push(token); continue; }
      const repeats = propSpec.values.some(v => v.repeat);
      const values: Token[] = [];
      const named = new Map<string, Token>();
      // Each word fills the first value it fits; an optional value that does not fit is left out.
      for (let slot = 0; repeats || slot < propSpec.values.length;) {
        const next = stream[index + 1], at = Math.min(slot, propSpec.values.length - 1);
        // A word that is also an option's name is a value when this option expects exactly that word (align center).
        const expectedChoice = propSpec.values[at]?.kind === 'choice';
        if (!next || (!next.quoted && findProp(spec, next.text) && !(expectedChoice && valueLooksLike(next, propSpec, at, context.units)))) break;
        if (valueLooksLike(next, propSpec, at, context.units)) {
          values.push(next);
          const name = propSpec.values[at]?.name;
          if (name && !named.has(name)) named.set(name, next);
          index++;
          slot++;
          continue;
        }
        if (!repeats && propSpec.values[slot]?.optional) { slot++; continue; }
        // Quotes are for names only: kind bath, not kind "bath".
        if (next.quoted && valueLooksLike({ ...next, quoted: false }, propSpec, at, context.units)) {
          context.error(next.line, `Quotes are only for names: write  ${propSpec.name} ${next.text}`);
          index++;
          slot++;
          named.set(propSpec.values[at]?.name ?? '', next);
          values.push({ ...next, quoted: false });
          continue;
        }
        break;
      }
      const required = propSpec.values.filter(v => !v.optional && !v.repeat).length;
      if (values.length < required && !nestedValues.has(propSpec.name)) {
        const next = stream[index + 1], wanted = propSpec.values[values.length];
        const hint = wanted?.kind === 'color' ? `: a colour name (${Object.keys(PAINT_COLORS).slice(0, 6).join(', ')}…) or hex like "#8fa89b"` : wanted?.name === 'pitch' ? ': a rise per 12 like 6/12, or an angle like 30deg' : '';
        context.error(token.line, `"${propSpec.name}" needs ${propSpec.values.filter(v => !v.optional).map(v => v.name.toUpperCase()).join(' ')}${next && !findProp(spec, next.text) ? ` (got "${next.text}")` : ''}${hint}.`);
      }
      const earlier = props.get(propSpec.name)?.values[0], later = values[0];
      // `curve start` and `curve end` together mean both ends.
      if (propSpec.name === 'curve' && earlier && later && earlier.text.toLowerCase() !== later.text.toLowerCase()) values[0] = { ...later, text: 'both' };
      else if (props.has(propSpec.name)) context.warn(token.line, `"${propSpec.name}" is set twice; the last one wins.`);
      props.set(propSpec.name, { key: token, values, named, spec: propSpec });
    }
  }
  // An option's values written as lines under it, by name: wall, then thickness 4.5in.
  for (const [name, lines] of nestedValues) {
    const use = props.get(name);
    if (!use) continue;
    const inner = valuesSpec(use.spec), named = new Map(use.named);
    for (const line of lines) {
      const value = findProp(inner, line.keyword);
      if (value && !line.mark) context.warn(line.line, `A value line starts with ".":  . ${line.keyword} …  (Beautify adds it).`);
      if (!value) { context.error(line.line, `"${line.keyword}" is not part of "${name}". Under it: ${inner.props.map(each => each.name).join(', ')}.`); continue; }
      const token = line.args[0] ?? line.labelToken;
      const index = use.spec.values.findIndex(each => each.name === value.name);
      if (!token || !valueLooksLike(token, use.spec, index, context.units)) { context.error(line.line, `"${value.name}" needs a ${value.values[0]?.kind === 'choice' ? `choice (${value.values[0].choices?.join(', ')})` : value.values[0]?.kind ?? 'value'}.`); continue; }
      if (named.has(value.name)) context.warn(line.line, `"${value.name}" is set twice; the last one wins.`);
      named.set(value.name, token);
      for (const nested of line.children) context.error(nested.line, `"${line.keyword}" takes no nested lines.`);
    }
    const values = use.spec.values.flatMap(each => { const token = named.get(each.name); return token ? [token] : []; });
    props.set(name, { ...use, values, named });
  }
  // Values given as lines of their own go back to their place on the main line.
  spec.positional.forEach((value, index) => {
    const use = props.get(value.name), given = use?.values[0];
    if (!use || !given || use.spec.ofValue !== 'merge') return;
    if (index > positional.length) { context.error(use.key.line, `Give the ${spec.positional[positional.length]?.name} too: "${value.name}" comes after it.`); return; }
    if (index < positional.length) context.warn(use.key.line, `"${value.name}" is set twice; the last one wins.`);
    positional[index] = given;
  });
  return { positional, props, elements };
}

/** The options a statement writes, inline or on their own lines, read exactly as the compiler reads them. */
export function optionsWritten(statement: Statement, spec: KeywordSpec, units: DocUnits): ReadonlyMap<string, { readonly key: Token }> {
  return readStatement(statement, spec, new BuildContext(units)).props;
}

function placementHint(keyword: string): string {
  const parents: Record<string, string> = {
    floor: 'Floors go inside the plot: indent this line under plot.', plot: 'The plot is the top level.', units: 'units goes at the top level.',
    columns: 'Columns belong to the building: put this line under plot, so every floor shares them.',
    column: 'Put extra columns under plot.',
    space: 'Spaces go inside a floor.', stair: 'Stairs go inside a floor.',
    void: 'Voids go inside a floor.', balcony: 'Balconies go inside a floor.',
    window: 'Windows go inside a space.', door: 'Doors go inside a space.', open: 'Openings go inside a space.',
    roof: 'A roof goes under a building or a floor, or inside a room for that wing alone.',
  };
  if (SITE_FEATURES.some(feature => feature.keyword === keyword)) return `${keyword} goes on the plot: indent it under plot.`;
  const entry = CATALOG_BY_KEYWORD.get(keyword);
  if (entry) return `${keyword} is ${entry.layer}: put it under a "${entry.layer}" line inside a space.`;
  if ((ITEM_GROUPS as readonly string[]).includes(keyword)) return `"${keyword}" goes inside a space.`;
  return parents[keyword] ?? `${keyword} goes inside a space.`;
}

function asSide(token: Token | undefined): Side | null {
  const lower = token?.text.toLowerCase();
  return lower && (SIDES as readonly string[]).includes(lower) ? (lower as Side) : null;
}

function parseSize(token: Token, units: DocUnits): SizeSpec | null {
  const lower = token.text.toLowerCase();
  if (lower === 'fill' || lower === '_' || lower === 'auto') return SHARE_ONE;
  const parsed = parseLength(token.text, units);
  return parsed ? { kind: 'fixed', value: parsed.value, unit: parsed.unit, tokens: [token] } : null;
}

function extraPositional(context: BuildContext, tokens: readonly Token[], from: number, what: string): void {
  for (const token of tokens.slice(from)) context.error(token.line, `Unexpected "${token.text}" on ${what}.`);
}

// ------------------------------------------------------------------ builders

export function buildDocument(statements: readonly Statement[]): { document: FloorplanDocument; diagnostics: Diagnostic[] } {
  let units: DocUnits = 'ft';
  const pre = new BuildContext('ft');
  for (const statement of statements) {
    if (statement.keyword !== 'units') continue;
    const value = statement.args[0]?.text.toLowerCase();
    if (value === 'ft' || value === 'm') units = value;
    else pre.error(statement.line, 'units must be ft or m.');
  }
  const context = new BuildContext(units);
  context.diagnostics.push(...pre.diagnostics);
  const checkQuotes = (each: Statement): void => {
    for (const token of [each.labelToken, ...each.args]) {
      if (!token?.unclosed) continue;
      // The likely intent: the name ends before the first number.
      const name = /^(.*?)\s+(?=[\d.]+(%|ft|m|in|'|")?(\s|$)|fill\b)/.exec(token.text)?.[1];
      context.error(token.line, `The name "${token.text} has no closing quote, so the rest of the line became part of it.${name ? ` Write  ${each.keyword} "${name}" ${token.text.slice(name.length).trim()}` : ''}`);
    }
    each.children.forEach(checkQuotes);
  };
  statements.forEach(checkQuotes);
  const root = readStatement({ keyword: 'document', keywordToken: { text: '', quoted: false, line: -1, start: 0, end: 0 }, line: -1, lastLine: -1, indentWidth: -1, label: null, labelToken: null, args: [], children: [...statements], mark: null }, DOCUMENT_SPEC, context);

  for (const statement of root.elements) {
    const spec = keywordSpec(statement.keyword);
    if (spec?.name !== 'preset') continue;
    if (!statement.label) { context.error(statement.line, 'A preset needs a name:  preset "Luxury room"'); continue; }
    if (context.presets.has(statement.label)) context.warn(statement.line, `Preset "${statement.label}" is defined twice; this one wins.`);
    context.presets.set(statement.label, readStatement(statement, spec, context).elements);
  }

  let plot: Plot | null = null;
  const site: SiteItem[] = [];
  const gates: Gate[] = [];
  const plotChildren: Statement[] = [];
  for (const statement of root.elements) {
    const plotSpec = keywordSpec(statement.keyword);
    if (plotSpec?.name !== 'plot') continue;
    if (plot) context.warn(statement.line, 'A second plot replaces the first.');
    const read = readStatement(statement, plotSpec, context);
    plot = buildPlot(statement, read, context);
    plotChildren.push(...read.elements);
  }
  if (!plot && statements.some(statement => statement.keyword !== 'units')) context.error(0, 'Start with the plot: plot 50ft 70ft, with buildings or floors indented under it.');
  const explicit = plotChildren.filter(statement => keywordSpec(statement.keyword)?.name === 'building');
  const loose = plotChildren.filter(statement => ['columns', 'column', 'floor', 'basement'].includes(keywordSpec(statement.keyword)?.name ?? ''));
  if (explicit.length && loose.length) for (const statement of loose) context.error(statement.line, `This plot has buildings: put "${statement.keyword}" inside one of them.`);
  const buildings: Building[] = [];
  const floors: Floor[] = [];
  const setback = plot?.setback ?? { n: 0, e: 0, s: 0, w: 0 };
  const addBuilding = (line: number, label: string, construction: Construction, at: { x: number; y: number }, children: readonly Statement[], cladding: { material: Finish | null; color: string | null } = { material: null, color: null }, plinth = 0): void => {
    const index = buildings.length;
    let columns: ColumnGrid | null = null;
    let roof: Roof | null = null;
    const extraColumns: ExtraColumn[] = [];
    const resized: ColumnResize[] = [];
    const beams: Beam[] = [];
    const above: Floor[] = [], below: Floor[] = [];
    for (const statement of children) {
      const spec = keywordSpec(statement.keyword);
      if (!spec) continue;
      if (spec.name === 'columns') {
        if (columns) context.warn(statement.line, 'Columns are already defined for this building; this one wins.');
        columns = buildColumns(statement, readStatement(statement, spec, context), context);
      } else if (spec.name === 'column') {
        const read = readStatement(statement, spec, context);
        const [xToken, yToken] = read.positional;
        const sizeUse = read.props.get('size');
        const size = sizeUse ? context.length(sizeUse.values[0], 'size', sizeUse.key.line) : null;
        extraPositional(context, read.positional, 2, 'column');
        // No x y: the name is a grid column or grid line to resize.
        if (!xToken && statement.label !== null && sizeUse) {
          if (size !== null) resized.push({ line: statement.line, grid: statement.label, size });
          continue;
        }
        if (!xToken && statement.label !== null) { context.error(statement.line, `column "${statement.label}" needs x y, or a size to resize grid column or line "${statement.label}":  column "${statement.label}" size 36in`); continue; }
        const x = context.length(xToken, 'column x', statement.line), y = context.length(yToken, 'column y', statement.line);
        const local = read.props.get('from')?.values[0]?.text.toLowerCase() === 'building';
        if (x !== null && y !== null) extraColumns.push({ line: statement.line, x: x + (local ? at.x : 0), y: y + (local ? at.y : 0), name: statement.label, size });
      } else if (spec.name === 'beam') {
        const read = readStatement(statement, spec, context);
        const [from, to] = read.positional;
        if (!from || !to) context.error(statement.line, 'beam needs two column names, e.g.  beam "C1" "C2"');
        else beams.push({ line: statement.line, from: from.text, to: to.text });
        extraPositional(context, read.positional, 2, 'beam');
      } else if (spec.name === 'roof') {
        if (roof) context.warn(statement.line, 'This building already has a roof; this one wins.');
        roof = buildRoof(statement, context);
      }
    }
    for (const storey of expandStoreys(children.filter(statement => isStorey(statement)), context)) {
      if (storey.spec.name === 'floor') above.push(buildFloor(storey.statement, storey.spec, { index, at, construction, level: above.length, cladding }, plot, context, storey.read, storey.label));
      else below.push(buildFloor(storey.statement, storey.spec, { index, at, construction, level: -(below.length + 1), cladding }, plot, context, storey.read, storey.label));
    }
    if (!above.length && !below.length) context.warn(line, `"${label}" has no floor yet:  floor "Ground" 40ft 30ft`);
    if (columns?.baseFloorLabel && ![...above, ...below].some(floor => floor.label === columns?.baseFloorLabel)) {
      context.error(columns.line, `No floor named "${columns.baseFloorLabel}" to place the columns from.`);
    }
    const defaults = CONSTRUCTION_DEFAULTS[construction];
    if (defaults.needsColumns && !columns && above.length) context.warn(line, `A ${construction} frame carries its floors on columns: add  columns 12in span 15ft  to "${label}".`);
    buildings.push({ line, label, construction, columns, extraColumns, resized, beams, maxSpan: columns?.maxSpan ?? (columns?.grid ? Math.max(defaults.maxSpan, columns.grid.x, columns.grid.y) : defaults.maxSpan), plinth });
    // The building's roof covers its top floor, unless that floor has its own.
    const top = above[above.length - 1];
    if (roof && top) above[above.length - 1] = { ...top, roof: top.roof ?? roof };
    else if (roof) context.warn(roof.line, `"${label}" has no floor above ground to put the roof on.`);
    floors.push(...[...below].reverse(), ...above);
  };
  for (const statement of explicit) {
    const spec = keywordSpec('building');
    if (!spec) throw new Error('schema has no building');
    const read = readStatement(statement, spec, context);
    const constructionText = read.props.get('construction')?.values[0]?.text.toLowerCase();
    const construction: Construction = constructionText === 'wood' || constructionText === 'concrete' || constructionText === 'steel' ? constructionText : 'masonry';
    const atUse = read.props.get('at');
    const at = atUse ? { x: context.length(atUse.values[0], 'at x', atUse.key.line) ?? setback.w, y: context.length(atUse.values[1], 'at y', atUse.key.line) ?? setback.n } : { x: setback.w, y: setback.n };
    const claddingUse = read.props.get('cladding');
    const cladding = {
      material: materialFrom(claddingUse?.values[0], CLADDING_MATERIALS, 'cladding', statement.line, context),
      color: context.color(claddingUse?.values[1], statement.line),
    };
    const plinthUse = read.props.get('plinth');
    const plinth = plinthUse ? context.length(plinthUse.values[0], 'plinth', plinthUse.key.line) ?? 0 : 0;
    addBuilding(statement.line, statement.label ?? `Building ${buildings.length + 1}`, construction, at, read.elements, cladding, plinth);
  }
  if (!explicit.length && plot) addBuilding(plot.line, 'Building', 'masonry', { x: setback.w, y: setback.n }, loose);
  const boundaryStatement = plotChildren.find(statement => keywordSpec(statement.keyword)?.name === 'boundary');
  const gateStatements: Statement[] = [];
  if (boundaryStatement && plot) {
    const spec = keywordSpec('boundary');
    if (!spec) throw new Error('schema has no boundary');
    const read = readStatement(boundaryStatement, spec, context);
    plot = { ...plot, boundary: buildBoundary(boundaryStatement, read, context) };
    gateStatements.push(...read.elements.filter(element => keywordSpec(element.keyword)?.name === 'gate'));
    if (plotChildren.filter(statement => keywordSpec(statement.keyword)?.name === 'boundary').length > 1) context.warn(boundaryStatement.line, 'The plot has more than one boundary; the first one is used.');
  }
  for (const statement of [...gateStatements, ...plotChildren]) {
    const spec = keywordSpec(statement.keyword);
    if (spec?.name === 'boundary') continue;
    if (spec?.name === 'gate') {
      const read = readStatement(statement, spec, context);
      const side = asSide(read.positional[0]);
      if (!side) { context.error(statement.line, 'gate needs a plot side, e.g.  gate s 12ft main'); continue; }
      const width = read.positional[1] ? context.length(read.positional[1], 'gate width', statement.line) ?? 12 : 12;
      const atUse = read.props.get('at');
      const role = read.props.has('main') ? 'main' : read.props.has('back') ? 'back' : read.props.has('service') ? 'service' : null;
      gates.push({ line: statement.line, label: statement.label ?? (role ? `${role[0]?.toUpperCase()}${role.slice(1)} gate` : 'Gate'), side, width,
        at: atUse ? context.length(atUse.values[0], 'at', atUse.key.line) : null, role, style: read.props.get('style')?.values[0]?.text.toLowerCase() === 'sliding' ? 'sliding' : 'swing', color: context.color(read.props.get('color')?.values[0], statement.line),
        ramp: read.props.has('ramp') ? (read.props.get('ramp')?.values[0] ? context.length(read.props.get('ramp')?.values[0], 'ramp', statement.line) ?? 4 : 4) : null });
      if (!plot?.boundary) context.warn(statement.line, 'A gate needs a boundary wall: add  boundary 5ft  to the plot and indent the gate under it.');
      continue;
    }
    if (spec?.group === 'site') site.push(buildSiteItem(statement, spec, context));
  }
  if (plot && !floors.length && !explicit.length) context.warn(plot.line, 'No floor yet. Add one under the plot:  floor "Ground" 40ft 30ft');
  return { document: { units, plot, buildings, floors, site, gates }, diagnostics: context.diagnostics };
}

function buildPlot(statement: Statement, read: ReadStatement, context: BuildContext): Plot {
  const sides: number[] = [], angles: number[] = [];
  const sideTokens = [...read.positional, ...(read.props.get('dimensions')?.values ?? [])];
  let readingAngles = false;
  for (const token of sideTokens) {
    if (token.text === '/') { readingAngles = true; continue; }
    if (readingAngles || /(deg|°)$/i.test(token.text)) {
      const angle = parseAngle(token.text);
      if (angle === null) context.error(token.line, `"${token.text}" is not an angle (e.g. 92deg).`); else angles.push(angle);
      continue;
    }
    const value = context.length(token, 'A plot side', statement.line);
    if (value !== null) sides.push(value);
  }
  const setbackUse = read.props.get('setback');
  // CSS margin order: n, then e (and w), then s, then w.
  const values = (setbackUse?.values ?? []).map(token => context.length(token, 'setback', token.line) ?? 0);
  const [n = 0, e = n, s = n, w = e] = values;
  const setback = { n, e, s, w };
  const ground = materialFrom(read.props.get('ground')?.values[0], GROUND_MATERIALS, 'ground', statement.line, context) ?? 'grass';
  const empty = { line: statement.line, sides, setback, polygon: null, isRectangle: false, gapEnd: null, boundary: null, ground };

  if (sides.length === 2 && !angles.length) {
    const [width = 0, depth = 0] = sides;
    return { ...empty, isRectangle: true, polygon: [[0, 0], [width, 0], [width, depth], [0, depth]] };
  }
  if (sides.length < 3) {
    context.error(statement.line, 'A plot needs width and depth (plot 50ft 70ft) or 3+ sides with angles.');
    return empty;
  }
  const cornerAngles = !angles.length && sides.length === 4 ? [90, 90, 90, 90] : angles;
  if (cornerAngles.length !== sides.length) {
    context.error(statement.line, `${sides.length} sides need ${sides.length} corner angles (got ${cornerAngles.length}).`);
    return empty;
  }
  const sum = cornerAngles.reduce((total, angle) => total + angle, 0), expected = (sides.length - 2) * 180;
  if (Math.abs(sum - expected) > 0.05) context.warn(statement.line, `Corner angles add up to ${+sum.toFixed(2)}°; a ${sides.length}-sided plot needs ${expected}°.`);
  // Walk from the top-left corner heading east, turning clockwise by (180° − interior angle) at each corner.
  let x = 0, y = 0, heading = 0;
  const points: [number, number][] = [[0, 0]];
  sides.forEach((sideLength, index) => {
    x += sideLength * Math.cos(heading * Math.PI / 180);
    y += sideLength * Math.sin(heading * Math.PI / 180);
    if (index < sides.length - 1) points.push([x, y]);
    heading += 180 - (cornerAngles[(index + 1) % sides.length] ?? 0);
  });
  const minX = Math.min(...points.map(p => p[0])), minY = Math.min(...points.map(p => p[1]));
  const gap = Math.hypot(x, y);
  if (gap > 0.05) context.warn(statement.line, `The plot outline does not close: the last side ends ${context.dimension(gap)} from the start. Adjust a side or an angle.`);
  const isRectangle = sides.length === 4 && cornerAngles.every(angle => Math.abs(angle - 90) < 1e-6);
  return { ...empty, isRectangle, polygon: points.map(([px, py]) => [px - minX, py - minY] as const), gapEnd: gap > 0.05 ? [x - minX, y - minY] : null };
}

function buildRoof(statement: Statement, context: BuildContext): Roof | null {
  const spec = keywordSpec('roof');
  if (!spec) throw new Error('schema has no roof');
  const read = readStatement(statement, spec, context);
  const typeText = read.positional[0]?.text.toLowerCase();
  const type = typeText === 'hip' || typeText === 'shed' || typeText === 'flat' ? typeText : typeText === 'gable' ? 'gable' : null;
  if (!type) { context.error(statement.line, `roof needs a type: ${ROOF_TYPES.join(', ')} (e.g.  roof gable pitch 6/12).`); return null; }
  extraPositional(context, read.positional, 1, 'roof');
  const pitchUse = read.props.get('pitch');
  const pitch = pitchOf(pitchUse?.values[0]?.text, type);
  if (pitch === null) context.error(pitchUse?.key.line ?? statement.line, `pitch is a rise per 12 like 6/12, or an angle like 30deg (got "${pitchUse?.values[0]?.text ?? ''}").`);
  else if (pitch > 2) context.warn(statement.line, 'That roof is steeper than 24/12 (63°).');
  const optional = (name: string, fallback: number): number => { const use = read.props.get(name); return use ? context.length(use.values[0], name, use.key.line) ?? fallback : fallback; };
  const ridgeText = read.props.get('ridge')?.values[0]?.text.toLowerCase();
  const railText = read.props.get('rail')?.values[0]?.text.toLowerCase();
  if (railText && type !== 'flat') context.warn(statement.line, 'A rail goes on a flat roof.');
  return {
    line: statement.line, type, pitch: pitch ?? 0.5, ridge: ridgeText === 'n-s' || ridgeText === 'e-w' ? ridgeText : null,
    slope: asSide(read.props.get('slope')?.values[0]) ?? 's', overhang: optional('overhang', type === 'flat' ? 0 : 1.5), parapet: optional('parapet', type === 'flat' ? 3 : 0),
    material: materialFrom(read.props.get('material')?.values[0], ROOF_MATERIALS, 'roof', statement.line, context) ?? (type === 'flat' ? 'concrete' : 'shingle'),
    color: context.color(read.props.get('color')?.values[0], statement.line),
    rail: railText === 'glass' || railText === 'metal' ? railText : null,
    extras: read.elements.flatMap((element): RoofExtra[] => {
      const extraSpec = keywordSpec(element.keyword);
      if (extraSpec?.name !== 'dormer' && extraSpec?.name !== 'crossgable') return [];
      const extraRead = readStatement(element, extraSpec, context);
      const side = asSide(extraRead.positional[0]);
      if (!side) { context.error(element.line, `${extraSpec.name} needs a side: n, s, e or w.`); return []; }
      const widthToken = extraRead.positional[1], atUse = extraRead.props.get('at');
      extraPositional(context, extraRead.positional, 2, extraSpec.name);
      if (type === 'flat') { context.warn(element.line, `A ${extraSpec.name} goes on a pitched roof.`); return []; }
      return [{ line: element.line, kind: extraSpec.name, side, width: (widthToken ? context.length(widthToken, 'width', element.line) : null) ?? (extraSpec.name === 'dormer' ? 5 : 12), at: atUse ? context.length(atUse.values[0], 'at', atUse.key.line) : null }];
    }),
  };
}

const BOUNDARY_MATERIALS: readonly string[] = [...new Set([...CLADDING_MATERIALS, ...WALL_MATERIALS])];

function sideOrAll(token: Token | undefined): SideOrAll | null {
  const lower = token?.text.toLowerCase();
  return lower === 'all' ? 'all' : asSide(token);
}

function buildBoundary(statement: Statement, read: ReadStatement, context: BuildContext): BoundarySpec {
  const [heightToken, thicknessToken] = read.positional;
  const height = heightToken ? context.length(heightToken, 'boundary height', statement.line) ?? 5 : 5;
  if (!heightToken) context.error(statement.line, 'boundary needs a height, e.g.  boundary 6ft');
  const thickness = thicknessToken ? context.length(thicknessToken, 'boundary thickness', statement.line) ?? 0.75 : 0.75;
  extraPositional(context, read.positional, 2, 'boundary');
  const walls: BoundarySpec['walls'][number][] = [], lamps: BoundarySpec['lamps'][number][] = [], fences: BoundarySpec['fences'][number][] = [], gaps: BoundarySpec['gaps'][number][] = [], aprons: BoundarySpec['aprons'][number][] = [];
  for (const element of read.elements) {
    const spec = keywordSpec(element.keyword);
    if (!spec || spec.name === 'gate') continue;
    const part = readStatement(element, spec, context);
    if (spec.name === 'open') {
      const side = asSide(part.positional[0] ?? part.props.get('side')?.values[0]);
      if (!side) { context.error(element.line, 'open needs a side of the plot: n, s, e or w, e.g.  open n  or  open n 10ft'); continue; }
      const widthToken = part.props.get('width')?.values[0] ?? part.positional[1], atUse = part.props.get('at');
      gaps.push({ line: element.line, side, width: widthToken ? context.length(widthToken, 'opening width', element.line) : null, at: atUse ? context.length(atUse.values[0], 'at', atUse.key.line) : null });
      continue;
    }
    const side = sideOrAll(part.positional[0]);
    if (!side) { context.error(element.line, `${spec.name} needs a side of the plot: n, s, e, w or all.`); continue; }
    if (spec.name === 'apron') {
      const reach = part.positional[1], drop = part.props.get('drop')?.values[0];
      aprons.push({ line: element.line, side, reach: reach ? context.length(reach, 'apron reach', element.line) ?? 4 : 4, drop: drop ? context.length(drop, 'drop', element.line) ?? 0.75 : 0.75 });
    } else if (spec.name === 'wall') {
      const material = materialFrom(part.positional[1], BOUNDARY_MATERIALS, 'boundary wall', element.line, context);
      if (!part.positional[1]) context.error(element.line, `wall ${side} needs a material, e.g.  wall ${side} stone`);
      if (part.positional[2]) context.warn(element.line, 'A boundary wall finish covers the whole side; the width is ignored.');
      if (material) walls.push({ line: element.line, side, material, color: context.color(part.props.get('color')?.values[0], element.line) });
    } else if (spec.name === 'lamp') {
      const every = part.props.get('every');
      lamps.push({ line: element.line, side, every: Math.max(2, every ? context.length(every.values[0], 'every', every.key.line) ?? 12 : 12) });
    } else if (spec.name === 'fence') {
      fences.push({ line: element.line, side, height: part.positional[1] ? context.length(part.positional[1], 'fence height', element.line) ?? 2 : 2, color: context.color(part.props.get('color')?.values[0], element.line) });
    }
  }
  return {
    line: statement.line, height, thickness,
    material: materialFrom(read.props.get('material')?.values[0], CLADDING_MATERIALS, 'boundary', statement.line, context) ?? 'plaster',
    color: context.color(read.props.get('color')?.values[0], statement.line), walls, lamps, fences, gaps, aprons,
  };
}

function buildColumns(statement: Statement, read: ReadStatement, context: BuildContext): ColumnGrid | null {
  if (read.positional[0]?.text.toLowerCase() === 'off') return null;
  const size = read.positional[0] ? context.length(read.positional[0], 'columns', statement.line) ?? 1 : 1;
  const spanUse = read.props.get('span');
  const span = spanUse ? context.length(spanUse.values[0], 'span', spanUse.key.line) ?? 15 : 15;
  const baseUse = read.props.get('base');
  extraPositional(context, read.positional, 1, 'columns');
  const maxSpanUse = read.props.get('maxspan');
  const maxSpan = maxSpanUse ? context.length(maxSpanUse.values[0], 'maxspan', maxSpanUse.key.line) : null;
  const gridUse = read.props.get('grid');
  const gridX = gridUse ? context.length(gridUse.values[0], 'grid', gridUse.key.line) : null;
  const gridY = gridUse?.values[1] ? context.length(gridUse.values[1], 'grid', gridUse.key.line) : gridX;
  if (gridUse && !(gridX && gridX > size * 2 && gridY && gridY > size * 2)) context.error(gridUse.key.line, `grid needs a spacing wider than two columns (more than ${size * 2}ft).`);
  const grid = gridX && gridY && gridX > size * 2 && gridY > size * 2 ? { x: gridX, y: gridY } : null;
  return { line: statement.line, size, span: Math.max(span, size * 2), baseFloorLabel: baseUse?.values[0]?.text ?? null, maxSpan, grid };
}

interface FloorPlace { readonly index: number; readonly at: { x: number; y: number }; readonly construction: Construction; readonly level: number; readonly cladding: { readonly material: Finish | null; readonly color: string | null } }

const isStorey = (statement: Statement): boolean => ['floor', 'basement'].includes(keywordSpec(statement.keyword)?.name ?? '');
/** What a floor holds that another floor's line of the same name overrides or `remove` leaves out. */
const MEMBERS: ReadonlySet<string> = new Set([...SPACE_KEYWORDS, 'block']);
/** Most storeys one `repeat` may stack: a typo of 1000 would otherwise build a thousand floors. */
const MAX_REPEAT = 200;

interface Storey { readonly statement: Statement; readonly spec: KeywordSpec; readonly read: ReadStatement; readonly label: string | null }

/** The name of the n-th storey stacked by `repeat`: L2 → L3, L4…; a name without a number gains one (Office → Office 2). */
function repeatedLabel(label: string | null, step: number): string | null {
  if (label === null || step === 0) return label;
  const numbered = /^(.*?)(\d+)$/.exec(label);
  return numbered ? `${numbered[1]}${Number(numbered[2]) + step}` : `${label} ${step + 1}`;
}

/** A floor's rooms over the rooms of the floor it uses: same name overrides (no size: keeps the room and adds lines), remove leaves out. */
function overlayMembers(inherited: readonly Statement[], own: readonly Statement[], context: BuildContext): Statement[] {
  const result = [...inherited];
  const memberNamed = (label: string | null): number => label === null ? -1 : result.findIndex(each => each.label === label && MEMBERS.has(keywordSpec(each.keyword)?.name ?? ''));
  for (const statement of own) {
    const name = keywordSpec(statement.keyword)?.name ?? '';
    if (name === 'remove') {
      const index = memberNamed(statement.label);
      if (index < 0) context.error(statement.line, `Nothing named "${statement.label ?? ''}" to remove here. Named: ${result.filter(each => each.label && MEMBERS.has(keywordSpec(each.keyword)?.name ?? '')).map(each => `"${each.label}"`).join(', ') || 'none'}.`);
      else result.splice(index, 1);
      continue;
    }
    const index = MEMBERS.has(name) ? memberNamed(statement.label) : -1;
    const base = result[index];
    if (!base) { result.push(statement); continue; }
    const first = statement.args[0];
    const sized = !!first && !first.quoted && (first.text.toLowerCase() === 'fill' || first.text.endsWith('%') || parseLength(first.text, context.units) !== null);
    if (sized || keywordSpec(base.keyword)?.name !== name) { result[index] = statement; continue; }
    // Its own attribute lines win: the inherited line of the same attribute is dropped, not warned about twice.
    const overridden = new Set(statement.children.filter(child => child.mark).map(child => child.keyword.toLowerCase()));
    result[index] = { ...base, args: [...base.args, ...statement.args], children: [...base.children.filter(child => !(child.mark && overridden.has(child.keyword.toLowerCase()))), ...statement.children] };
  }
  return result;
}

/**
 * A building's storeys as built: a floor with `use "L2"` takes L2's size, settings and members under its own,
 * and `repeat N` stacks N copies of it. Copies keep the lines they came from, so an edit to one changes them all.
 */
function expandStoreys(statements: readonly Statement[], context: BuildContext): Storey[] {
  const written = statements.map(statement => {
    const spec = keywordSpec(statement.keyword);
    if (!spec) throw new Error(`expandStoreys: "${statement.keyword}" is not a storey keyword.`);
    return { statement, spec, read: readStatement(statement, spec, context) };
  });
  type Written = (typeof written)[number];
  const byLabel = new Map<string, Written>();
  for (const each of written) {
    const label = each.statement.label;
    if (label === null) continue;
    if (byLabel.has(label)) context.warn(each.statement.line, `Two floors are named "${label}"; use "${label}" takes the first.`);
    else byLabel.set(label, each);
  }
  const resolved = new Map<Written, ReadStatement>();
  const resolve = (entry: Written, chain: readonly Written[]): ReadStatement => {
    const known = resolved.get(entry);
    if (known) return known;
    const use = entry.read.props.get('use');
    const removes = entry.read.elements.filter(element => keywordSpec(element.keyword)?.name === 'remove');
    let read: ReadStatement;
    const source = use ? byLabel.get(use.values[0]?.text ?? '') : undefined;
    if (!use || !source || chain.includes(source)) {
      if (use && !use.values[0]) context.error(use.key.line, 'use needs a floor name:  use "L2"');
      else if (use && !source) {
        const name = use.values[0]?.text ?? '';
        context.error(use.key.line, `No floor "${name}" in this building to use.${context.presets.has(name) ? ` "${name}" is a room preset: a space takes it.` : ` Floors: ${[...byLabel.keys()].map(label => `"${label}"`).join(', ') || 'none'}.`}`);
      } else if (use && source) context.error(use.key.line, `"${entry.statement.label ?? ''}" and "${source.statement.label ?? ''}" use each other in a loop.`);
      for (const remove of use ? [] : removes) context.error(remove.line, `remove works in a floor that uses another:  . use "L2"`);
      read = { ...entry.read, elements: entry.read.elements.filter(element => !removes.includes(element)) };
    } else {
      const base = resolve(source, [...chain, entry]);
      const props = new Map(base.props);
      props.delete('repeat');
      for (const [name, value] of entry.read.props) props.set(name, value);
      props.delete('use');
      read = { positional: entry.read.positional.length ? entry.read.positional : base.positional, props, elements: overlayMembers(base.elements, entry.read.elements, context) };
    }
    resolved.set(entry, read);
    return read;
  };
  return written.flatMap(entry => {
    const read = resolve(entry, []);
    const repeat = entry.read.props.get('repeat');
    const count = repeat ? Number(repeat.values[0]?.text) : 1;
    if (repeat && !(Number.isInteger(count) && count >= 1 && count <= MAX_REPEAT)) {
      context.error(repeat.key.line, `repeat needs a whole number of storeys from 1 to ${MAX_REPEAT}${repeat.values[0] ? ` (got "${repeat.values[0].text}")` : ''}.`);
      return [{ ...entry, read, label: entry.statement.label }];
    }
    return Array.from({ length: count }, (_, step): Storey => ({ ...entry, read, label: repeatedLabel(entry.statement.label, step) }));
  });
}

function buildFloor(statement: Statement, spec: KeywordSpec, place: FloorPlace, plot: Plot | null, context: BuildContext, read: ReadStatement = readStatement(statement, spec, context), name: string | null = statement.label): Floor {
  const label = name ?? (place.level < 0 ? 'Basement' : `Floor ${place.level + 1}`);
  const defaults = CONSTRUCTION_DEFAULTS[place.construction];
  const optionalLength = (name: string, fallback: number): number => {
    const use = read.props.get(name);
    return use ? context.length(use.values[0], name, use.key.line) ?? fallback : fallback;
  };
  let width = read.positional[0] ? context.length(read.positional[0], 'floor width', statement.line) : null;
  let depth = read.positional[1] ? context.length(read.positional[1], 'floor depth', statement.line) : null;
  extraPositional(context, read.positional, 2, 'floor');
  if ((width === null || depth === null) && plot?.isRectangle) {
    width ??= (plot.sides[0] ?? 0) - plot.setback.w - plot.setback.e;
    depth ??= (plot.sides[1] ?? 0) - plot.setback.n - plot.setback.s;
  }
  const atUse = read.props.get('at');
  // shape plot: the plot outline, each edge inset by the setback of the side it faces.
  let outline: Point[] | null = null;
  let fromPlot: { at: { x: number; y: number }; width: number; depth: number } | null = null;
  if (read.props.get('shape')?.values[0]?.text.toLowerCase() === 'plot') {
    const polygon = plot?.polygon;
    if (!polygon || polygon.length < 3) context.error(statement.line, 'shape plot needs a plot outline.');
    else {
      const inner = insetPolygon(polygon, i => plot.setback[facing(polygon[i] ?? [0, 0], polygon[(i + 1) % polygon.length] ?? [0, 0])]);
      const xs = inner.map(p => p[0]), ys = inner.map(p => p[1]);
      const minX = Math.min(...xs), minY = Math.min(...ys);
      fromPlot = { at: { x: minX, y: minY }, width: Math.max(...xs) - minX, depth: Math.max(...ys) - minY };
      outline = inner.map(([x, y]) => [x - minX, y - minY] as const);
      if (read.positional.length) context.warn(statement.line, 'With shape plot the floor takes the plot outline; its width and depth are ignored.');
    }
  }
  if (fromPlot) { width = fromPlot.width; depth = fromPlot.depth; }
  if (!(width && width > 0 && depth && depth > 0)) context.error(statement.line, `Floor "${label}" needs a width and depth, e.g. floor "${label}" 40ft 30ft`);
  // A floor's `at` is from its building's corner; the model keeps plot coordinates.
  const at = fromPlot ? fromPlot.at : atUse
    ? { x: place.at.x + (context.length(atUse.values[0], 'at x', atUse.key.line) ?? 0), y: place.at.y + (context.length(atUse.values[1], 'at y', atUse.key.line) ?? 0) }
    : { ...place.at };
  // The outside walls: which sides, how thick, how high (the storey).
  const wallUse = read.props.get('wall'), sidesText = wallUse?.named.get('sides')?.text.toLowerCase();
  const thicknessToken = wallUse?.named.get('thickness'), wallHeightToken = wallUse?.named.get('height');
  if (wallUse && !thicknessToken && !wallHeightToken) context.error(wallUse.key.line, 'wall needs a thickness or a height:  wall all 9in  or  wall 9in 12ft');
  const thickness = thicknessToken ? context.length(thicknessToken, 'wall thickness', wallUse?.key.line ?? statement.line) ?? defaults.wall : defaults.wall;
  const oneSide = sidesText && sidesText !== 'all' ? sidesText as Side : null;
  const exteriorWall = oneSide ? defaults.wall : thickness;
  const exteriorWalls = { n: exteriorWall, e: exteriorWall, s: exteriorWall, w: exteriorWall, ...(oneSide ? { [oneSide]: thickness } : {}) };
  const wallHeight = wallHeightToken ? context.length(wallHeightToken, 'wall height', wallUse?.key.line ?? statement.line) : null;
  const heightUse = read.props.get('height');
  if (wallHeight !== null && heightUse) context.warn(heightUse.key.line, 'The walls\' height and the floor\'s height are the same thing; the wall line wins.');
  const roofs = read.elements.filter(element => keywordSpec(element.keyword)?.name === 'roof');
  if (roofs.length > 1) context.warn(roofs[1]?.line ?? statement.line, 'A floor has one roof; the first one is used.');
  const roof = roofs[0] ? buildRoof(roofs[0], context) : null;
  const order = buildMembers(read.elements.filter(element => !roofs.includes(element)), context);
  const roomsIn = (member: Space | Block): Space[] => (member.type === 'block' ? member.members.flatMap(roomsIn) : [member]);
  const built = order.flatMap(roomsIn);
  if (!built.length) context.warn(statement.line, 'Empty floor: add a space inside it, e.g.  space "Living" 20ft 14ft');
  return {
    statement, line: statement.line, building: place.index, level: place.level, label, width: width ?? 0, depth: depth ?? 0,
    exteriorWall, exteriorWalls, partition: optionalLength('inner', defaults.inner), at,
    storeyHeight: wallHeight ?? optionalLength('height', 10), cantilever: read.props.has('cantilever'),
    cladding: materialFrom(read.props.get('cladding')?.values[0], CLADDING_MATERIALS, 'cladding', statement.line, context) ?? place.cladding.material,
    claddingColor: read.props.get('cladding') ? context.color(read.props.get('cladding')?.values[1], statement.line) : place.cladding.color,
    widthToken: read.positional[0] ?? null, depthToken: read.positional[1] ?? null,
    spaces: built, order,
    outline, roof,
  };
}

/** Rooms and blocks written in a floor or block, pinned ones first. */
function buildMembers(statements: readonly Statement[], context: BuildContext): (Space | Block)[] {
  const members = statements.map((element): Space | Block => {
    const spec = keywordSpec(element.keyword);
    if (!spec) throw new Error(`no spec for ${element.keyword}`);
    if (spec.name !== 'block') return buildSpace(element, spec, context);
    const read = readStatement(element, spec, context);
    const width = roomSize(read.positional[0], 'width', context), depth = roomSize(read.positional[1], 'depth', context);
    extraPositional(context, read.positional, 2, 'block (sizes are width then depth)');
    const flowText = read.props.get('flow')?.values[0]?.text.toLowerCase();
    const inside = buildMembers(read.elements, context);
    if (!inside.length) context.warn(element.line, 'Empty block: add rooms inside it.');
    return { type: 'block', statement: element, line: element.line, label: element.label ?? 'Block', width, depth, flow: flowText === 'across' || flowText === 'down' ? flowText : null, at: pinnedFrom(read, context), members: inside };
  });
  return [...members.filter(member => member.at), ...members.filter(member => !member.at)];
}

function cornerFrom(read: ReadStatement, context: BuildContext): Corner {
  const use = read.props.get('from'), word = use?.values[0]?.text.toLowerCase();
  if (!use) return 'nw';
  if (word === 'nw' || word === 'ne' || word === 'sw' || word === 'se') return word;
  context.error(use.key.line, `"from" takes a corner: nw, ne, sw or se${word ? ` (got "${word}")` : ''}.`);
  return 'nw';
}

function pinnedFrom(read: ReadStatement, context: BuildContext): PinnedPosition | null {
  const use = read.props.get('at');
  if (!use) return null;
  const [xToken, yToken] = use.values;
  if (!xToken || !yToken) { context.error(use.key.line, '"at" needs x and y, e.g. at 10ft 12ft'); return null; }
  const x = context.length(xToken, 'at x', use.key.line), y = context.length(yToken, 'at y', use.key.line);
  return x === null || y === null ? null : { x, y, from: cornerFrom(read, context), xToken, yToken };
}

function buildSiteItem(statement: Statement, spec: KeywordSpec, context: BuildContext): SiteItem {
  const feature = SITE_FEATURES.find(candidate => candidate.keyword === spec.name);
  if (!feature) throw new Error(`no site feature ${spec.name}`);
  const read = readStatement(statement, spec, context);
  const fallback = (value: number): SizeSpec => ({ kind: 'fixed', value, unit: 'ft', tokens: [] });
  const width = sizeFrom(read.positional[0], `${spec.name} width`, context) ?? fallback(feature.width);
  const depth = sizeFrom(read.positional[1], `${spec.name} depth`, context) ?? fallback(feature.depth);
  extraPositional(context, read.positional, 2, spec.name);
  const items = read.elements.flatMap(element => {
    const itemSpec = keywordSpec(element.keyword);
    return itemSpec && ITEM_KEYWORDS.includes(itemSpec.name) ? [buildItem(element, itemSpec, context)] : [];
  });
  const children = read.elements.flatMap(element => {
    const childSpec = keywordSpec(element.keyword);
    return childSpec?.group === 'site' && SITE_FEATURES.some(each => each.keyword === childSpec.name) ? [buildSiteItem(element, childSpec, context)] : [];
  });
  return { feature, statement, line: statement.line, label: statement.label ?? feature.name, width, depth, at: pinnedFrom(read, context), items, children };
}

function sizeFrom(token: Token | undefined, what: string, context: BuildContext): SizeSpec | null {
  if (!token) return null;
  const size = parseSize(token, context.units);
  if (!size) context.error(token.line, `${what} must be a length, fill or _ (got "${token.text}").`);
  return size;
}

/** A room or group size: also takes a percentage. */
function roomSize(token: Token | undefined, what: string, context: BuildContext): SizeSpec | null {
  const percent = token ? /^(\d*\.?\d+)%$/.exec(token.text) : null;
  if (!token || !percent) return sizeFrom(token, what, context);
  const value = parseFloat(percent[1] ?? '0');
  if (value > 0 && value <= 100) return { kind: 'percent', value, tokens: [token] };
  context.error(token.line, `${what} must be more than 0% and at most 100% (got "${token.text}").`);
  return null;
}

/** A length that may be below zero: 6in, -6in, +1ft. */
function signedLength(token: Token | undefined, what: string, context: BuildContext): number {
  if (!token) return 0;
  const sign = token.text.startsWith('-') ? -1 : 1, plain = token.text.replace(/^[+-]/, '');
  const value = context.length({ ...token, text: plain }, what, token.line);
  return sign * (value ?? 0);
}

function accessFrom(read: ReadStatement, context: BuildContext): Access | null {
  const use = read.props.get('access'), way = use?.values[0]?.text.toLowerCase();
  if (!use || (way !== 'steps' && way !== 'ramp')) return null;
  const reach = use.values[1];
  return { way, reach: reach ? context.length(reach, 'access reach', use.key.line) : null };
}

/** What a space line's room is for: its `kind`, written on the line or under it, else read from its name. */
export function subkindOf(statement: Statement): RoomSubkind {
  const words = statement.args.map(token => token.text.toLowerCase()), at = words.indexOf('kind');
  const written = at >= 0 ? words[at + 1] : statement.children.find(child => child.keyword === 'kind')?.args[0]?.text.toLowerCase();
  return written && isRoomSubkind(written) ? written : subkindFromName(statement.label ?? '');
}

function buildSpace(statement: Statement, spec: KeywordSpec, context: BuildContext): Space {
  const read = readStatement(statement, spec, context);
  const kind: SpaceKind = spec.name === 'stair' ? 'stair' : spec.name === 'void' ? 'void' : spec.name === 'balcony' ? 'balcony' : 'room';
  const label = statement.label ?? (kind === 'room' ? 'Space' : spec.name[0]?.toUpperCase() + spec.name.slice(1));
  const width = roomSize(read.props.get('width')?.values[0] ?? read.positional[0], 'width', context);
  const depth = roomSize(read.props.get('height')?.values[0] ?? read.positional[1], 'depth', context);
  extraPositional(context, read.positional, 2, `${spec.name} "${label}" (sizes are width then depth)`);
  let finish: Finish | null = null;
  const flooring: FlooringZone[] = [], wallFinishes: WallFinish[] = [], facades: WallFinish[] = [];
  const solidWalls: Space['solidWalls'][number][] = [];
  let ownRoof: Roof | null = null;
  const halfWalls: Space['halfWalls'][number][] = [], ledges: Space['ledges'][number][] = [];
  const openTop = read.props.has('open');
  const topText = read.props.get('top')?.values[0]?.text.toLowerCase();
  let ceiling: Space['ceiling'] = null;
  const stepsText = read.props.get('steps')?.values[0]?.text;
  const steps = stepsText ? parseInt(stepsText, 10) : null;
  if (stepsText && !(steps && steps > 1)) context.error(statement.line, 'steps needs a whole number above 1.');
  const typeText = read.props.get('type')?.values[0]?.text.toLowerCase();
  const stairType: StairType = STAIR_TYPES.find(each => each === typeText) ?? 'straight';
  const landingsText = read.props.get('landings')?.values[0]?.text, curveText = read.props.get('curve')?.values[0]?.text.toLowerCase(), windersText = read.props.get('winders')?.values[0]?.text;
  const stairOptions: StairOptions = {
    turn: read.props.get('turn')?.values[0]?.text.toLowerCase() === 'start' ? 'start' : 'end',
    hand: read.props.get('hand')?.values[0]?.text.toLowerCase() === 'left' ? 'left' : 'right',
    landings: landingsText ? Math.max(0, parseInt(landingsText, 10) || 0) : 0,
    curve: curveText === 'start' || curveText === 'end' || curveText === 'both' ? curveText : null,
    winders: windersText === '2' ? 2 : windersText === '4' ? 4 : 3,
    users: read.props.get('for')?.values[0]?.text.toLowerCase() === 'cars' ? 'cars' : 'people',
  };
  if (read.props.has('for') && stairType !== 'ramp') context.warn(statement.line, 'for is for a ramp: type ramp.');
  if (stepsText && stairType === 'ramp') context.warn(statement.line, 'A ramp has no steps; its slope comes from its length.');
  if (stairOptions.curve && stairType !== 'straight') context.warn(statement.line, 'curve is for a straight stair; an L or U stair already turns.');
  if (stairOptions.landings && stairType !== 'straight') context.warn(statement.line, 'Rest landings are for a straight stair; an L or U stair has its landing at the turn.');
  if (read.props.has('turn') && stairType !== 'l') context.warn(statement.line, 'turn is for an L stair.');
  const underText = read.props.get('under')?.values[0]?.text.toLowerCase();
  let under: Space['under'] = underText === 'open' || underText === 'enclosed' ? underText : 'solid';
  let below: Space | null = null;
  const railText = read.props.get('rail')?.values[0]?.text.toLowerCase();
  const stairRail = railText === 'glass' || railText === 'metal' || railText === 'grill' ? railText : stairType === 'escalator' ? 'glass' : stairType === 'ramp' ? 'metal' : null;
  const materialText = read.props.get('material')?.values[0]?.text.toLowerCase();
  // An unknown word is already refused by the grammar.
  const stairMaterial = STAIR_MATERIALS.find(each => each === materialText) ?? null;
  const upUse = read.props.get('up');
  const up = upUse ? asSide(upUse.values[0]) : null;
  if (upUse && !up) context.error(upUse.key.line, 'up needs a direction: n, s, e or w.');
  const openings: Opening[] = [], items: Item[] = [];
  const useUse = read.props.get('use');
  const presetName = useUse?.values[0]?.text ?? null;
  const preset = presetName === null ? [] : context.presets.get(presetName);
  if (useUse && !presetName) context.error(useUse.key.line, 'use needs a preset name:  use "Luxury room"');
  if (presetName !== null && !preset) context.error(useUse?.key.line ?? statement.line, `No preset "${presetName}".${context.presets.size ? ` Presets: ${[...context.presets.keys()].map(name => `"${name}"`).join(', ')}.` : ' Define one at the top:  preset "' + presetName + '"'}`);
  // The preset's lines come first, so this space's own lines add to them and its materials win.
  for (const element of [...(preset ?? []), ...read.elements]) {
    const elementSpec = keywordSpec(element.keyword);
    if (!elementSpec) continue;
    if (elementSpec.name === 'space') {
      if (below) { context.error(element.line, 'One room fits under a stair; put its walls and fixtures in the first one.'); continue; }
      if (under === 'open') context.error(element.line, 'A room under a stair is walled in: remove  under open.');
      below = buildSpace(element, elementSpec, context);
      if (below.width || below.depth) context.warn(element.line, 'A room under a stair fills its high part; its size is not used.');
      under = 'enclosed';
      continue;
    }
    if (elementSpec.group === 'opening') { openings.push(buildOpening(element, elementSpec, context)); continue; }
    if (elementSpec.name === 'wall') {
      // A wall straight under the room: solid on that side; a material also finishes its inside face.
      const wallRead = readStatement(element, elementSpec, context);
      const sideText = wallRead.positional[0]?.text.toLowerCase();
      const sides: Side[] = sideText === 'all' ? [...SIDES] : asSide(wallRead.positional[0]) ? [asSide(wallRead.positional[0]) as Side] : [];
      if (!sides.length) { context.error(element.line, 'wall needs a side (n, s, e, w or all), e.g.  wall s  or  wall s 4ft at 2ft'); continue; }
      const rest = wallRead.positional.slice(1);
      const materialToken = rest[0] && WALL_MATERIALS.includes(rest[0].text.toLowerCase()) ? rest.shift() : undefined;
      const width = rest[0] ? measureFrom(rest.shift(), 'wall width', context) : null;
      extraPositional(context, rest, 0, 'wall');
      const at = measureFrom(wallRead.props.get('at')?.values[0], 'wall at', context) ?? { kind: 'fixed', value: 0 };
      for (const side of sides) solidWalls.push({ line: element.line, side, width, at });
      if (materialToken) wallFinishes.push(...buildWallFinishes(element, elementSpec, context));
      continue;
    }
    if (elementSpec.name === 'roof') { ownRoof = buildRoof(element, context); continue; }
    if (elementSpec.name === 'halfwall') {
      const halfRead = readStatement(element, elementSpec, context);
      const side = asSide(halfRead.positional[0]);
      const height = halfRead.positional[1] ? context.length(halfRead.positional[1], 'halfwall height', element.line) : null;
      if (!side || !(height && height > 0)) { context.error(element.line, 'halfwall needs a side and a height, e.g.  halfwall s 3ft'); continue; }
      const width = halfRead.positional[2] ? measureFrom(halfRead.positional[2], 'halfwall width', context) : null;
      extraPositional(context, halfRead.positional, 3, 'halfwall');
      const above = halfRead.props.get('above')?.values[0]?.text.toLowerCase();
      halfWalls.push({ line: element.line, side, height, width, at: measureFrom(halfRead.props.get('at')?.values[0], 'halfwall at', context) ?? { kind: 'fixed', value: 0 }, above: above === 'grill' || above === 'glass' ? above : null });
      continue;
    }
    if (elementSpec.name === 'ledge') {
      const ledgeRead = readStatement(element, elementSpec, context);
      const side = asSide(ledgeRead.positional[0]);
      const widthToken = ledgeRead.positional[side ? 1 : 0];
      const width = widthToken ? context.length(widthToken, 'ledge width', element.line) : null;
      if (!(width && width > 0)) { context.error(element.line, 'ledge needs a width, e.g.  ledge 1ft  or  ledge n 3ft'); continue; }
      extraPositional(context, ledgeRead.positional, side ? 2 : 1, 'ledge');
      const rail = ledgeRead.props.get('rail')?.values[0]?.text.toLowerCase();
      for (const each of side ? [side] : SIDES) ledges.push({ line: element.line, side: each, width, rail: rail === 'metal' || rail === 'grill' ? rail : rail === 'none' ? null : 'glass' });
      continue;
    }
    if (elementSpec.name === 'finish') {
      const finishRead = readStatement(element, elementSpec, context);
      if (finishRead.positional[0]) finish = materialFrom(finishRead.positional[0], FLOOR_MATERIALS, 'floor', element.line, context) ?? finish;
      extraPositional(context, finishRead.positional, 1, 'finish');
      for (const part of finishRead.elements) {
        const partSpec = keywordSpec(part.keyword);
        if (partSpec?.name === 'flooring') { const zone = buildFlooring(part, partSpec, context); if (zone) flooring.push(zone); }
        if (partSpec?.name === 'wall') wallFinishes.push(...buildWallFinishes(part, partSpec, context));
        if (partSpec?.name === 'facade') facades.push(...buildWallFinishes(part, partSpec, context, FACADE_MATERIALS));
        if (partSpec?.name === 'ceiling') {
          const ceilingRead = readStatement(part, partSpec, context);
          const material = materialFrom(ceilingRead.positional[0], CEILING_MATERIALS, 'ceiling', part.line, context);
          const heightUse = ceilingRead.props.get('height');
          if (material) ceiling = { material, height: heightUse ? context.length(heightUse.values[0], 'height', heightUse.key.line) : null, color: context.color(ceilingRead.props.get('color')?.values[0], part.line) };
        }
      }
      continue;
    }
    if (!(ITEM_GROUPS as readonly string[]).includes(elementSpec.name)) continue;
    for (const itemStatement of readStatement(element, elementSpec, context).elements) {
      const itemSpec = keywordSpec(itemStatement.keyword);
      if (!itemSpec || !ITEM_KEYWORDS.includes(itemSpec.name)) continue;
      const item = buildItem(itemStatement, itemSpec, context);
      for (let copy = 0; copy < (item.count >= 1 && item.count <= 50 ? item.count : 1); copy++) items.push(item);
      // What is set into it: written indented under it.
      if (!ITEM_HOSTS.has(itemSpec.name)) continue;
      for (const inner of readStatement(itemStatement, itemSpec, context).elements) {
        const innerSpec = keywordSpec(inner.keyword);
        if (innerSpec && ITEM_KEYWORDS.includes(innerSpec.name)) items.push(buildItem(inner, innerSpec, context, item));
      }
    }
  }
  const kindText = read.props.get('kind')?.values[0]?.text.toLowerCase();
  const subkind = kindText && isRoomSubkind(kindText) ? kindText : subkindFromName(label), roomKind = familyOf(subkind);
  for (const item of items) {
    const rooms = item.entry.rooms;
    if (!rooms || belongsIn(item.entry, roomKind)) continue;
    const where = rooms.map(room => KIND_NAME[room]).join(', ').replace(/, ([^,]*)$/, ' or $1');
    const message = item.entry.strict
      ? `A ${item.entry.name.toLowerCase()} goes in ${where}${item.entry.keyword === 'car' ? ', or on a driveway, parking, porch or patio' : ''}, not in "${label}". Move it, or give the room  kind ${rooms[0]}.`
      : `${item.entry.name} usually goes in ${where}; "${label}" is ${KIND_NAME[subkind]}. Move it, or set  kind ${rooms[0]}  on the room if that is what it is.`;
    context.diagnostics.push({ severity: item.entry.strict ? 'error' : 'warn', line: item.line, message });
  }
  const outsideUse = read.props.get('outside');
  const outsideSide = outsideUse ? asSide(outsideUse.values[0]) : null;
  if (outsideUse && !outsideSide) context.error(outsideUse.key.line, 'outside needs a side: n, s, e or w.');
  if (outsideSide && (width?.kind !== 'fixed' || depth?.kind !== 'fixed')) context.error(statement.line, `A balcony outside the floor needs a fixed width and depth, e.g.  balcony "${label}" 12ft 5ft outside ${outsideSide}`);
  const outside = outsideSide ? { side: outsideSide, offset: outsideUse?.values[1] ? context.length(outsideUse.values[1], 'outside offset', outsideUse.key.line) : null } : null;
  const raiseUse = read.props.get('raise');
  const raise = raiseUse ? context.length(raiseUse.values[0], 'raise', raiseUse.key.line) ?? 0 : 0;
  const floorLevel = signedLength(read.props.get('level')?.values[0], 'level', context);
  if (Math.abs(floorLevel) > 2) context.warn(statement.line, `"${label}" steps ${Math.abs(floorLevel).toFixed(1)}ft ${floorLevel > 0 ? 'up' : 'down'}: more than about three steps wants a stair.`);
  const postsText = read.props.get('posts')?.values[0]?.text.toLowerCase();
  const doubleUse = read.props.get('double'), doubleText = doubleUse?.values[0]?.text;
  const rises = doubleUse ? Math.max(1, parseInt(doubleText ?? '1', 10) || 1) : openTop ? 1 : 0;
  if (ledges.length && !rises && kind !== 'void') context.warn(statement.line, 'A ledge is the floor above reaching into a double-height room; add  double  (or  open top) to it.');
  if ((read.props.has('covered') || postsText) && kind !== 'balcony') context.warn(statement.line, 'covered and posts are for a balcony or porch.');
  return { type: 'space', at: pinnedFrom(read, context), outside, kind, statement, facades, solidWalls, raise, floorLevel, rises, openTop, ledges, halfWalls, under, below, roof: ownRoof, stairOptions, top: topText === 'grill' || topText === 'glass' || topText === 'none' ? topText : null, openRisers: read.props.get('risers')?.values[0]?.text.toLowerCase() === 'open', stairRail, stairMaterial, covered: read.props.has('covered'), posts: postsText === 'round' || postsText === 'square' || postsText === 'classical' ? postsText : null, line: statement.line, label, width, depth, finish: finish ?? (kind === 'balcony' ? 'deck' : null), flooring, wallFinishes, ceiling, roomKind, subkind, steps: steps && steps > 1 ? steps : null, up, stairType, openings, items };
}

function materialFrom(token: Token | undefined, allowed: readonly string[], surface: string, line: number, context: BuildContext): Finish | null {
  if (!token) return null;
  const word = token.text.toLowerCase();
  if (allowed.includes(word)) return word;
  context.error(token.line ?? line, `"${token.text}" is not a ${surface} material. Choose one of: ${allowed.join(', ')}.`);
  return null;
}

function measureFrom(token: Token | undefined, what: string, context: BuildContext): Measure | null {
  if (!token) return null;
  const lower = token.text.toLowerCase();
  if (lower === 'fill' || lower === '_') return { kind: 'fill' };
  const percent = /^(\d*\.?\d+)%$/.exec(lower);
  if (percent) return { kind: 'percent', value: parseFloat(percent[1] ?? '0') };
  const value = context.length(token, what, token.line);
  return value === null ? null : { kind: 'fixed', value };
}

function buildFlooring(statement: Statement, spec: KeywordSpec, context: BuildContext): FlooringZone | null {
  const read = readStatement(statement, spec, context);
  const material = materialFrom(read.positional[0], FLOOR_MATERIALS, 'floor', statement.line, context);
  if (!read.positional[0]) context.error(statement.line, 'flooring needs a material, e.g.  flooring marble 50% fill');
  const at = read.props.get('at')?.values ?? [];
  const fill: Measure = { kind: 'fill' }, zero: Measure = { kind: 'fixed', value: 0 };
  extraPositional(context, read.positional, 3, 'flooring');
  if (!material) return null;
  return {
    line: statement.line, material,
    width: measureFrom(read.positional[1], 'flooring width', context) ?? fill, depth: measureFrom(read.positional[2], 'flooring depth', context) ?? fill,
    x: measureFrom(at[0], 'flooring at x', context) ?? zero, y: measureFrom(at[1], 'flooring at y', context) ?? zero,
  };
}

function buildWallFinishes(statement: Statement, spec: KeywordSpec, context: BuildContext, materials: readonly string[] = WALL_MATERIALS): WallFinish[] {
  const read = readStatement(statement, spec, context);
  const all = read.positional[0]?.text.toLowerCase() === 'all';
  const side = all ? 'n' : asSide(read.positional[0]);
  if (!side) { context.error(statement.line, 'wall needs a side (n, s, e, w or all) and a material, e.g.  wall n paint color sage'); return []; }
  const material = materialFrom(read.positional[1], materials, spec.name, statement.line, context);
  if (!read.positional[1]) context.error(statement.line, `${spec.name} ${side} needs a material, e.g.  ${spec.name} ${side} ${spec.name === 'facade' ? 'stone' : 'paint'}`);
  extraPositional(context, read.positional, 3, 'wall');
  const heightUse = read.props.get('height');
  if (!material) return [];
  const finish: WallFinish = {
    line: statement.line, side, material, width: measureFrom(read.positional[2], 'wall finish width', context),
    at: measureFrom(read.props.get('at')?.values[0], 'wall finish at', context) ?? { kind: 'fixed', value: 0 },
    height: heightUse ? context.length(heightUse.values[0], 'height', heightUse.key.line) : null,
    color: context.color(read.props.get('color')?.values[0], statement.line),
    slats: read.props.has('slats'),
  };
  if (all && finish.width) context.warn(statement.line, '"wall all" finishes whole walls; the width is ignored.');
  return all ? SIDES.map(each => ({ ...finish, side: each, width: null })) : [finish];
}

function buildOpening(statement: Statement, spec: KeywordSpec, context: BuildContext): Opening {
  const read = readStatement(statement, spec, context);
  const type = spec.name as Opening['type'];
  const sideUse = read.props.get('side');
  const positional = [...read.positional];
  const sideToken = sideUse?.values[0] ?? (asSide(positional[0]) ? positional.shift() ?? null : null);
  const side = asSide(sideToken ?? undefined);
  const widthToken = read.props.get('width')?.values[0] ?? positional.shift();
  const width = widthToken ? context.length(widthToken, `${type} width`, statement.line) : null;
  extraPositional(context, positional, 0, type);
  const atToken = read.props.get('at')?.values[0] ?? null;
  const optional = (name: string): number | null => {
    const use = read.props.get(name);
    return use ? context.length(use.values[0], name, use.key.line) : null;
  };
  const hinge = read.props.get('hinge')?.values[0]?.text.toLowerCase() === 'r' ? 'r' : 'l';
  const swing = read.props.get('swing')?.values[0]?.text.toLowerCase() === 'out' ? 'out' : 'in';
  const styleText = read.props.get('style')?.values[0]?.text.toLowerCase();
  const style: DoorStyle = (DOOR_STYLES as readonly string[]).includes(styleText ?? '') ? styleText as DoorStyle : 'hinged';
  if (!side) context.error(statement.line, `${type} needs a wall side, e.g.  ${type} n ${type === 'door' ? '3ft' : '4ft'}`);
  return {
    type, statement, line: statement.line, side, sideToken: sideToken ?? null,
    width: width ?? (type === 'door' ? 3 : type === 'window' ? 4 : null),
    at: atToken ? context.length(atToken, 'at', statement.line) : null, atToken,
    hinge, swing, style, entrance: read.props.has('entrance'), access: accessFrom(read, context), sill: optional('sill'), height: optional('height'),
    material: read.props.get('material')?.values[0]?.text.toLowerCase() ?? (style === 'glass' ? 'glass' : 'wood'),
    color: context.color(read.props.get('color')?.values[0], statement.line),
    frame: read.props.get('frame')?.values[0]?.text.toLowerCase() ?? 'white',
    canopy: read.props.has('canopy') ? optional('canopy') : null,
    surround: materialFrom(read.props.get('surround')?.values[0], FACADE_MATERIALS, 'surround', statement.line, context),
    grill: !read.props.has('grill') ? null : read.props.get('grill')?.values[0]?.text.toLowerCase() === 'grid' ? 'grid' : read.props.get('grill')?.values[0]?.text.toLowerCase() === 'none' ? null : 'bars',
  };
}

/** `host`: the counter or cabinet this one is written under. */
function buildItem(statement: Statement, spec: KeywordSpec, context: BuildContext, host?: Item): Item {
  const entry = CATALOG_BY_KEYWORD.get(spec.name);
  if (!entry) throw new Error(`catalog has no ${spec.name}`);
  const read = readStatement(statement, spec, context);
  const positional = [...read.positional];
  let width = entry.width, depth = entry.depth, fillWidth = false, variant: string | null = null;
  let placement: Placement = { mode: 'center' };

  if (entry.mount === 'wall') {
    const sideToken = positional.shift();
    const side = asSide(sideToken);
    if (!side) context.error(statement.line, `${entry.keyword} needs a wall side, e.g.  ${entry.keyword} n at 2ft`);
    const atUse = read.props.get('at');
    placement = { mode: 'against', side: side ?? 'n', along: atUse ? context.length(atUse.values[0], 'at', atUse.key.line) : null };
  } else {
    const preset = positional[0] && entry.presets?.[positional[0].text.toLowerCase()];
    if (preset) { variant = positional.shift()?.text.toLowerCase() ?? null; [width, depth] = preset; }
    else if (positional[0]?.text.toLowerCase() === 'fill') {
      positional.shift();
      fillWidth = true;
      if (positional[0] && parseLength(positional[0].text, context.units)) depth = context.length(positional.shift(), `${entry.keyword} depth`, statement.line) ?? depth;
    } else if (positional[0] && parseLength(positional[0].text, context.units)) {
      width = context.length(positional.shift(), `${entry.keyword} width`, statement.line) ?? width;
      if (positional[0] && parseLength(positional[0].text, context.units)) depth = context.length(positional.shift(), `${entry.keyword} depth`, statement.line) ?? depth;
    }
    const widthUse = read.props.get('width'), depthUse = read.props.get('depth');
    if (widthUse?.values[0]) width = context.length(widthUse.values[0], 'width', widthUse.key.line) ?? width;
    if (depthUse?.values[0]) depth = context.length(depthUse.values[0], 'depth', depthUse.key.line) ?? depth;
    const sizeUse = read.props.get('size');
    if (sizeUse) {
      width = context.length(sizeUse.values[0], 'size width', sizeUse.key.line) ?? width;
      depth = context.length(sizeUse.values[1], 'size depth', sizeUse.key.line) ?? depth;
    }
    const againstUse = read.props.get('against'), atUse = read.props.get('at');
    if (againstUse) {
      const text = againstUse.values[0]?.text.toLowerCase() ?? '';
      const side = asSide(text.length === 2 ? undefined : againstUse.values[0]) ?? (text.length === 2 ? (text[0] as Side) : null);
      const end = text.length === 2 ? (text[1] as Side) : undefined;
      if (!side || (end && !(SIDES as readonly string[]).includes(end))) context.error(againstUse.key.line, 'against needs a wall side (n, s, e, w) or a corner (ne, nw, se, sw, en, es, wn, ws).');
      const along = atUse ? context.length(atUse.values[0], 'at', atUse.key.line) : null;
      // A second value is the distance out from the wall:  against n at 3ft 2ft
      const off = atUse?.values[1] ? context.length(atUse.values[1], 'at (out from the wall)', atUse.key.line) ?? 0 : 0;
      placement = { mode: 'against', side: side ?? 'n', along, ...(off ? { off } : {}), ...(end ? { end } : {}) };
    } else if (atUse && atUse.values.length === 1 && host?.placement.mode === 'against') {
      // Set into a run along a wall: one number is how far along that wall.
      placement = { mode: 'against', side: host.placement.side, along: context.length(atUse.values[0], 'at', atUse.key.line) };
    } else if (atUse) {
      const x = context.length(atUse.values[0], 'at x', atUse.key.line) ?? 0;
      const y = atUse.values[1] ? context.length(atUse.values[1], 'at y', atUse.key.line) ?? 0 : 0;
      if (!atUse.values[1]) context.error(atUse.key.line, `${entry.keyword} at needs x and y (or use "against SIDE at OFFSET").`);
      placement = { mode: 'at', x, y, from: cornerFrom(read, context) };
    }
  }
  extraPositional(context, positional, 0, entry.keyword);
  const styleText = read.props.get('style')?.values[0]?.text.toLowerCase();
  const style = styleText && entry.styles?.[styleText] ? styleText : Object.keys(entry.styles ?? {})[0] ?? null;
  // A style with its own size takes it unless one was written.
  const styleSize = style ? entry.styles?.[style]?.size : undefined;
  if (styleSize && width === entry.width && depth === entry.depth && !fillWidth && !variant) [width, depth] = styleSize;
  if (host?.placement.mode === 'against' && placement.mode === 'center' && !read.props.has('center')) {
    const along = host.placement.along === null ? null : host.placement.along + (host.width - width) / 2;
    placement = { mode: 'against', side: host.placement.side, along, ...(host.placement.end ? { end: host.placement.end } : {}) };
  }
  const loftUse = read.props.get('loft');
  const loft = !loftUse ? null : loftUse.values[0] ? context.length(loftUse.values[0], 'loft', loftUse.key.line) ?? 2 : 2;
  const fronts = (read.props.get('fronts')?.values ?? []).flatMap(token => { const front = FRONTS.find(each => each === token.text.toLowerCase()); return front ? [front] : []; });
  const color = context.color(read.props.get('color')?.values[0], statement.line);
  // `clear` replaces the item's usual numbers; 0 means it wants none.
  const clearUse = read.props.get('clear');
  const clearOverride = clearUse ? context.length(clearUse.values[0], 'clear', clearUse.key.line) : null;
  const usual = entry.clearance ?? null;
  const clearance: Clearance | null = clearOverride === null ? usual
    : clearOverride > 0 ? { why: usual?.why ?? 'as asked', ...(usual?.around ? { around: clearOverride } : usual?.beside ? { beside: clearOverride, front: clearOverride } : { front: clearOverride }) } : null;
  const alignText = read.props.get('align')?.values[0]?.text.toLowerCase();
  const gapUse = read.props.get('gap'), countText = read.props.get('count')?.values[0]?.text;
  const gap = gapUse ? context.length(gapUse.values[0], 'gap', gapUse.key.line) ?? 0 : 0;
  const count = countText ? parseInt(countText, 10) : 1;
  if (countText && !(count >= 1 && count <= 50)) context.error(statement.line, 'count takes a whole number from 1 to 50.');
  // A gap or a count lines items up from the start unless told otherwise.
  const align = alignText === 'start' || alignText === 'center' || alignText === 'end' ? alignText : gapUse || countText ? 'start' : null;
  if (align && placement.mode !== 'against') context.warn(statement.line, 'align, gap and count line items up along a wall: add  against SIDE.');
  const rotationUse = read.props.get('rotate');
  const rotationValue = rotationUse ? parseInt(rotationUse.values[0]?.text ?? '', 10) : null;
  const rotation = rotationValue === 0 || rotationValue === 90 || rotationValue === 180 || rotationValue === 270 ? rotationValue : null;
  if (rotationUse && rotation === null) context.error(rotationUse.key.line, 'rotate takes 0, 90, 180 or 270.');
  const tokensOf = (...names: string[]): Token[] => names.flatMap(name => {
    const use = read.props.get(name);
    return use ? [use.key, ...use.values] : [];
  });
  return {
    entry, statement, line: statement.line, label: statement.label ?? entry.name, width, depth, fillWidth, variant, placement, rotation,
    placementTokens: tokensOf('against', 'at', 'center', 'from'), rotationTokens: tokensOf('rotate'), outside: read.props.has('outside'),
    align, gap, count, clearance, clearOverride, style, color, setIn: !!host, fronts, loft, overlapOk: read.props.has('overlap'),
  };
}
