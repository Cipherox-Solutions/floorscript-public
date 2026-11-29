import { compile, type Compiled } from './compile.ts';
import { standsAlone, openAreasOf, type FloorLayout, type PlacedOpening, type Rect, type PlacedGroup } from './layout.ts';
import type { Block, Corner, Item, PinnedPosition, Side, SiteItem, SizeSpec, Space } from './model.ts';
import { parseSource, type Statement, type Token } from './parse.ts';
import { DOCUMENT_SPEC, SPACE_KEYWORDS, attributeOf, findProp, keywordSpec, valuesSpec, type KeywordSpec, type ValueSpec } from './schema.ts';
import { clamp, formatLength, nearlyEqual, parseLength, snapFor, type DocUnits, type LengthUnit } from './units.ts';

/**
 * Every plan gesture is a text edit: these functions take the source and return the new source,
 * so the text stays the single source of truth and the editor's undo covers the plan too.
 */
export interface TextEdit { readonly line: number; readonly start: number; readonly end: number; readonly text: string }
export interface EditResult { readonly source: string; readonly line: number }

export function applyEdits(source: string, edits: readonly TextEdit[]): string {
  const lines = source.split('\n');
  const ordered = [...edits].sort((a, b) => b.line - a.line || b.start - a.start);
  for (const edit of ordered) {
    const text = lines[edit.line] ?? '';
    lines[edit.line] = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
  }
  return lines.join('\n');
}

const unitOf = (token: Token | undefined, units: DocUnits): LengthUnit => (token && parseLength(token.text, units)?.unit) || units;
// Tokens of spaces the compiler made itself (a void over a double-height room) are not in the text.
const lengthEdits = (tokens: readonly Token[], feet: number, units: DocUnits): TextEdit[] =>
  tokens.filter(token => token.line >= 0).map(token => ({ line: token.line, start: token.start, end: token.end, text: formatLength(feet, unitOf(token, units)) }));

type FixedSize = Extract<SizeSpec, { kind: 'fixed' }>;
const isMovable = (size: SizeSpec | null): size is FixedSize => size?.kind === 'fixed' && size.tokens.length > 0;

/** A straight, continuous wall: every room side on this line within [start, end]. */
export interface WallLine { readonly axis: 'x' | 'y'; readonly position: number; readonly start: number; readonly end: number }

/** The wall through a point: room sides on that line, joined where they touch. */
export function wallLineAt(layout: FloorLayout, axis: 'x' | 'y', position: number, along: number): WallLine | null {
  const spans = layout.spaces.filter(standsAlone)
    .filter(s => (axis === 'x' ? nearlyEqual(s.x, position) || nearlyEqual(s.x + s.width, position) : nearlyEqual(s.y, position) || nearlyEqual(s.y + s.height, position)))
    .map(s => (axis === 'x' ? [s.y, s.y + s.height] : [s.x, s.x + s.width]) as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const [a, b] of spans) {
    const last = joined[joined.length - 1];
    if (last && a <= last[1] + 1e-4) last[1] = Math.max(last[1], b); else joined.push([a, b]);
  }
  const hit = joined.find(([a, b]) => along >= a - 1e-4 && along <= b + 1e-4);
  return hit ? { axis, position, start: hit[0], end: hit[1] } : null;
}

/**
 * Moves one wall: rooms before it grow, rooms after it shrink (a pinned one also moves),
 * fill rooms and open areas absorb the rest. The floor's far edge is a wall too.
 */
export function moveWallEdits(layout: FloorLayout, line: WallLine, delta: number, units: DocUnits, exact = false): TextEdit[] | null {
  const touches = (a: number, b: number): boolean => a < line.end - 1e-4 && b > line.start + 1e-4;
  const along = (s: Rect): [number, number] => (line.axis === 'x' ? [s.y, s.y + s.height] : [s.x, s.x + s.width]);
  /** A room's size along the drag, and how to write it again: a length, or a percentage of what holds it. */
  const sizeOf = (placed: (typeof layout.spaces)[number]): { value: number; token: Token; write: (feet: number) => TextEdit[] } | null => {
    const size = line.axis === 'x' ? placed.space.width : placed.space.depth;
    if (isMovable(size)) return { value: size.value, token: size.tokens[0] as Token, write: feet => lengthEdits(size.tokens, feet, units) };
    if (size?.kind !== 'percent') return null;
    const total = line.axis === 'x' ? placed.area.width : placed.area.height;
    return {
      value: line.axis === 'x' ? placed.width : placed.height, token: size.tokens[0] as Token,
      write: feet => size.tokens.filter(token => token.line >= 0).map(token => ({ line: token.line, start: token.start, end: token.end, text: `${Math.round(feet / total * 10000) / 100}%` })),
    };
  };
  const before = layout.spaces.filter(standsAlone).filter(s => nearlyEqual(line.axis === 'x' ? s.x + s.width : s.y + s.height, line.position) && touches(...along(s)));
  const after = layout.spaces.filter(standsAlone).filter(s => nearlyEqual(line.axis === 'x' ? s.x : s.y, line.position) && touches(...along(s)));
  const floor = layout.floor;
  const floorEdge = line.axis === 'x' ? floor.width : floor.depth;
  const floorToken = line.axis === 'x' ? floor.widthToken : floor.depthToken;
  const movesFloor = !after.length && nearlyEqual(line.position, floorEdge) && floorToken !== null;

  let low = -Infinity, high = Infinity;
  const MIN = 1;
  for (const placed of before) { const size = sizeOf(placed); if (size) low = Math.max(low, MIN - size.value); }
  for (const placed of after) { const size = sizeOf(placed); if (size) high = Math.min(high, size.value - MIN); }
  const firstToken = [...before, ...after].map(sizeOf).find(size => size !== null)?.token;
  const step = clamp(exact ? delta : snapFor(unitOf(firstToken, units))(delta), low, high);
  if (!step) return null;

  const edits: TextEdit[] = [];
  // A position counts from its corner: from the far side, it is the near wall moving that changes nothing.
  const fromFar = (at: PinnedPosition): boolean => (line.axis === 'x' ? at.from[1] === 'e' : at.from[0] === 's');
  const moveAt = (at: PinnedPosition, by: number): TextEdit[] => lengthEdits([line.axis === 'x' ? at.xToken : at.yToken], (line.axis === 'x' ? at.x : at.y) + by, units);
  for (const placed of before) {
    const at = placed.space.at;
    edits.push(...sizeOf(placed)?.write((sizeOf(placed)?.value ?? 0) + step) ?? []);
    if (at && fromFar(at)) edits.push(...moveAt(at, -step));
  }
  for (const placed of after) {
    const size = sizeOf(placed), at = placed.space.at;
    if (at && !fromFar(at)) edits.push(...moveAt(at, step));
    if (size) edits.push(...size.write(size.value - step));
  }
  if (movesFloor && floorToken) edits.push(...lengthEdits([floorToken], floorEdge + step, units));
  return edits.length ? edits : null;
}

