import { compile, type Compiled } from '../engine/compile.ts';
import { insertChild, insertItem, removeBlock, statementAt } from '../engine/edits.ts';
import type { Diagnostic } from '../engine/model.ts';
import { parseSource, type Statement } from '../engine/parse.ts';
import { ITEM_GROUPS, keywordSpec } from '../engine/schema.ts';
import { UNIT_FT, type DocUnits } from '../engine/units.ts';
import type { SelectionSummary } from './selection.ts';

/**
 * The client tools the voice agent calls. Pure: the page passes a host that holds the editor and the 3D view,
 * so these run in tests without a DOM. Every tool answers a JSON string and never throws at the agent.
 */

/** A space as the agent and the room list see it; `number` is its 1-based place in plan order. */
export interface PlanRoom {
  readonly number: number;
  readonly label: string;
  readonly floor: string;
  readonly floorIndex: number;
  /** 0-based source line of its `space` (or stair, void, balcony) statement. */
  readonly line: number;
  readonly kind: string;
  readonly roomKind: string;
  /** Its narrower kind (toilet, lounge…), or its family again. */
  readonly subkind: string;
  /** Inside the walls, written in the plan's units ("14 ft by 12 ft"). */
  readonly size: string;
}

export interface VoiceHost {
  source(): string;
  /** Puts the new source in the editor; the page recompiles and redraws. */
  commit(next: string): void;
  focus(room: PlanRoom): void;
  /** What the person has selected on the page, if anything. */
  selected(): SelectionSummary | null;
}

export type ToolHandler = (parameters: unknown) => string;
export type VoiceToolName = 'get_plan' | 'apply_edit' | 'focus_room' | 'undo';
export type VoiceTools = Readonly<Record<VoiceToolName, ToolHandler>>;

const ITEM_GROUP_NAMES: ReadonlySet<string> = new Set(ITEM_GROUPS);

function lengthText(feet: number, units: DocUnits): string {
  if (units === 'm') return `${Math.round(feet / UNIT_FT.m * 100) / 100} m`;
  return `${Math.round(feet * 2) / 2} ft`;
}

export function roomsOf(compiled: Compiled): PlanRoom[] {
  const units = compiled.document.units;
  return compiled.floors.flatMap((layout, floorIndex) => layout.spaces.map(placed => ({ placed, floorIndex, floor: layout.floor.label })))
    .map(({ placed, floorIndex, floor }, index) => ({
      number: index + 1,
      label: placed.space.label,
      floor,
      floorIndex,
      line: placed.space.line,
      kind: placed.space.kind,
      roomKind: placed.space.roomKind,
      subkind: placed.space.subkind,
      size: `${lengthText(placed.clear.width, units)} by ${lengthText(placed.clear.height, units)}`,
    }));
}

export type RoomMatch = { readonly room: PlanRoom } | { readonly error: string };

const roomName = (room: PlanRoom): string => `${room.number} "${room.label}" (${room.floor})`;

/**
 * A room said aloud: its exact name first (a room may be called "Room 1"), then its number in the list,
 * then a name that is part of what was said or the other way round.
 */
