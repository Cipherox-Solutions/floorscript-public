import { CATALOG_BY_KEYWORD, madeFor, offeredIn, type RoomKind } from '../engine/catalog.ts';
import { roomKindOf } from '../engine/model.ts';
import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import type { EditorState } from '@codemirror/state';
import { hoverTooltip, type Tooltip } from '@codemirror/view';
import type { Compiled } from '../engine/compile.ts';
import { sideName } from '../engine/layout.ts';
import { parseSource } from '../engine/parse.ts';
import {
  CHOICE_DOCS, DOCUMENT_SPEC, findProp, keywordSpec, signatureOf, SPACE_KEYWORDS, valuesSpec,
  type KeywordSpec, type PropSpec, type ValueSpec,
} from '../engine/schema.ts';
import { formatArea, formatDimension } from '../engine/units.ts';
import { codeOf, indentWidth } from './language.ts';
import { previewCard, previewOf, type Preview } from '../app/preview.ts';

/** Where the cursor is, in grammar terms: which statement it is in and which value comes next. */
export interface CursorContext {
  readonly parent: KeywordSpec;
  /** The parent's line number, null at the top level. */
  readonly parentLine: number | null;
  /** Statement on the cursor's line (null while its keyword is being typed). */
  readonly statement: KeywordSpec | null;
  /** The line's keyword is a property of the parent, written on its own line. */
  readonly propLine: PropSpec | null;
  readonly wordFrom: number;
  readonly word: string;
  /** Completed words after the keyword, labels excluded. */
  readonly args: readonly string[];
  readonly hasLabel: boolean;
  readonly inLabel: boolean;
}

function parentAt(state: EditorState, lineNumber: number, ownIndent: number): { spec: KeywordSpec; line: number | null } {
  let indent = ownIndent;
  for (let number = lineNumber - 1; number >= 1; number--) {
    const text = state.doc.line(number).text;
    const code = codeOf(text);
    if (!code.trim()) continue;
    const width = indentWidth(text);
    if (width >= indent) continue;
    const word = code.trim().replace(/^[*\-•]\s+/, '').split(/\s+/)[0] ?? '';
    // A line that sets an option of the line above takes that option's values, by name.
    const setting = findProp(parentAt(state, number, width).spec, word);
    if (setting && setting.values.length) return { spec: valuesSpec(setting), line: number };
    const spec = keywordSpec(word);
    if (spec) return { spec, line: number };
    indent = width;
  }
  return { spec: DOCUMENT_SPEC, line: null };
}

const wordsOf = (text: string): string[] => codeOf(text).trim().replace(/^[*\-•]\s+/, '').match(/"[^"]*"|\S+/g) ?? [];

/** The parent's options already set, on its own line or on lines under it (but not the line being typed). */
function writtenOptions(state: EditorState, parent: KeywordSpec, parentLine: number, currentLine: number): Set<string> {
  const written = new Set<string>();
  const header = state.doc.line(parentLine).text, [, ...args] = wordsOf(header);
  let values = 0, pending = 0;
  for (const word of args) {
    if (word.startsWith('"')) continue;
    const prop = findProp(parent, word);
    if (prop) { written.add(prop.name); pending = prop.values.length; } else if (pending) pending--; else values++;
  }
  // Values written in order stand for their own lines (a room's depth option is called height).
  for (const value of parent.positional.slice(0, values)) { written.add(value.name); if (value.name === 'depth') written.add('height'); }
  for (let number = parentLine + 1; number <= state.doc.lines; number++) {
    const text = state.doc.line(number).text;
    if (!codeOf(text).trim()) continue;
    if (indentWidth(text) <= indentWidth(header)) break;
    const prop = number === currentLine ? undefined : findProp(parent, wordsOf(text)[0] ?? '');
    if (prop) written.add(prop.name);
  }
  return written;
}