const MIN_ROOM = 4;

/**
 * Where the next room goes: right after the last one written, in reading order. Beside it if there is space,
 * else the first gap further along its row, else the rows below. It takes the last room's size, trimmed to fit.
 */
export function nextRoomRect(layout: FloorLayout): Rect | null {
  const floor = layout.floor;
  const rooms = layout.spaces.filter(placed => !placed.space.outside && standsAlone(placed));
  const last = [...rooms].filter(placed => placed.space.kind !== 'void').sort((a, b) => b.space.line - a.space.line)[0];
  if (layout.outline || !last) {
    const area = [...layout.openAreas].filter(each => each.width >= MIN_ROOM && each.height >= MIN_ROOM).sort((a, b) => (last ? b.width * b.height - a.width * a.height : a.y - b.y || a.x - b.x))[0];
    return area ? { x: area.x, y: area.y, width: Math.min(area.width, 12), height: Math.min(area.height, 12) } : null;
  }
  const preferred = { width: clamp(last.width, 6, 16), height: Math.max(MIN_ROOM, last.height) };
  const rows = [...new Set([last.y, ...rooms.flatMap(each => [each.y, each.y + each.height])])].filter(y => y >= last.y - 1e-4).sort((a, b) => a - b);
  const columns = [...new Set([0, ...rooms.map(each => each.x + each.width)])].sort((a, b) => a - b);
  for (const y of rows) {
    const height = Math.min(preferred.height, floor.depth - y);
    if (height < MIN_ROOM) continue;
    // Rooms that share any of this band of depth.
    const band = rooms.filter(each => each.y < y + height - 1e-4 && each.y + each.height > y + 1e-4);
    for (const x of columns) {
      if (nearlyEqual(y, last.y) && x < last.x + last.width - 1e-4) continue;
      if (band.some(each => each.x <= x + 1e-4 && each.x + each.width > x + 1e-4)) continue;
      const free = Math.min(floor.width, ...band.filter(each => each.x > x - 1e-4).map(each => each.x)) - x;
      if (free < MIN_ROOM) continue;
      // Take it all rather than leave a sliver no room could use.
      return { x, y, width: free - preferred.width < MIN_ROOM ? Math.min(free, 16) : preferred.width, height };
    }
  }
  // Nothing after it: any gap left on the floor.
  const area = [...layout.openAreas].filter(each => each.width >= MIN_ROOM && each.height >= MIN_ROOM).sort((a, b) => a.y - b.y || a.x - b.x)[0];
  return area ? { x: area.x, y: area.y, width: Math.min(area.width, preferred.width), height: Math.min(area.height, preferred.height) } : null;
}

/** Turns an open area into a room: `space "Room N" W D`, pinned with `at` only if it would not land there by itself. */
export function roomFromOpenArea(source: string, floorStatement: Statement, area: Rect, roomNumber: number, units: DocUnits, what: { readonly keyword: string; readonly label: string } = { keyword: 'space', label: `Room ${roomNumber}` }): EditResult {
  const unit: LengthUnit = units === 'm' ? 'm' : 'ft';
  const body = `${what.keyword} "${what.label}" ${formatLength(area.width, unit)} ${formatLength(area.height, unit)}`;
  const flowing = insertChild(source, floorStatement, body);
  const landed = compile(flowing.source).floors.flatMap(f => f.spaces).find(p => p.space.line === flowing.line);
  if (landed && nearlyEqual(landed.x, area.x) && nearlyEqual(landed.y, area.y)) return flowing;
  return insertChild(source, floorStatement, `${body} at ${formatLength(area.x, unit)} ${formatLength(area.y, unit)}`);
}

// ------------------------------------------------------------------ groups (the language's `block`)

/** Where a group goes: the first open area big enough, in reading order. */
export function nextGroupRect(layout: FloorLayout): Rect | null {
  // Room for two rooms one under another comes first.
  const roomy = (rect: Rect): number => Number(rect.height < 12);
  const area = [...layout.openAreas].filter(each => each.width >= 8 && each.height >= 8).sort((a, b) => roomy(a) - roomy(b) || a.y - b.y || a.x - b.x)[0];
  return area ? { x: area.x, y: area.y, width: Math.min(area.width, Math.max(8, layout.floor.width / 2)), height: Math.min(area.height, 14) } : null;
}

/** A new group holding one room that takes all of it; rooms added later share it. */
export function addGroup(source: string, floorStatement: Statement, area: Rect, groupNumber: number, roomNumber: number, units: DocUnits): EditResult {
  const unit: LengthUnit = units === 'm' ? 'm' : 'ft';
  const header = `block "Group ${groupNumber}" ${formatLength(area.width, unit)} ${formatLength(area.height, unit)} flow down`;
  const write = (body: string): EditResult => {
    const added = insertChild(source, floorStatement, body);
    const lines = added.source.split('\n');
    lines.splice(added.line + 1, 0, `${/^\s*/.exec(lines[added.line] ?? '')?.[0] ?? ''}  space "Room ${roomNumber}" fill fill`);
    return { source: lines.join('\n'), line: added.line };
  };
  const flowing = write(header);
  const landed = compile(flowing.source).floors.flatMap(floor => floor.groups).find(group => group.block.line === flowing.line);
  if (landed && nearlyEqual(landed.rect.x, area.x) && nearlyEqual(landed.rect.y, area.y)) return flowing;
  return write(`${header} at ${formatLength(area.x, unit)} ${formatLength(area.y, unit)}`);
}

/** Another room inside a group: sharing it when it flows, else filling its first free spot; null when it has none. */
export function addRoomToGroup(source: string, layout: FloorLayout, group: PlacedGroup, roomNumber: number): EditResult | null {
  const add = (rest: string): EditResult => insertChild(source, group.block.statement, `space "Room ${roomNumber}" ${rest}`);
  if (group.block.flow) return add('fill fill');
  const area = openAreasOf(group.rect, layout.spaces.filter(placed => !placed.space.outside)).filter(each => each.width >= MIN_ROOM && each.height >= MIN_ROOM)[0];
  if (!area) return null;
  const unit: LengthUnit = compile(source).document.units === 'm' ? 'm' : 'ft';
  const length = (feet: number): string => formatLength(feet, unit);
  return add(`${length(area.width)} ${length(area.height)} at ${length(area.x - group.rect.x)} ${length(area.y - group.rect.y)}`);
}

