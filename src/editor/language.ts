import { HighlightStyle, indentService, foldService, StreamLanguage, syntaxHighlighting, type StreamParser, type StringStream } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { tags } from '@lezer/highlight';
import { blankOut, commentSpans } from '../engine/parse.ts';
import { ALL_PROP_NAMES, CHOICE_DOCS, findProp, keywordSpec, type KeywordGroup } from '../engine/schema.ts';

/** attribute: the line started with `.`, so its words are the attributes of the line above. */
export interface LineState { atLineStart: boolean; keyword: string | null; inBlockComment: boolean; attribute: boolean }

const TOKEN_FOR_GROUP: Readonly<Record<KeywordGroup, string>> = {
  document: 'keyword', structure: 'keyword', site: 'labelName', space: 'typeName', opening: 'tagName', finish: 'tagName',
  furniture: 'className', fixtures: 'className', electrical: 'macroName',
};
const NUMBER = /^(\d*\.?\d+)(ft|mm|cm|m|in|'|"|deg|°|fr)?((\d*\.?\d+)(ft|mm|cm|m|in|'|"))*(?=\s|$)/;

/** The highlighter, also used for the code shown on the docs site. */
export const floorscriptTokens: StreamParser<LineState> = {
  name: 'floorscript',
  startState: () => ({ atLineStart: true, keyword: null, inBlockComment: false, attribute: false }),
  token(stream: StringStream, state: LineState): string | null {
    if (stream.sol()) { state.atLineStart = true; state.keyword = null; state.attribute = false; }
    if (state.inBlockComment || stream.match('/*')) {
      state.inBlockComment = !stream.skipTo('*/');
      if (state.inBlockComment) stream.skipToEnd(); else stream.match('*/');
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//') || stream.peek() === '#') { stream.skipToEnd(); return 'comment'; }
    if (state.atLineStart && stream.match(/^[*\-•](?=\s)/)) return 'meta';
    if (state.atLineStart && !state.attribute && stream.match(/^\.(?=\s|$|[a-z])/i)) { state.attribute = true; return 'meta'; }
    if (stream.peek() === '"') {
      stream.next();
      stream.eatWhile(char => char !== '"');
      stream.eat('"');
      state.atLineStart = false;
      return 'string';
    }
    if (stream.match('/')) return 'operator';
    if (stream.match(NUMBER)) { state.atLineStart = false; return 'number'; }
    const match = stream.match(/^[^\s"]+/);
    const word = Array.isArray(match) ? (match[0] ?? '').toLowerCase() : '';
    if (!word) { stream.next(); return null; }
    if (state.atLineStart && state.attribute) { state.atLineStart = false; return ALL_PROP_NAMES.has(word) ? 'propertyName' : 'invalid'; }
    if (state.atLineStart) {
      state.atLineStart = false;
      const spec = keywordSpec(word);
      state.keyword = spec?.name ?? word;
      if (spec) return TOKEN_FOR_GROUP[spec.group];
      return ALL_PROP_NAMES.has(word) ? 'propertyName' : 'invalid';
    }
    const spec = state.keyword ? keywordSpec(state.keyword) : undefined;
    if (spec && findProp(spec, word)) return 'propertyName';
    if (ALL_PROP_NAMES.has(word) && !spec) return 'propertyName';
    if (word in CHOICE_DOCS || word === 'center') return 'atom';
    return 'variableName';
  },
  languageData: { commentTokens: { line: '//', block: { open: '/*', close: '*/' } } },
};
const floorscriptLanguage = StreamLanguage.define<LineState>(floorscriptTokens);

export const highlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--syn-keyword)', fontWeight: '600' },
  { tag: tags.typeName, color: 'var(--syn-space)', fontWeight: '600' },
  { tag: tags.tagName, color: 'var(--syn-opening)' },
  { tag: tags.className, color: 'var(--syn-item)' },
  { tag: tags.labelName, color: 'var(--syn-site)', fontWeight: '600' },
  { tag: tags.macroName, color: 'var(--syn-electrical)' },
  { tag: tags.propertyName, color: 'var(--syn-prop)' },
  { tag: tags.atom, color: 'var(--syn-atom)' },
  { tag: tags.number, color: 'var(--syn-number)' },
  { tag: tags.string, color: 'var(--syn-string)' },
  { tag: tags.comment, color: 'var(--syn-comment)', fontStyle: 'italic' },
  { tag: tags.operator, color: 'var(--syn-prop)' },
  { tag: tags.meta, color: 'var(--syn-comment)' },
  { tag: tags.invalid, color: 'var(--err)', textDecoration: 'underline wavy' },
]);

const TAB = 2;
function indentWidth(text: string): number {
  let width = 0;
  for (const char of text) { if (char === ' ') width++; else if (char === '\t') width += TAB; else break; }
  const rest = text.trimStart();
  const bullet = /^[*\-•]\s+/.exec(rest);
  return width + (bullet ? bullet[0].length : 0);
}
const codeOf = (text: string): string => blankOut(text, commentSpans(text, false).spans).trimEnd();

/** New lines indent under a statement that takes children (space → window/door/sofa…). */
const smartIndent = indentService.of((context, position) => {
  // On Enter the break sits inside the current line: the text before it counts as the previous line.
  const current = context.state.doc.lineAt(position);
  const firstLine = position > current.from ? current.number : current.number - 1;
  for (let lineNumber = firstLine; lineNumber >= 1; lineNumber--) {
    const full = context.state.doc.line(lineNumber).text;
    const text = lineNumber === current.number ? full.slice(0, position - current.from) : full;
    const code = codeOf(text);
    if (!code.trim()) continue;
    const body = code.trim().replace(/^[*\-•]\s+/, '');
    // An attribute line holds no things, so the next line stays level with it.
    const spec = /^\.(?=\s|[a-z])/i.test(body) ? undefined : keywordSpec(body.split(/\s+/)[0] ?? '');
    return indentWidth(text) + (spec && spec.children.length ? TAB : 0);
  }
  return 0;
});

/** A statement folds over the lines indented under it. */
const indentFolding = foldService.of((state, from) => {
  const line = state.doc.lineAt(from);
  if (!codeOf(line.text).trim()) return null;
  const base = indentWidth(line.text);
  let last = line.number;
  for (let next = line.number + 1; next <= state.doc.lines; next++) {
    const text = state.doc.line(next).text;
    if (!codeOf(text).trim()) continue;
    if (indentWidth(text) <= base) break;
    last = next;
  }
  return last > line.number ? { from: line.to, to: state.doc.line(last).to } : null;
});

export function floorscript(): Extension {
  return [floorscriptLanguage, syntaxHighlighting(highlightStyle), smartIndent, indentFolding];
}
export { indentWidth, codeOf };