export function resolveRoom(rooms: readonly PlanRoom[], said: string | number): RoomMatch {
  const query = String(said).trim().toLowerCase().replace(/^the\s+/, '');
  if (!query) return { error: 'Say which room: its name or its number.' };
  const one = (found: readonly PlanRoom[], what: string): RoomMatch | null => {
    const distinct = found.filter((room, index) => found.findIndex(other => other.line === room.line) === index);
    if (distinct.length === 1 && distinct[0]) return { room: distinct[0] };
    if (distinct.length > 1) return { error: `Several rooms match ${what}: ${distinct.map(roomName).join(', ')}. Use the number.` };
    return null;
  };
  const exact = one(rooms.filter(room => room.label.toLowerCase() === query), `"${said}"`);
  if (exact) return exact;
  const number = /^(?:room\s*)?(?:number\s*|no\.?\s*|#\s*)?(\d+)$/.exec(query)?.[1];
  if (number !== undefined) {
    const named = one(rooms.filter(room => room.label.toLowerCase() === `room ${number}`), `"Room ${number}"`);
    if (named) return named;
    const byNumber = rooms.find(room => room.number === Number(number));
    if (byNumber) return { room: byNumber };
  }
  const partial = one(rooms.filter(room => room.label && (room.label.toLowerCase().includes(query) || query.includes(room.label.toLowerCase()))), `"${said}"`);
  if (partial) return partial;
  return { error: `No room matches "${said}". Rooms: ${rooms.map(roomName).join(', ') || 'none yet'}.` };
}

interface Problem { readonly line: number; readonly text: string; readonly message: string }

/** Diagnostics an edit added: a message counted more often than before. Line numbers shift, messages do not. */
function added(before: readonly Diagnostic[], after: readonly Diagnostic[], severity: Diagnostic['severity'], source: string): Problem[] {
  const seen = new Map<string, number>();
  for (const diagnostic of before) if (diagnostic.severity === severity) seen.set(diagnostic.message, (seen.get(diagnostic.message) ?? 0) + 1);
  const lines = source.split('\n');
  return after.filter(diagnostic => {
    if (diagnostic.severity !== severity) return false;
    const left = seen.get(diagnostic.message) ?? 0;
    seen.set(diagnostic.message, left - 1);
    return left <= 0;
  }).map(diagnostic => ({ line: diagnostic.line + 1, text: (lines[diagnostic.line] ?? '').trim(), message: diagnostic.message }));
}

const reply = (body: Readonly<Record<string, unknown>>): string => JSON.stringify(body);
const failure = (message: string): string => reply({ ok: false, error: message });

function field(parameters: unknown, name: string): string | undefined {
  if (typeof parameters !== 'object' || parameters === null) return undefined;
  const value = (parameters as Record<string, unknown>)[name];
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? value : undefined;
}

/** Splits written lines into top-level blocks (a line and the deeper lines under it), indentation made relative. */
function blocksOf(text: string): string[][] {
  const lines = text.replace(/\r/g, '').split('\n').map(line => line.replace(/\s+$/, '')).filter(line => line.trim());
  const base = Math.min(...lines.map(line => line.length - line.trimStart().length));
  const blocks: string[][] = [];
  for (const line of lines) {
    const relative = line.slice(base);
    if (!/^\s/.test(relative) || !blocks.length) blocks.push([relative.trimStart()]);
    else blocks[blocks.length - 1]?.push(relative);
  }
  return blocks;
}

/** Inserts one block under a space: items go into their furniture / fixtures / electrical group, the rest straight under it. */
function insertBlock(source: string, spaceLine: number, block: readonly string[]): string {
  const space = statementAt(parseSource(source).statements, spaceLine);
  if (!space) throw new Error(`No statement on line ${spaceLine + 1}.`);
  const [first, ...rest] = block;
  if (first === undefined) return source;
  const word = first.split(/\s+/)[0] ?? '';
  const group = keywordSpec(word)?.group;
  const placed = group && ITEM_GROUP_NAMES.has(group) && !ITEM_GROUP_NAMES.has(word.toLowerCase())
    ? insertItem(source, space, group, first)
    : insertChild(source, space, first);
  if (!rest.length) return placed.source;
  const lines = placed.source.split('\n');
  const indent = /^\s*/.exec(lines[placed.line] ?? '')?.[0] ?? '';
  lines.splice(placed.line + 1, 0, ...rest.map(line => indent + line));
  return lines.join('\n');
}

/** The one line whose text (indentation aside) is `find`, optionally only inside a room's block. */
function findLine(source: string, find: string, within: Statement | null): { line: number } | { error: string } {
  const wanted = find.trim();
  if (!wanted || wanted.includes('\n')) return { error: '`find` must be the text of one line.' };
  const lines = source.split('\n');
  const from = within ? within.line : 0, to = within ? within.lastLine : lines.length - 1;
  const hits: number[] = [];
  for (let line = from; line <= to; line++) if ((lines[line] ?? '').trim() === wanted) hits.push(line);
  if (hits.length === 1 && hits[0] !== undefined) return { line: hits[0] };
  if (!hits.length) return { error: `No line reads "${wanted}"${within ? ' in that room' : ''}. Call get_plan and copy the line exactly.` };
  return { error: `${hits.length} lines read "${wanted}" (lines ${hits.map(line => line + 1).join(', ')}). Pass room to narrow it down.` };
}

export function createVoiceTools(host: VoiceHost): VoiceTools {
  const history: string[] = [];

  const roomStatement = (source: string, compiled: Compiled, said: string | undefined): { statement: Statement; room: PlanRoom } | { error: string } => {
    if (said === undefined) return { error: 'Pass room: its name or its number.' };
    const match = resolveRoom(roomsOf(compiled), said);
    if ('error' in match) return match;
    const statement = statementAt(parseSource(source).statements, match.room.line);
    if (!statement) return { error: `Room ${match.room.number} has no statement on line ${match.room.line + 1}.` };
    return { statement, room: match.room };
  };

  /** Compiles the proposed source; commits it only when it adds no errors. */
  const propose = (before: string, beforeCompiled: Compiled, next: string, done: string): string => {
    if (next === before) return failure('That edit changes nothing.');
    const compiled = compile(next);
    const errors = added(beforeCompiled.diagnostics, compiled.diagnostics, 'error', next);
    if (errors.length) return reply({ ok: false, error: 'Not applied: the edit adds errors. Fix them and try again.', errors });
    history.push(before);
    host.commit(next);
    const warnings = added(beforeCompiled.diagnostics, compiled.diagnostics, 'warn', next);
    return reply({ ok: true, done, ...(warnings.length ? { warnings } : {}) });
  };

  const applyEdit = (parameters: unknown): string => {
    const action = field(parameters, 'action');
    const source = host.source(), compiled = compile(source);
    switch (action) {
      case 'insert': {
        const target = roomStatement(source, compiled, field(parameters, 'room'));
        if ('error' in target) return failure(target.error);
        const blocks = blocksOf(field(parameters, 'lines') ?? '');
        if (!blocks.length) return failure('Pass lines: the FloorScript lines to add.');
        let next = source;
        // Later blocks go after earlier ones: re-read the room each time, its last line moves.
        for (const block of blocks) next = insertBlock(next, target.statement.line, block);
        return propose(source, compiled, next, `Added to ${target.room.label}: ${blocks.map(block => block[0]).join('; ')}`);
      }
      case 'replace_line':
      case 'remove': {
        const said = field(parameters, 'room');
        const target = said === undefined ? null : roomStatement(source, compiled, said);
        if (target && 'error' in target) return failure(target.error);
        const found = findLine(source, field(parameters, 'find') ?? '', target ? target.statement : null);
        if ('error' in found) return failure(found.error);
        if (action === 'remove') {
          const statement = statementAt(parseSource(source).statements, found.line);
          if (!statement) return failure(`Line ${found.line + 1} is not a statement.`);
          return propose(source, compiled, removeBlock(source, statement), `Removed: ${(source.split('\n')[found.line] ?? '').trim()}`);
        }
        const replacement = blocksOf(field(parameters, 'replace') ?? '').flat();
        if (!replacement.length) return failure('Pass replace: the new text of the line (use action remove to delete it).');
        const lines = source.split('\n');
        const indent = /^\s*/.exec(lines[found.line] ?? '')?.[0] ?? '';
        lines.splice(found.line, 1, ...replacement.map(line => indent + line));
        return propose(source, compiled, lines.join('\n'), `Changed line ${found.line + 1} to: ${replacement[0]}`);
      }
      case 'replace_source': {
        const next = field(parameters, 'source');
        if (!next?.trim()) return failure('Pass source: the whole plan.');
        return propose(source, compiled, next, 'Replaced the whole plan.');
      }
      default:
        return failure(`Unknown action "${action ?? ''}": use insert, replace_line, remove or replace_source.`);
    }
  };

  const guarded = (handler: ToolHandler): ToolHandler => parameters => {
    try {
      return handler(parameters);
    } catch (error) {
      return failure(error instanceof Error ? error.message : String(error));
    }
  };

  return {
    get_plan: guarded(() => {
      const source = host.source(), compiled = compile(source);
      const problems = compiled.diagnostics.filter(diagnostic => diagnostic.severity !== 'info');
      return reply({
        ok: true,
        units: compiled.document.units,
        selected: host.selected(),
        rooms: roomsOf(compiled).map(({ number, label, floor, kind, roomKind, subkind, size }) => ({ number, label, floor, kind, roomKind, subkind, size })),
        problems: problems.slice(0, 20).map(diagnostic => ({ line: diagnostic.line + 1, severity: diagnostic.severity, message: diagnostic.message })),
        source: source.split('\n').map((text, index) => `${index + 1}| ${text}`).join('\n'),
      });
    }),
    apply_edit: guarded(applyEdit),
    focus_room: guarded(parameters => {
      const said = field(parameters, 'room');
      if (said === undefined) return failure('Pass room: its name or its number.');
      const match = resolveRoom(roomsOf(compile(host.source())), said);
      if ('error' in match) return failure(match.error);
      host.focus(match.room);
      const { number, label, floor, size } = match.room;
      return reply({ ok: true, room: { number, label, floor, size } });
    }),
    undo: guarded(() => {
      const previous = history.pop();
      if (previous === undefined) return failure('Nothing to undo: no voice edit was made on this page yet.');
      host.commit(previous);
      return reply({ ok: true, done: 'Undid the last edit.' });
    }),
  };
}