/** Writes a room's or group's two sizes as lengths where they are not already: they meant something else elsewhere. */
function fixSizes(source: string, line: number, member: Space | Block, rect: Rect, units: DocUnits): string {
  const unit: LengthUnit = units === 'm' ? 'm' : 'ft';
  let text = source;
  for (const [index, size, feet] of [[0, member.width, rect.width], [1, member.depth, rect.height]] as const) {
    if (size?.kind === 'fixed') continue;
    const statement = statementAt(parseSource(text).statements, line);
    if (!statement) throw new Error(`No statement on line ${line + 1}.`);
    text = setPositional(text, statement, index, formatLength(feet, unit), units).source;
  }
  return text;
}

/** Writes `at` from the top-left of what will hold it, dropping any other corner it was measured from. */
function writeAt(source: string, line: number, x: number, y: number, units: DocUnits): string {
  const unit: LengthUnit = units === 'm' ? 'm' : 'ft';
  const statement = statementAt(parseSource(source).statements, line);
  if (!statement) throw new Error(`No statement on line ${line + 1}.`);
  const length = (feet: number): string => formatLength(Math.max(0, Math.round(feet * 12) / 12), unit);
  const written = setOption(source, statement, 'at', `${length(x)} ${length(y)}`, units).source;
  const after = statementAt(parseSource(written).statements, line);
  return after ? setOption(written, after, 'from', null, units).source : written;
}

/** Where the thing written on a line stands, and what its `at` is measured in. */
function standing(compiled: Compiled, line: number): { rect: Rect; area: Rect; statement: Statement } | null {
  for (const layout of compiled.floors) {
    const space = layout.spaces.find(placed => placed.space.line === line);
    if (space) return { rect: space, area: space.area, statement: space.space.statement };
    const group = layout.groups.find(each => each.block.line === line);
    if (group) return { rect: group.rect, area: group.area, statement: group.block.statement };
    const item = layout.items.find(placed => placed.item.line === line), room = item ? layout.spaces[item.spaceIndex] : undefined;
    if (item && room) return { rect: item.rect, area: room.clear, statement: item.item.statement };
  }
  for (const feature of compiled.site) {
    if (feature.item.line === line) return { rect: feature.rect, area: feature.area, statement: feature.item.statement };
    const car = feature.items.find(placed => placed.item.line === line);
    if (car) return { rect: car.rect, area: feature.rect, statement: car.item.statement };
  }
  return null;
}

/** Writes a thing's position as measured from a corner, without moving it. */
export function setAnchor(source: string, line: number, corner: Corner): EditResult {
  const compiled = compile(source), units = compiled.document.units, unit: LengthUnit = units === 'm' ? 'm' : 'ft';
  const found = standing(compiled, line);
  if (!found) throw new Error('That has no position to measure: it is not placed on the plan.');
  const [x, y] = fromCorner(corner, found.rect.x - found.area.x, found.rect.y - found.area.y, found.rect, found.area);
  const length = (feet: number): string => formatLength(Math.max(0, Math.round(feet * 12) / 12), unit);
  // `against` and `center` would override the position written here.
  let text = source;
  for (const [name, value] of [['against', null], ['center', null], ['from', null], ['at', `${length(x)} ${length(y)}`], ['from', corner === 'nw' ? null : corner]] as const) {
    const statement = statementAt(parseSource(text).statements, line);
    if (!statement) throw new Error(`No statement on line ${line + 1}.`);
    if (!keywordSpec(statement.keyword)?.props.some(prop => prop.name === name)) continue;
    text = setOption(text, statement, name, value, units).source;
  }
  return { source: text, line };
}

/** Wraps rooms that stand together in a group the size of their bounding box, each staying where it is. */
export function groupRooms(source: string, floorIndex: number, roomLines: readonly number[], name: string): EditResult {
  const compiled = compile(source), units = compiled.document.units, layout = compiled.floors[floorIndex];
  const rooms = layout?.spaces.filter(placed => roomLines.includes(placed.space.line)).sort((a, b) => a.space.line - b.space.line) ?? [];
  const first = rooms[0];
  if (!layout || !first || rooms.length < 2) throw new Error('Pick two or more rooms to group.');
  const parentOf = (statement: Statement): Statement | null => siblingsOwner(compiled.tree.statements, statement);
  const parent = parentOf(first.space.statement);
  if (rooms.some(placed => placed.space.outside || parentOf(placed.space.statement) !== parent)) throw new Error('Group rooms that are in the same floor or group.');
  const left = Math.min(...rooms.map(r => r.x)), top = Math.min(...rooms.map(r => r.y));
  const box: Rect = { x: left, y: top, width: Math.max(...rooms.map(r => r.x + r.width)) - left, height: Math.max(...rooms.map(r => r.y + r.height)) - top };
  const between = layout.spaces.find(other => !other.space.outside && !roomLines.includes(other.space.line)
    && other.x < box.x + box.width - 0.05 && box.x < other.x + other.width - 0.05 && other.y < box.y + box.height - 0.05 && box.y < other.y + other.height - 0.05);
  if (between) throw new Error(`"${between.space.label}" sits between those rooms: pick it too, or group rooms that stand together.`);

  // Inline edits keep line numbers, so the rooms are found by line throughout.
  let text = source;
  for (const placed of rooms) text = writeAt(fixSizes(text, placed.space.line, placed.space, placed, units), placed.space.line, placed.x - box.x, placed.y - box.y, units);
  const tree = parseSource(text).statements;
  const statements = rooms.map(placed => {
    const statement = statementAt(tree, placed.space.line);
    if (!statement) throw new Error('Lost track of a room while grouping.');
    return statement;
  });
  const lines = text.split('\n');
  const prefix = prefixOf(lines, statements[0] as Statement);
  const members = statements.flatMap(statement => reindent(lines.slice(statement.line, statement.lastLine + 1), prefixOf(lines, statement), `${prefix}  `));
  for (const statement of [...statements].reverse()) lines.splice(statement.line, statement.lastLine - statement.line + 1);
  const unit: LengthUnit = units === 'm' ? 'm' : 'ft';
  const at = statements[0] as Statement;
  const header = `${prefix}block "${name}" ${formatLength(box.width, unit)} ${formatLength(box.height, unit)} at ${formatLength(Math.max(0, box.x - first.area.x), unit)} ${formatLength(Math.max(0, box.y - first.area.y), unit)}`;
  lines.splice(at.line, 0, header, ...members);
  return { source: lines.join('\n'), line: at.line };
}

