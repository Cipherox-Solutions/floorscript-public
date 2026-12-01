import type { Compiled } from '../engine/compile.ts';
import { statementAt } from '../engine/edits.ts';
import { roomsOf } from './tools.ts';

/** What the person picked on the page: a statement's 0-based line, and the side when it is one wall of a room. */
export interface Selection {
  readonly line: number;
  readonly side: string | null;
  /** The line's text (indentation aside) when it was picked, to find it again after an edit moves it. */
  readonly text: string;
}

/** The selection as the agent hears it; `line` is 1-based like get_plan's source. */
export interface SelectionSummary {
  readonly kind: 'room' | 'wall' | 'thing';
  readonly what: string;
  readonly text: string;
  readonly line: number;
  readonly room: { readonly number: number; readonly label: string; readonly floor: string } | null;
}

const SIDE_NAMES: Readonly<Record<string, string>> = { n: 'north', e: 'east', s: 'south', w: 'west' };
const lineText = (compiled: Compiled, line: number): string => (compiled.source.split('\n')[line] ?? '').trim();

export function selectionAt(compiled: Compiled, line: number, side: string | null = null): Selection | null {
  if (!statementAt(compiled.tree.statements, line)) return null;
  return { line, side, text: lineText(compiled, line) };
}

/** The same selection after the source changed: on its line still, or the nearest line with its text, or gone. */
export function follow(selection: Selection, compiled: Compiled): Selection | null {
  if (lineText(compiled, selection.line) === selection.text && statementAt(compiled.tree.statements, selection.line)) return selection;
  const lines = compiled.source.split('\n');
  let best: number | null = null;
  lines.forEach((text, line) => {
    if (text.trim() === selection.text && (best === null || Math.abs(line - selection.line) < Math.abs(best - selection.line))) best = line;
  });
  return best === null ? null : selectionAt(compiled, best, selection.side);
}

export function describe(compiled: Compiled, selection: Selection): SelectionSummary | null {
  const statement = statementAt(compiled.tree.statements, selection.line);
  if (!statement) return null;
  // The innermost room whose block holds the line: the room itself when a room is picked.
  const room = roomsOf(compiled)
    .filter(each => { const block = statementAt(compiled.tree.statements, each.line); return !!block && block.line <= selection.line && selection.line <= block.lastLine; })
    .reduce<ReturnType<typeof roomsOf>[number] | null>((inner, each) => (inner && inner.line > each.line ? inner : each), null);
  const kind = room?.line !== selection.line ? 'thing' : selection.side ? 'wall' : 'room';
  const roomName = room ? room.label || `room ${room.number}` : '';
  const what = kind === 'wall' ? `the ${SIDE_NAMES[selection.side ?? ''] ?? selection.side} wall of ${roomName}`
    : kind === 'room' ? `the room ${roomName}`
    : statement.label ? `${statement.keyword} "${statement.label}"` : statement.keyword;
  return { kind, what, text: selection.text, line: selection.line + 1, room: room ? { number: room.number, label: room.label, floor: room.floor } : null };
}

/** Same thing selected: what it is and its text, not its line, which an edit above it shifts. */
export const selectionKey = (summary: SelectionSummary | null): string => (summary ? `${summary.what}
${summary.text}` : '');

/** The note the agent gets when the person selects something or lets go, or when an edit removed the selected thing. */
export function selectionNote(summary: SelectionSummary | null, gone = false): string {
  if (!summary) return gone ? 'The selected thing is no longer in the plan: nothing is selected now.' : 'The person cleared the selection: nothing is selected now.';
  const where = summary.kind === 'thing' && summary.room ? ` in room ${summary.room.number} "${summary.room.label}"` : '';
  return `The person selected ${summary.what}${where} on the page: line ${summary.line}, "${summary.text}". "This", "it" or "that" now means it.`;
}