export function cursorContext(state: EditorState, position: number): CursorContext {
  const line = state.doc.lineAt(position);
  const before = line.text.slice(0, position - line.from);
  const ownIndent = indentWidth(line.text);
  const { spec: parent, line: parentLine } = parentAt(state, line.number, ownIndent);
  const quotes = (before.match(/"/g) ?? []).length;
  const inLabel = quotes % 2 === 1;
  const body = before.trimStart().replace(/^[*\-•]\s+/, '');
  const wordMatch = /[^\s"]*$/.exec(body);
  const word = wordMatch?.[0] ?? '';
  const done = body.slice(0, body.length - word.length);
  const words = (done.match(/"[^"]*"|\S+/g) ?? []);
  const [first, ...rest] = words;
  // An option of the parent wins over a keyword of the same name (a floor's `wall 9in` is not a wall finish).
  const propLine = first ? findProp(parent, first) ?? null : null;
  const statement = first && !propLine ? keywordSpec(first) ?? null : null;
  return {
    parent, parentLine, statement, propLine, wordFrom: position - word.length, word, inLabel,
    args: rest.filter(w => !w.startsWith('"')), hasLabel: rest.some(w => w.startsWith('"')),
  };
}

const VALUE_HINTS: Readonly<Record<string, readonly string[]>> = {
  width: ['12ft', 'fill'], depth: ['10ft', 'fill'], thickness: ['9in', '4.5in'], size: ['12in', 'fill'], span: ['15ft'],
  offset: ['2ft'], x: ['2ft'], step: ['6in', '-6in', '1ft'], y: ['2ft'], height: ['10ft'], sill: ['3ft'], setback: ['5ft'], steps: ['14'],
};

/** The picture card beside a suggestion, when there is something to picture. */
const pictured = (preview: Preview | null): { info: () => HTMLElement } | null => (preview ? { info: () => previewCard(preview) } : null);

function valueOptions(value: ValueSpec | undefined, keyword: string, setting: string = value?.name ?? ''): Completion[] {
  if (!value) return [];
  const choices = value.choices ?? [];
  const options: Completion[] = choices.map(choice => ({ label: choice, type: 'enum', detail: CHOICE_DOCS[choice] ?? value.name, boost: 2, ...pictured(previewOf(keyword, { name: setting, value: choice })) }));
  const hints = value.kind === 'choice' ? [] : (keyword === 'door' && value.name === 'width' ? ['3ft', '2ft6in'] : keyword === 'window' && value.name === 'width' ? ['4ft', '6ft'] : VALUE_HINTS[value.name] ?? []);
  for (const hint of hints) if (!choices.includes(hint)) options.push({ label: hint, type: 'constant', detail: `${value.name} · ${value.kind}`, boost: 1 });
  return options;
}

function propCompletion(prop: PropSpec, inline: boolean, first = false): Completion {
  const placeholders = prop.values.filter(v => !v.optional || v.kind !== 'length').map(v => `#{${v.choices?.[0] ?? VALUE_HINTS[v.name]?.[0] ?? v.name}}`).join(' ');
  return snippetCompletion(`${prop.name}${placeholders ? ' ' + placeholders : ''}`, {
    label: prop.name, type: 'property', detail: inline ? 'option' : 'setting', info: prop.doc, boost: inline ? 0 : first ? 3 : -1,
  });
}

function keywordCompletion(spec: KeywordSpec): Completion {
  return snippetCompletion(spec.snippet || spec.name, {
    label: spec.name, type: spec.group === 'opening' ? 'function' : spec.group === 'space' ? 'class' : spec.group === 'structure' || spec.group === 'document' ? 'keyword' : 'type',
    detail: signatureOf(spec).slice(spec.name.length).trim() || (spec.children.length ? 'group' : ''), info: spec.doc, boost: spec.group === 'space' ? 1 : 0,
    ...pictured(previewOf(spec.name)),
  });
}

/** The kind of the room a line is in (its indentation given), or null outside a room. */
function roomKindAt(state: EditorState, lineNumber: number, indent: number): RoomKind | null {
  for (let number = lineNumber - 1; number >= 1; number--) {
    const text = state.doc.line(number).text, own = text.length - text.trimStart().length;
    if (!text.trim() || own >= indent) continue;
    indent = own;
    const word = text.trim().split(/\s+/)[0]?.toLowerCase() ?? '', name = keywordSpec(word)?.name;
    if (name && (SPACE_KEYWORDS as readonly string[]).includes(name)) {
      const statement = parseSource(state.doc.sliceString(state.doc.line(number).from)).statements[0];
      return statement ? roomKindOf(statement) : null;
    }
  }
  return null;
}

export function floorscriptCompletions(context: CompletionContext): CompletionResult | null {
  const cursor = cursorContext(context.state, context.pos);
  if (cursor.inLabel) return null;
  const typedSpace = context.state.sliceDoc(context.pos - 1, context.pos) === ' ';
  if (!context.explicit && !cursor.word && !typedSpace && cursor.args.length + (cursor.statement || cursor.propLine ? 1 : 0) > 0) return null;
  const validFor = /^[\w.'"-]*$/;

  // Typing the line's first word: what may go inside the parent here.
  if (!cursor.statement && !cursor.propLine && !cursor.args.length && !cursor.hasLabel) {
    const lineStart = context.state.doc.lineAt(context.pos);
    const firstWordStart = lineStart.text.length - lineStart.text.trimStart().length;
    if (context.pos - lineStart.from < firstWordStart) return null;
    const written = cursor.parentLine === null ? new Set<string>() : writtenOptions(context.state, cursor.parent, cursor.parentLine, lineStart.number);
    // In a room, only what suits its kind is offered, what is made for it first.
    const kind = roomKindAt(context.state, lineStart.number, firstWordStart);
    const offered = (spec: KeywordSpec): Completion[] => {
      const entry = CATALOG_BY_KEYWORD.get(spec.name);
      if (!entry || !kind) return [keywordCompletion(spec)];
      return offeredIn(entry, kind) ? [{ ...keywordCompletion(spec), ...(madeFor(entry, kind) ? { boost: 2 } : {}) }] : [];
    };
    // A stair is mostly its settings (type, curve, rail), so they come first there.
    const options = [
      ...cursor.parent.children.map(name => keywordSpec(name)).filter((spec): spec is KeywordSpec => !!spec).flatMap(offered),
      // A curve can be given twice (start, then end).
      ...cursor.parent.props.filter(prop => prop.name === 'curve' || !written.has(prop.name)).map(prop => propCompletion(prop, false, cursor.parent.name === 'stair')),
    ];
    return { from: cursor.wordFrom, options, validFor };
  }

  // A property on its own line: its values.
  if (cursor.propLine) {
    return { from: cursor.wordFrom, options: valueOptions(cursor.propLine.values[Math.min(cursor.args.length, cursor.propLine.values.length - 1)], cursor.parent.name, cursor.propLine.name), validFor };
  }
  const spec = cursor.statement;
  if (!spec) return null;
  const options: Completion[] = [];
  if (spec.label === 'required' && !cursor.hasLabel && !cursor.args.length) {
    options.push(snippetCompletion(`"#{${spec.name === 'floor' ? 'Ground' : 'Name'}}"`, { label: '"Name"', type: 'text', detail: 'label', info: `${spec.name} needs a name in quotes.`, boost: 5 }));
  }
  // Is the previous word a property still waiting for values?
  let pendingProp: PropSpec | undefined, valuesGiven = 0, positionalGiven = 0;
  const used = new Set<string>();
  for (const arg of cursor.args) {
    const prop = findProp(spec, arg);
    if (prop) { pendingProp = prop; valuesGiven = 0; used.add(prop.name); continue; }
    if (pendingProp && valuesGiven < pendingProp.values.length) { valuesGiven++; if (valuesGiven >= pendingProp.values.length) pendingProp = undefined; continue; }
    pendingProp = undefined;
    positionalGiven++;
  }
  if (pendingProp) {
    const next = pendingProp.values[valuesGiven];
    options.push(...valueOptions(next, spec.name, pendingProp.name));
    if (next?.optional || !next) options.push(...spec.props.filter(p => !used.has(p.name) && !p.ofValue).map(p => propCompletion(p, true)));
    return { from: cursor.wordFrom, options, validFor };
  }
  options.push(...valueOptions(spec.positional[positionalGiven], spec.name));
  // On the main line the values are typed in place, not by name.
  options.push(...spec.props.filter(prop => !used.has(prop.name) && !prop.ofValue).map(prop => propCompletion(prop, true)));
  return options.length ? { from: cursor.wordFrom, options, validFor } : null;
}

/** The syntax line shown under the editor, with the value the cursor is on marked. */
export interface Signature { readonly spec: KeywordSpec; readonly parts: readonly { readonly text: string; readonly active: boolean }[]; readonly doc: string }

export function signatureAt(state: EditorState, position: number): Signature | null {
  const cursor = cursorContext(state, position);
  const spec = cursor.statement;
  if (!spec) {
    if (cursor.propLine) return { spec: cursor.parent, parts: [{ text: `${cursor.propLine.name} ${cursor.propLine.values.map(v => v.name.toUpperCase()).join(' ')}`, active: true }], doc: cursor.propLine.doc };
    const allowed = cursor.parent.children.join(' · ');
    return allowed ? { spec: cursor.parent, parts: [{ text: `inside ${cursor.parent.name === 'document' ? 'the top level' : cursor.parent.name}: ${allowed}`, active: false }], doc: '' } : null;
  }
  let positional = 0, activeProp: string | null = null;
  for (const arg of cursor.args) {
    const prop = findProp(spec, arg);
    if (prop) { activeProp = prop.values.length ? prop.name : null; continue; }
    if (activeProp) { activeProp = null; continue; }
    positional++;
  }
  const parts: { text: string; active: boolean }[] = [{ text: spec.name, active: false }];
  if (spec.label === 'required') parts.push({ text: '"NAME"', active: !cursor.hasLabel && !cursor.args.length && !!cursor.word === false });
  spec.positional.forEach((value, index) => parts.push({ text: value.optional ? `[${value.name.toUpperCase()}]` : value.name.toUpperCase(), active: !activeProp && index === positional }));
  if (spec.props.length) parts.push({ text: '·', active: false });
  for (const prop of spec.props.filter(each => !each.ofValue)) parts.push({ text: prop.values.length ? `${prop.name} ${prop.values.map(v => v.name.toUpperCase()).join(' ')}` : prop.name, active: prop.name === activeProp });
  return { spec, parts, doc: spec.doc };
}

function computedInfo(compiled: Compiled, line: number): string | null {
  const units = compiled.document.units, dim = (feet: number): string => formatDimension(feet, units);
  for (const layout of compiled.floors) {
    if (layout.floor.line === line) return `${dim(layout.floor.width)} × ${dim(layout.floor.depth)} · ${formatArea(layout.floor.width * layout.floor.depth, units)} gross · ${layout.spaces.length} spaces`;
    for (const placed of layout.spaces) {
      if (placed.space.line === line) return `Inside the walls: ${dim(placed.clear.width)} × ${dim(placed.clear.height)} · ${formatArea(placed.clear.width * placed.clear.height, units)}${placed.space.finish ? ` · ${placed.space.finish}` : ''}`;
    }
    for (const placed of layout.openings) {
      if (placed.opening.line === line) return `${placed.opening.type} ${dim(placed.width)} on the ${sideName(placed.band.side)} wall, ${dim(placed.at)} from the corner · ${placed.band.exterior ? 'exterior' : 'interior'} wall`;
    }
    for (const placed of layout.items) {
      if (placed.item.line === line) return `${placed.item.label} ${dim(placed.width)} × ${dim(placed.depth)} · turned ${placed.rotation}°`;
    }
  }
  return null;
}

export function floorscriptHover(getCompiled: () => Compiled | null) {
  return hoverTooltip((view, position): Tooltip | null => {
    const line = view.state.doc.lineAt(position);
    const text = line.text;
    let start = position - line.from, end = start;
    while (start > 0 && /[^\s"]/.test(text[start - 1] ?? '')) start--;
    while (end < text.length && /[^\s"]/.test(text[end] ?? '')) end++;
    const word = text.slice(start, end).toLowerCase();
    if (!word) return null;
    const cursor = cursorContext(view.state, line.from + start);
    const spec = keywordSpec(word);
    const owner = cursor.statement ?? cursor.parent;
    const prop = owner ? findProp(owner, word) : undefined;
    let title = '', body = '';
    if (spec && start === text.length - text.trimStart().replace(/^[*\-•]\s+/, '').length) { title = signatureOf(spec); body = spec.doc; }
    else if (prop) { title = `${prop.name} ${prop.values.map(v => v.name.toUpperCase()).join(' ')}`; body = prop.doc; }
    else if (CHOICE_DOCS[word]) { title = word; body = CHOICE_DOCS[word] ?? ''; }
    else if (/^\d/.test(word)) { title = word; body = 'Length: ft, in, \', ", m, cm or mm (12ft6in, 12\'6", 3.8m). A bare number uses the document units.'; }
    const compiled = getCompiled();
    const lineIndex = line.number - 1;
    const info = compiled ? computedInfo(compiled, lineIndex) : null;
    if (!title && !info) return null;
    return {
      pos: line.from + start, end: line.from + end, above: true,
      create: () => {
        const dom = document.createElement('div');
        dom.className = 'fs-hover';
        if (title) { const head = document.createElement('div'); head.className = 'fs-hover-title'; head.textContent = title; dom.append(head); }
        if (body) { const doc = document.createElement('div'); doc.textContent = body; dom.append(doc); }
        if (info) { const computed = document.createElement('div'); computed.className = 'fs-hover-computed'; computed.textContent = info; dom.append(computed); }
        return { dom };
      },
    };
  }, { hoverTime: 350 });
}