/** Takes a group apart: its rooms move up a level, each pinned where it stood. */
export function ungroup(source: string, floorIndex: number, groupLine: number): EditResult {
  const compiled = compile(source), units = compiled.document.units, layout = compiled.floors[floorIndex];
  const group = layout?.groups.find(each => each.block.line === groupLine);
  if (!layout || !group) throw new Error('That group is not on this floor.');
  let text = source;
  for (const member of group.block.members) {
    const { line } = member;
    const rect: Rect | undefined = member.type === 'block' ? layout.groups.find(each => each.block === member)?.rect : layout.spaces.find(placed => placed.space.line === line);
    if (!rect || (member.type !== 'block' && member.outside)) continue;
    text = writeAt(fixSizes(text, line, member, rect, units), line, rect.x - group.area.x, rect.y - group.area.y, units);
  }
  const block = statementAt(parseSource(text).statements, groupLine);
  if (!block) throw new Error('Lost track of the group.');
  const lines = text.split('\n');
  const prefix = prefixOf(lines, block);
  const lifted = block.children.filter(child => group.block.members.some(member => member.line === child.line))
    .flatMap(child => reindent(lines.slice(child.line, child.lastLine + 1), prefixOf(lines, child), prefix));
  lines.splice(block.line, block.lastLine - block.line + 1, ...lifted);
  return { source: lines.join('\n'), line: block.line };
}

const lineEnd = (statement: Statement): number =>
  Math.max(...[statement.keywordToken, ...(statement.labelToken ? [statement.labelToken] : []), ...statement.args].filter(t => t.line === statement.line).map(t => t.end));

export function slideOpeningEdit(placed: PlacedOpening, at: number, units: DocUnits): TextEdit {
  const opening = placed.opening;
  const unit = unitOf(opening.atToken ?? undefined, units);
  const value = clamp(snapFor(unit)(at), 0, Math.max(0, placed.clearLength - placed.width));
  const text = formatLength(value, unit);
  if (opening.atToken) return { line: opening.atToken.line, start: opening.atToken.start, end: opening.atToken.end, text };
  const end = lineEnd(opening.statement);
  return { line: opening.line, start: end, end, text: ` at ${text}` };
}

function prefixOf(lines: readonly string[], statement: Statement): string {
  return (lines[statement.line] ?? '').slice(0, statement.keywordToken.start);
}
/** The line's indentation: what comes before its keyword, the `.` of an attribute line excluded. */
function indentOf(lines: readonly string[], statement: Statement): string {
  return (lines[statement.line] ?? '').slice(0, statement.mark?.start ?? statement.keywordToken.start);
}
function childPrefix(lines: readonly string[], parent: Statement, except?: Statement): string {
  const child = parent.children.find(candidate => candidate !== except);
  return child ? indentOf(lines, child) : '  ' + indentOf(lines, parent);
}

export function insertChild(source: string, parent: Statement, body: string): EditResult {
  const lines = source.split('\n');
  const line = parent.lastLine + 1;
  lines.splice(line, 0, childPrefix(lines, parent) + body);
  return { source: lines.join('\n'), line };
}

export function removeBlock(source: string, statement: Statement): string {
  const lines = source.split('\n');
  lines.splice(statement.line, statement.lastLine - statement.line + 1);
  return lines.join('\n');
}

function reindent(block: readonly string[], fromPrefix: string, toPrefix: string): string[] {
  const fromIndent = /^\s*/.exec(fromPrefix)?.[0] ?? '', toIndent = /^\s*/.exec(toPrefix)?.[0] ?? '';
  return block.map(text => (text.startsWith(fromIndent) ? toIndent + text.slice(fromIndent.length) : text));
}

/** Swaps two statements with everything nested under them; each takes the other's indentation. */
export function swapBlocks(source: string, first: Statement, second: Statement): EditResult {
  const [a, b] = first.line < second.line ? [first, second] : [second, first];
  if (b.line <= a.lastLine) throw new Error('Cannot swap a statement with one nested inside it.');
  const lines = source.split('\n');
  const blockA = lines.slice(a.line, a.lastLine + 1), blockB = lines.slice(b.line, b.lastLine + 1);
  const prefixA = prefixOf(lines, a), prefixB = prefixOf(lines, b);
  const result = [
    ...lines.slice(0, a.line), ...reindent(blockB, prefixB, prefixA), ...lines.slice(a.lastLine + 1, b.line),
    ...reindent(blockA, prefixA, prefixB), ...lines.slice(b.lastLine + 1),
  ];
  const movedLine = first === a ? b.line + (blockB.length - blockA.length) : a.line;
  return { source: result.join('\n'), line: movedLine };
}

function siblingsOf(statements: readonly Statement[], target: Statement): readonly Statement[] | null {
  if (statements.includes(target)) return statements;
  for (const statement of statements) {
    const found = siblingsOf(statement.children, target);
    if (found) return found;
  }
  return null;
}

/** Moves a space one place earlier (-1) or later (+1) in its floor's order, which is its placement order. */
export function moveSibling(source: string, statements: readonly Statement[], target: Statement, direction: -1 | 1): EditResult | null {
  const isLayout = (statement: Statement): boolean => [...SPACE_KEYWORDS, 'block'].includes(keywordSpec(statement.keyword)?.name ?? '');
  const siblings = (siblingsOf(statements, target) ?? []).filter(isLayout);
  const neighbour = siblings[siblings.indexOf(target) + direction];
  if (!neighbour) return null;
  return swapBlocks(source, target, neighbour);
}

/** Moves a block under another statement (as its last child), applying token edits to it first. */
function moveBlockUnder(source: string, block: Statement, target: Statement, edits: readonly TextEdit[]): EditResult {
  const edited = applyEdits(source, edits).split('\n');
  const prefix = childPrefix(edited, target, block);
  const blockLines = reindent(edited.slice(block.line, block.lastLine + 1), prefixOf(edited, block), prefix);
  const count = block.lastLine - block.line + 1;
  edited.splice(block.line, count);
  let insertAt = target.lastLine + 1;
  if (insertAt > block.line) insertAt -= count;
  edited.splice(insertAt, 0, ...blockLines);
  return { source: edited.join('\n'), line: insertAt };
}

/** Puts an opening on another wall (same or another room); the dropped offset is written as `at`. */
export function moveOpeningTo(source: string, placed: PlacedOpening, target: Statement, side: Side, at: number, units: DocUnits): EditResult {
  const opening = placed.opening;
  const unit = unitOf(opening.atToken ?? undefined, units);
  const atText = formatLength(Math.max(0, snapFor(unit)(at)), unit);
  const edits: TextEdit[] = [];
  if (opening.sideToken) edits.push({ line: opening.sideToken.line, start: opening.sideToken.start, end: opening.sideToken.end, text: side });
  if (opening.atToken) edits.push({ line: opening.atToken.line, start: opening.atToken.start, end: opening.atToken.end, text: atText });
  else { const end = lineEnd(opening.statement); edits.push({ line: opening.line, start: end, end, text: ` at ${atText}` }); }
  if (target === opening.statement || target.children.includes(opening.statement)) return { source: applyEdits(source, edits), line: opening.line };
  return moveBlockUnder(source, opening.statement, target, edits);
}

/** Rewrites an item's placement as `at X Y` (from the room's inside corner), dropping against/center. */
/** What an item stands in and how big it is as turned: needed to keep measuring from its corner. */
export interface ItemSurroundings { readonly item: { readonly width: number; readonly height: number }; readonly area: { readonly width: number; readonly height: number } }

/** A top-left position, as measured from `corner` instead. */
export const fromCorner = (corner: Corner, x: number, y: number, size: { width: number; height: number }, area: { width: number; height: number }): [number, number] =>
  [corner[1] === 'e' ? area.width - x - size.width : x, corner[0] === 's' ? area.height - y - size.height : y];

function placementEdits(item: Item, x: number, y: number, units: DocUnits, within?: ItemSurroundings): { edits: TextEdit[]; dropLines: number[] } {
  const unit = units === 'm' ? 'm' : 'ft';
  const snap = snapFor(unit);
  const corner = item.placement.mode === 'at' && within ? item.placement.from : 'nw';
  const [across, down] = within ? fromCorner(corner, x, y, within.item, within.area) : [x, y];
  const text = ` at ${formatLength(Math.max(0, snap(across)), unit)} ${formatLength(Math.max(0, snap(down)), unit)}${corner === 'nw' ? '' : ` from ${corner}`}`;
  const edits: TextEdit[] = [], dropLines = new Set<number>();
  for (const token of item.placementTokens) {
    if (token.line !== item.line) { dropLines.add(token.line); continue; }
    edits.push({ line: token.line, start: token.start, end: token.end, text: '' });
  }
  const end = lineEnd(item.statement);
  edits.push({ line: item.line, start: end, end, text });
  return { edits, dropLines: [...dropLines] };
}

function collapseSpaces(source: string, line: number): string {
  const lines = source.split('\n');
  const text = lines[line] ?? '';
  const indent = /^\s*/.exec(text)?.[0] ?? '';
  lines[line] = indent + text.slice(indent.length).replace(/ {2,}/g, ' ').trimEnd();
  return lines.join('\n');
}
function dropLines(source: string, lineNumbers: readonly number[]): string {
  const lines = source.split('\n');
  for (const line of [...lineNumbers].sort((a, b) => b - a)) lines.splice(line, 1);
  return lines.join('\n');
}

/** Puts a wall item on a wall at an offset (its start for furniture, its centre for a device). `inHost` writes only the offset: the wall is the host's. */
export function hangItem(source: string, item: Item, side: Side, along: number, units: DocUnits, inHost = false): EditResult {
  const unit = units === 'm' ? 'm' : 'ft', at = formatLength(Math.max(0, snapFor(unit)(along)), unit);
  const edits: TextEdit[] = [], dropped = new Set<number>();
  for (const token of item.placementTokens) {
    if (token.line !== item.line) { dropped.add(token.line); continue; }
    edits.push({ line: token.line, start: token.start, end: token.end, text: '' });
  }
  const device = item.entry.mount === 'wall', sideToken = device ? item.statement.args[0] : undefined;
  if (sideToken) edits.push({ line: sideToken.line, start: sideToken.start, end: sideToken.end, text: side });
  const end = lineEnd(item.statement);
  edits.push({ line: item.line, start: end, end, text: device || inHost ? ` at ${at}` : ` against ${side} at ${at}` });
  return { source: dropLines(collapseSpaces(applyEdits(source, edits), item.line), [...dropped]), line: item.line };
}

export function placeItem(source: string, item: Item, x: number, y: number, units: DocUnits, within?: ItemSurroundings): EditResult {
  const { edits, dropLines: lines } = placementEdits(item, x, y, units, within);
  return { source: dropLines(collapseSpaces(applyEdits(source, edits), item.line), lines), line: item.line };
}

/** The item group (furniture / fixtures / electrical) under a space, if it has one. */
function groupOf(space: Statement, group: string): Statement | undefined {
  return space.children.find(child => keywordSpec(child.keyword)?.name === group);
}

/** Adds an item under its group in a space, creating the group line when the space has none. */
export function insertItem(source: string, space: Statement, group: string, body: string): EditResult {
  const existing = groupOf(space, group);
  if (existing) return insertChild(source, existing, body);
  const withGroup = insertChild(source, space, group);
  const created = statementAt(parseSource(withGroup.source).statements, withGroup.line);
  if (!created) throw new Error(`Could not find the new "${group}" line.`);
  return insertChild(withGroup.source, created, body);
}

export function moveItemTo(source: string, item: Item, target: Statement, x: number, y: number, units: DocUnits): EditResult {
  if (target.children.includes(item.statement)) return placeItem(source, item, x, y, units);
  const { edits, dropLines: lines } = placementEdits(item, x, y, units);
  let text = dropLines(collapseSpaces(applyEdits(source, edits), item.line), lines);
  let itemLine = item.line, targetLine = target.line - lines.filter(line => line < target.line).length;
  // Make sure the target room has the item's group; a new line above the item shifts it down.
  const group = item.entry.layer;
  const targetSpace = statementAt(parseSource(text).statements, targetLine);
  if (!targetSpace) throw new Error('Lost track of the target room while moving.');
  if (!groupOf(targetSpace, group)) {
    const added = insertChild(text, targetSpace, group);
    text = added.source;
    if (added.line <= itemLine) itemLine++;
  }
  // Re-parse: line numbers moved. Find the item, its old group and the target's group.
  const tree = parseSource(text).statements;
  const newItem = statementAt(tree, itemLine);
  const newTarget = statementAt(tree, targetLine);
  const targetGroup = newTarget ? groupOf(newTarget, group) : undefined;
  if (!newItem || !targetGroup) throw new Error('Lost track of the item or the target group while moving.');
  const oldGroupLine = siblingsOwner(tree, newItem)?.line ?? null;
  const moved = moveBlockUnder(text, newItem, targetGroup, []);
  // A group left empty goes too.
  if (oldGroupLine === null) return moved;
  const afterMove = parseSource(moved.source).statements;
  const oldGroup = statementAt(afterMove, oldGroupLine > moved.line ? oldGroupLine - (newItem.lastLine - newItem.line + 1) : oldGroupLine);
  if (oldGroup && !oldGroup.children.length && keywordSpec(oldGroup.keyword)?.name === group) {
    return { source: removeBlock(moved.source, oldGroup), line: moved.line > oldGroup.line ? moved.line - 1 : moved.line };
  }
  return moved;
}

function siblingsOwner(statements: readonly Statement[], target: Statement): Statement | null {
  for (const statement of statements) {
    if (statement.children.includes(target)) return statement;
    const found = siblingsOwner(statement.children, target);
    if (found) return found;
  }
  return null;
}

export function statementAt(statements: readonly Statement[], line: number): Statement | null {
  for (const statement of statements) {
    if (statement.line === line) return statement;
    if (line > statement.line && line <= statement.lastLine) return statementAt(statement.children, line);
  }
  return null;
}

export function rotateItem(source: string, item: Item, current: number): EditResult {
  const next = (current + 90) % 360;
  const [key, value] = item.rotationTokens;
  if (key && value) return { source: applyEdits(source, [{ line: value.line, start: value.start, end: value.end, text: String(next) }]), line: item.line };
  const end = lineEnd(item.statement);
  return { source: applyEdits(source, [{ line: item.line, start: end, end, text: ` rotate ${next}` }]), line: item.line };
}

/** Moves or resizes a site feature: rewrites its `at X Y` (plot coordinates) and its width and depth. */
/** `box` and `area` (the plot, or what it stands on) are in plot coordinates. */
export function setSiteBox(source: string, item: SiteItem, box: Rect, units: DocUnits, area: Rect): EditResult {
  const [fromX, fromY] = fromCorner(item.at?.from ?? 'nw', box.x - area.x, box.y - area.y, box, area);
  box = { ...box, x: fromX, y: fromY };
  const unit: LengthUnit = units === 'm' ? 'm' : 'ft';
  const snap = snapFor(unit), text = (feet: number): string => formatLength(Math.max(0, snap(feet)), unit);
  const edits: TextEdit[] = [];
  const sizeToken = (size: SizeSpec | null): Token | undefined => (size?.kind === 'fixed' ? size.tokens[0] : undefined);
  const widthToken = sizeToken(item.width), depthToken = sizeToken(item.depth);
  const head = item.statement.labelToken && item.statement.labelToken.line === item.line ? item.statement.labelToken : item.statement.keywordToken;
  if (widthToken && depthToken) {
    edits.push({ line: widthToken.line, start: widthToken.start, end: widthToken.end, text: text(box.width) });
    edits.push({ line: depthToken.line, start: depthToken.start, end: depthToken.end, text: text(box.height) });
  } else if (widthToken) {
    edits.push({ line: widthToken.line, start: widthToken.start, end: widthToken.end, text: `${text(box.width)} ${text(box.height)}` });
  } else {
    edits.push({ line: head.line, start: head.end, end: head.end, text: ` ${text(box.width)} ${text(box.height)}` });
  }
  if (item.at) {
    edits.push({ line: item.at.xToken.line, start: item.at.xToken.start, end: item.at.xToken.end, text: text(box.x) });
    edits.push({ line: item.at.yToken.line, start: item.at.yToken.start, end: item.at.yToken.end, text: text(box.y) });
  } else {
    const end = lineEnd(item.statement);
    edits.push({ line: item.line, start: end, end, text: ` at ${text(box.x)} ${text(box.y)}` });
  }
  // Two insertions at the same spot (a bare `pool` gains a size and an at) keep their order.
  const merged = edits.reduce<TextEdit[]>((list, edit) => {
    const previous = list[list.length - 1];
    if (previous && previous.line === edit.line && previous.start === edit.start && previous.end === previous.start && edit.end === edit.start) list[list.length - 1] = { ...previous, text: previous.text + edit.text };
    else list.push(edit);
    return list;
  }, []);
  return { source: applyEdits(source, merged), line: item.line };
}

// ------------------------------------------------------------------ inspector edits: one option, label, value or finish at a time

const quoteIfNeeded = (value: string): string => (value.startsWith('#') ? `"${value}"` : value);

/** Whether a token can be the value of a prop (or positional) slot, so an edit replaces exactly the old value. */
function fitsValue(token: Token, value: ValueSpec | undefined, units: DocUnits): boolean {
  if (!value) return false;
  if (token.quoted) return value.kind === 'name' || value.kind === 'color';
  const lower = token.text.toLowerCase();
  if (value.kind === 'choice') return (value.choices ?? []).includes(lower);
  if (value.kind === 'color') return (value.choices ?? []).includes(lower) || /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(token.text);
  if (value.kind === 'length' || value.kind === 'size') return parseLength(token.text, units) !== null || /^\d*\.?\d+%$/.test(lower) || lower === 'fill' || lower === '_';
  if (value.kind === 'count' || value.kind === 'angle') return /^\d/.test(token.text);
  return false;
}

/** The statement's own line, split into its positional tokens and its props (key token, value tokens). */
function lineParts(statement: Statement, units: DocUnits): LineParts {
  const spec = keywordSpec(statement.keyword);
  return splitTokens([...(spec?.label === 'none' && statement.labelToken ? [statement.labelToken] : []), ...statement.args].filter(t => t.line === statement.line).sort((a, b) => a.start - b.start), spec, units);
}

interface LineParts { positional: Token[]; props: { key: Token; values: Token[]; name: string }[] }

/** An attribute line's attributes (`. width 14ft loft 2ft`), read against the statement it is under. */
const attributeParts = (line: Statement, spec: KeywordSpec, units: DocUnits): LineParts =>
  splitTokens([line.keywordToken, ...(line.labelToken ? [line.labelToken] : []), ...line.args].sort((a, b) => a.start - b.start), spec, units);

/** The attribute lines under a statement, each with what it sets. */
const attributeLinesOf = (statement: Statement, spec: KeywordSpec, units: DocUnits): { line: Statement; parts: LineParts }[] =>
  statement.children.filter(child => attributeOf(spec, child.keyword, !!child.mark, child.args[0]?.text)).map(line => ({ line, parts: attributeParts(line, spec, units) }));

function splitTokens(tokens: readonly Token[], spec: KeywordSpec | undefined, units: DocUnits): LineParts {
  const positional: Token[] = [], props: { key: Token; values: Token[]; name: string }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;
    const prop = spec && !token.quoted ? findProp(spec, token.text) : undefined;
    if (!prop) { positional.push(token); continue; }
    const values: Token[] = [];
    const most = prop.values.some(value => value.repeat) ? Infinity : prop.values.length;
    while (values.length < most) {
      const next = tokens[i + 1], wanted = prop.values[Math.min(values.length, prop.values.length - 1)];
      const expectedChoice = wanted?.kind === 'choice';
      if (!next || (!next.quoted && spec && findProp(spec, next.text) && !(expectedChoice && fitsValue(next, wanted, units))) || !fitsValue(next, wanted, units)) break;
      values.push(next);
      i++;
    }
    props.push({ key: token, values, name: prop.name });
  }
  return { positional, props };
}

/** What a statement says: its positional words and each option's words, wherever they are written. */
export function writtenValues(statement: Statement, units: DocUnits): { positional: string[]; props: Map<string, string> } {
  const spec = keywordSpec(statement.keyword);
  const { positional, props } = lineParts(statement, units);
  const text = (token: { text: string; quoted: boolean }): string => (token.quoted ? `"${token.text}"` : token.text);
  const written = new Map(props.map(prop => [prop.name, prop.values.map(text).join(' ')]));
  if (spec) for (const { parts } of attributeLinesOf(statement, spec, units)) for (const part of parts.props) written.set(part.name, part.values.map(text).join(' '));
  const values = positional.map(text);
  // A value on a line of its own stands for its place on the main line.
  spec?.positional.forEach((value, index) => {
    const line = written.get(value.name) ?? (value.name === 'depth' ? written.get('height') : undefined);
    if (line !== undefined && index <= values.length) values[index] = line;
  });
  return { positional: values, props: written };
}

/** An option line's values by name (`wall all 9in`, or a line each under it); `spec` is its valuesSpec. */
export function settingValues(statement: Statement, spec: KeywordSpec, units: DocUnits): Map<string, string> {
  const found = new Map<string, string>();
  const text = (token: { text: string; quoted: boolean }): string => (token.quoted ? `"${token.text}"` : token.text);
  // On the line itself each word fills the first value it fits.
  let slot = 0;
  for (const token of statement.args) {
    while (slot < spec.props.length) {
      const prop = spec.props[slot++], value = prop?.values[0];
      if (!prop || !value) break;
      const fits = value.kind === 'choice' ? !!value.choices?.includes(token.text.toLowerCase()) : value.kind === 'length' ? parseLength(token.text, units) !== null : true;
      if (fits) { found.set(prop.name, text(token)); break; }
    }
  }
  for (const child of statement.children) {
    const prop = findProp(spec, child.keyword), token = child.args[0];
    if (prop && token) found.set(prop.name, text(token));
  }
  return found;
}

/**
 * Changes one value of an option line. It stays as written: lines under it stay lines; a one-line form stays
 * one line unless a value would have to be skipped where the next could be taken for it.
 */
export function setSettingValue(source: string, statement: Statement, name: string, value: string | null, units: DocUnits): EditResult {
  const spec = keywordSpec(statement.keyword), parent = parentOf(parseSource(source).statements, statement.line);
  const prop = parent ? findProp(keywordSpec(parent.keyword) ?? DOCUMENT_SPEC, statement.keyword) : undefined;
  const inner = prop ? valuesSpec(prop) : spec;
  if (!inner) throw new Error(`"${statement.keyword}" has no values to set.`);
  const values = settingValues(statement, inner, units);
  if (value === null) values.delete(name); else values.set(name, value);
  const lines = source.split('\n'), head = prefixOf(lines, statement) + statement.keywordToken.text;
  const order = inner.props.map(each => each.name), given = order.filter(each => values.has(each));
  // A gap is safe on one line only where the skipped value is a word choice (sides) and so cannot be confused.
  const gapIsSafe = order.slice(0, order.indexOf(given[given.length - 1] ?? '') + 1).every(each => values.has(each) || inner.props.find(p => p.name === each)?.values[0]?.kind === 'choice');
  const written = !statement.children.length && gapIsSafe
    ? [`${head}${given.map(each => ` ${values.get(each)}`).join('')}`]
    : [head, ...given.map(each => `${childPrefix(lines, statement)}. ${each} ${values.get(each)}`)];
  lines.splice(statement.line, statement.lastLine - statement.line + 1, ...written);
  return { source: lines.join('\n'), line: statement.line };
}

/** The statement a line is written under. */
function parentOf(statements: readonly Statement[], line: number, parent: Statement | null = null): Statement | null {
  for (const statement of statements) {
    if (statement.line === line) return parent;
    const found = parentOf(statement.children, line, statement);
    if (found) return found;
  }
  return null;
}

/**
 * Sets one option of a statement (`style sliding`, `color sage`, `entrance`), wherever it is written:
 * inline or on its own line. null removes it; '' writes a bare flag.
 */
export function setOption(source: string, statement: Statement, name: string, value: string | null, units: DocUnits): EditResult {
  const spec = keywordSpec(statement.keyword);
  const prop = spec ? findProp(spec, name) : undefined;
  if (!spec || !prop) throw new Error(`"${statement.keyword}" has no option "${name}".`);
  const written = value === null ? '' : value === '' ? prop.name : `${prop.name} ${value.split(' ').map(quoteIfNeeded).join(' ')}`;
  const ownLines = attributeLinesOf(statement, spec, units).filter(own => own.parts.props.some(part => part.name === prop.name));
  // Written on several lines (curve start, curve end): one line takes the new value, the rest go.
  if (ownLines.length > 1) {
    let text = source;
    for (const extra of [...ownLines.slice(1)].reverse()) text = editAttribute(text, extra.line, extra.parts, prop.name, '');
    const only = statementAt(parseSource(text).statements, statement.line);
    if (!only) throw new Error(`No statement on line ${statement.line + 1}.`);
    return setOption(text, only, name, value, units);
  }
  const own = ownLines[0];
  if (own) return { source: editAttribute(source, own.line, own.parts, prop.name, written), line: statement.line };
  const inline = lineParts(statement, units).props.find(entry => entry.name === prop.name);
  if (inline) {
    const last = inline.values[inline.values.length - 1] ?? inline.key;
    const text = source.split('\n')[statement.line] ?? '';
    // Take the space before the key with it, so removing leaves no double space.
    const start = inline.key.start > 0 && text[inline.key.start - 1] === ' ' ? inline.key.start - 1 : inline.key.start;
    return { source: applyEdits(source, [{ line: statement.line, start, end: last.end, text: written ? ` ${written}` : '' }]), line: statement.line };
  }
  if (value === null) return { source, line: statement.line };
  const end = lineEnd(statement);
  return { source: applyEdits(source, [{ line: statement.line, start: end, end, text: ` ${written}` }]), line: statement.line };
}

/**
 * Rewrites one attribute on its attribute line ('' removes it, and the line when nothing is left), giving the
 * line its `.` if it had none.
 */
function editAttribute(source: string, line: Statement, parts: LineParts, name: string, written: string): string {
  const part = parts.props.find(each => each.name === name);
  if (!part) throw new Error(`Line ${line.line + 1} does not set "${name}".`);
  if (!written && parts.props.length === 1 && !parts.positional.length) return removeBlock(source, line);
  const last = part.values[part.values.length - 1] ?? part.key, text = source.split('\n')[line.line] ?? '';
  const start = !written && part.key !== line.keywordToken && text[part.key.start - 1] === ' ' ? part.key.start - 1 : part.key.start;
  const end = !written && part.key === line.keywordToken ? last.end + (text.slice(last.end).match(/^ +/)?.[0].length ?? 0) : last.end;
  const edits: TextEdit[] = [{ line: line.line, start, end, text: written }];
  if (!line.mark) edits.push({ line: line.line, start: line.keywordToken.start, end: line.keywordToken.start, text: '. ' });
  return applyEdits(source, edits);
}

/** Renames a statement: replaces its "label", or writes one after the keyword. */
export function setLabel(source: string, statement: Statement, label: string): EditResult {
  const text = `"${label.replace(/"/g, "'")}"`;
  // The name may be on its own `. name` line: it is changed there.
  const token = statement.labelToken;
  if (token) return { source: applyEdits(source, [{ line: token.line, start: token.start, end: token.end, text }]), line: statement.line };
  const end = statement.keywordToken.end;
  return { source: applyEdits(source, [{ line: statement.line, start: end, end, text: ` ${text}` }]), line: statement.line };
}

/** Sets the index-th positional value (a room's width or depth, an opening's width); missing earlier ones are not invented. */
export function setPositional(source: string, statement: Statement, index: number, value: string, units: DocUnits): EditResult {
  // Written as a line of its own (width 5ft): change it there.
  const spec = keywordSpec(statement.keyword), name = spec?.positional[index]?.name;
  const own = spec && name ? attributeLinesOf(statement, spec, units).flatMap(each => each.parts.props).find(part => part.name === name || (name === 'depth' && part.name === 'height')) : undefined;
  if (spec && own) return setOption(source, statement, own.name, value, units);
  const { positional } = lineParts(statement, units);
  const token = positional[index];
  if (token) return { source: applyEdits(source, [{ line: token.line, start: token.start, end: token.end, text: value }]), line: statement.line };
  if (index !== positional.length) throw new Error(`Set value ${index} after the ones before it.`);
  const after = positional[positional.length - 1] ?? (statement.labelToken?.line === statement.line ? statement.labelToken : statement.keywordToken);
  return { source: applyEdits(source, [{ line: statement.line, start: after.end, end: after.end, text: ` ${value}` }]), line: statement.line };
}

/** The `finish` block of a space, created when missing; returns the new source and the block's statement in it. */
function finishBlock(source: string, spaceLine: number): { source: string; finish: Statement } {
  const space = statementAt(parseSource(source).statements, spaceLine);
  if (!space) throw new Error(`No statement on line ${spaceLine + 1}.`);
  const existing = space.children.find(child => keywordSpec(child.keyword)?.name === 'finish');
  if (existing) return { source, finish: existing };
  const added = insertChild(source, space, 'finish');
  const finish = statementAt(parseSource(added.source).statements, added.line);
  if (!finish) throw new Error('Could not find the new finish line.');
  return { source: added.source, finish };
}

/** Sets the room's floor material (the value on its `finish` line); null clears it. */
export function setFloorFinish(source: string, spaceLine: number, material: string | null): EditResult {
  const { source: withBlock, finish } = finishBlock(source, spaceLine);
  const token = finish.args.find(arg => arg.line === finish.line);
  if (token) return { source: applyEdits(withBlock, [{ line: finish.line, start: token.start - 1, end: token.end, text: material ? ` ${material}` : '' }]), line: spaceLine };
  if (!material) return { source: withBlock, line: spaceLine };
  const end = finish.keywordToken.end;
  return { source: applyEdits(withBlock, [{ line: finish.line, start: end, end, text: ` ${material}` }]), line: spaceLine };
}

/** Sets a whole-wall finish (`wall SIDE MATERIAL [color C]`, side n/s/e/w or all) in the room's finish block; null material removes it. */
export function setWallFinish(source: string, spaceLine: number, side: Side | 'all', material: string | null, color: string | null, extras?: { readonly height: string | null; readonly slats: boolean }): EditResult {
  const { source: withBlock, finish } = finishBlock(source, spaceLine);
  // A whole-wall line has no width after its material.
  const whole = finish.children.find(child => keywordSpec(child.keyword)?.name === 'wall' && child.args[0]?.text.toLowerCase() === side && !/^\d|^\./.test(child.args[2]?.text ?? ''));
  // Height and slats stay as written unless given.
  const written = whole ? withBlock.split('\n')[whole.line] ?? '' : '';
  const keep = extras ?? { height: /\bheight\s+(\S+)/.exec(written)?.[1] ?? null, slats: /\bslats\b/.test(written) };
  const body = material ? `wall ${side} ${material}${keep.height ? ` height ${keep.height}` : ''}${keep.slats ? ' slats' : ''}${color ? ` color ${quoteIfNeeded(color)}` : ''}` : null;
  if (whole) {
    if (!body) return { source: removeBlock(withBlock, whole), line: spaceLine };
    const lines = withBlock.split('\n');
    lines[whole.line] = prefixOf(lines, whole) + body;
    return { source: lines.join('\n'), line: spaceLine };
  }
  if (!body) return { source, line: spaceLine };
  return { source: insertChild(withBlock, finish, body).source, line: spaceLine };
}

/** Makes one side of a room a half wall of a height, with what fills the rest; null height removes it. */
export function setHalfWall(source: string, spaceLine: number, side: Side, height: string | null, above: 'grill' | 'glass' | null): EditResult {
  const space = statementAt(parseSource(source).statements, spaceLine);
  if (!space) throw new Error(`No room on line ${spaceLine + 1}.`);
  const existing = space.children.find(child => keywordSpec(child.keyword)?.name === 'halfwall' && child.args[0]?.text.toLowerCase() === side);
  const body = height ? `halfwall ${side} ${height}${above ? ` above ${above}` : ''}` : null;
  if (existing) {
    if (!body) return { source: removeBlock(source, existing), line: spaceLine };
    const lines = source.split('\n');
    lines[existing.line] = prefixOf(lines, existing) + body;
    return { source: lines.join('\n'), line: spaceLine };
  }
  return body ? { source: insertChild(source, space, body).source, line: spaceLine } : { source, line: spaceLine };
}

/** Sets the room's ceiling (`ceiling MATERIAL [color C]`); null material removes it. */
export function setCeiling(source: string, spaceLine: number, material: string | null, color: string | null): EditResult {
  const { source: withBlock, finish } = finishBlock(source, spaceLine);
  const ceiling = finish.children.find(child => keywordSpec(child.keyword)?.name === 'ceiling');
  const height = ceiling ? /\bheight\s+\S+/.exec(withBlock.split('\n')[ceiling.line] ?? '')?.[0] : undefined;
  const body = material ? `ceiling ${material}${height ? ` ${height}` : ''}${color ? ` color ${quoteIfNeeded(color)}` : ''}` : null;
  if (ceiling) {
    if (!body) return { source: removeBlock(withBlock, ceiling), line: spaceLine };
    const lines = withBlock.split('\n');
    lines[ceiling.line] = prefixOf(lines, ceiling) + body;
    return { source: lines.join('\n'), line: spaceLine };
  }
  if (!body) return { source, line: spaceLine };
  return { source: insertChild(withBlock, finish, body).source, line: spaceLine };
}
