/** The Rules tab's language: highlighting, indenting and suggestions for `rules` blocks. */
import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { indentService, StreamLanguage, syntaxHighlighting, type StreamParser, type StringStream } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { ROOM_KINDS } from '../engine/catalog.ts';
import { RULE_VOCABULARY } from '../engine/ruleCheck.ts';
import { ITEM_KEYWORDS, RULE_LEVELS, RULE_SCOPES, subjectOf, type Subject } from '../engine/ruleLanguage.ts';
import { RULE_SET_TEXT } from '../engine/ruleSets.ts';
import { codeOf, highlightStyle, indentWidth } from './language.ts';

const RELATION_NAMES = new Set(RULE_VOCABULARY.relations.map(relation => relation.name));
const JOINERS = new Set(['not', 'and', 'or', 'have']);
const LEVEL_WORDS = new Set<string>(RULE_LEVELS);
const NUMBER = /^(\d*\.?\d+)(ft|mm|cm|m|in|'|")((\d*\.?\d+)(ft|mm|cm|m|in|'|"))*(?=\s|$)/;

interface RuleLineState { atLineStart: boolean; inBlockComment: boolean }

const ruleTokens: StreamParser<RuleLineState> = {
  name: 'floorscript-rules',
  startState: () => ({ atLineStart: true, inBlockComment: false }),
  token(stream: StringStream, state: RuleLineState): string | null {
    if (stream.sol()) state.atLineStart = true;
    if (state.inBlockComment || stream.match('/*')) {
      state.inBlockComment = !stream.skipTo('*/');
      if (state.inBlockComment) stream.skipToEnd(); else stream.match('*/');
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//') || stream.peek() === '#') { stream.skipToEnd(); return 'comment'; }
    if (state.atLineStart && stream.match(/^[*\-•](?=\s)/)) return 'meta';
    if (stream.peek() === '"') {
      stream.next();
      stream.eatWhile(char => char !== '"');
      stream.eat('"');
      state.atLineStart = false;
      return 'string';
    }
    if (stream.match(NUMBER)) { state.atLineStart = false; return 'number'; }
    const match = stream.match(/^[^\s"]+/);
    const word = Array.isArray(match) ? (match[0] ?? '').toLowerCase() : '';
    if (!word) { stream.next(); return null; }
    const first = state.atLineStart;
    state.atLineStart = false;
    if (word === 'rules' || word === 'on' || JOINERS.has(word)) return 'keyword';
    if (RELATION_NAMES.has(word)) return 'tagName';
    if (LEVEL_WORDS.has(word)) return 'atom';
    if (ITEM_KEYWORDS.has(word)) return 'className';
    if (first && !subjectOf(word)) return 'invalid';
    return 'typeName';
  },
  languageData: { commentTokens: { line: '//', block: { open: '/*', close: '*/' } } },
};

/** After `rules "name"`, a subject or `on`, the next line goes one level in. */
const ruleIndent = indentService.of((context, position) => {
  const current = context.state.doc.lineAt(position);
  const firstLine = position > current.from ? current.number : current.number - 1;
  for (let lineNumber = firstLine; lineNumber >= 1; lineNumber--) {
    const full = context.state.doc.line(lineNumber).text;
    const text = lineNumber === current.number ? full.slice(0, position - current.from) : full;
    const code = codeOf(text).trim();
    if (!code) continue;
    const opens = !/^[*\-•]\s/.test(code) && !(code.startsWith('rules') && !code.includes('"'));
    return indentWidth(text) + (opens ? 2 : 0);
  }
  return 0;
});

export function rulesLanguage(): Extension {
  return [StreamLanguage.define(ruleTokens), syntaxHighlighting(highlightStyle), ruleIndent];
}

/** The subject a rule line sits under: the nearest less-indented line that is not a bullet. */
function subjectAbove(context: CompletionContext, lineNumber: number, indent: number): { subject: Subject | null; word: string; depth: number } | null {
  for (let number = lineNumber - 1; number >= 1; number--) {
    const text = context.state.doc.line(number).text, code = codeOf(text).trim();
    if (!code || indentWidth(text) >= indent) continue;
    const word = code.replace(/^[*\-•]\s+/, '').split(/\s+/)[0]?.toLowerCase() ?? '';
    return { subject: subjectOf(word), word, depth: indentWidth(text) };
  }
  return null;
}

const option = (label: string, type: string, detail: string, boost = 0): Completion => ({ label, type, detail, boost });
const SUBJECT_WORDS = ['room', 'item', 'door', 'entrance', 'stair', 'floor', 'building', ...ROOM_KINDS.filter(kind => kind !== 'other')];
const SET_NAMES = Object.keys(RULE_SET_TEXT).filter(name => name !== 'core');
const spaceOptions = (): Completion[] => [
  ...RULE_VOCABULARY.spaces.map(word => option(word, 'enum', 'space', 1)),
  ...ROOM_KINDS.filter(kind => kind !== 'other').map(kind => option(kind, 'class', 'room kind')),
];
const itemOptions = (): Completion[] => [...ITEM_KEYWORDS].map(item => option(item, 'type', 'item'));

/** What a relation takes after it. */
function wordsFor(relation: string): Completion[] {
  if (relation === 'against') return ['wall', 'window', 'glass', 'door'].map(word => option(word, 'enum', 'against', 1));
  if (relation === 'faces') return [option('door', 'enum', 'faces', 1), ...itemOptions()];
  if (relation === 'has') return [...itemOptions(), ...spaceOptions()];
  if (relation === 'blocked') return [option('swing', 'enum', 'blocked'), snippetCompletion('front ${2ft6in}', { label: 'front', type: 'enum', detail: 'blocked front LENGTH' })];
  if (relation === 'narrower') return [option('3ft', 'constant', 'width')];
  if (relation === 'smaller') return [option('10ft', 'constant', 'width, then depth')];
  if (relation === 'floors') return [option('over', 'enum', 'floors'), option('under', 'enum', 'floors')];
  return spaceOptions();
}

const LEVEL_DOCS: Readonly<Record<string, string>> = {
  error: 'this is a fault', warn: 'this is worth a warning', preferred: 'this is wanted: scored, a hint when missed',
  ok: 'this is allowed: other rules let it be', off: 'turns this built-in rule off',
};
const levelOptions = (): Completion[] => RULE_LEVELS.map(level => option(level, 'keyword', LEVEL_DOCS[level] ?? level, 2));

export function ruleCompletions(context: CompletionContext): CompletionResult | null {
  const line = context.state.doc.lineAt(context.pos);
  const before = line.text.slice(0, context.pos - line.from);
  if ((before.match(/"/g) ?? []).length % 2) return null;
  const word = /[^\s"]*$/.exec(before)?.[0] ?? '';
  const from = context.pos - word.length;
  const indent = indentWidth(line.text);
  const bulleted = /^\s*[*\-•]\s/.test(before);
  const done: readonly string[] = before.trimStart().replace(/^[*\-•]\s+/, '').slice(0, -word.length || undefined).match(/"[^"]*"|\S+/g) ?? [];
  if (!context.explicit && !word && !/\s$/.test(before)) return null;
  const validFor = /^[\w-]*$/;
  const result = (options: Completion[]): CompletionResult | null => (options.length ? { from, options, validFor } : null);

  if (!bulleted) {
    if (done[0] === 'rules') return result(done.length === 1 || !done.some(each => each.startsWith('"')) ? SET_NAMES.map(name => option(name, 'enum', 'built-in set', 1)) : []);
    if (done[0] === 'on') return result(done.length === 1 ? RULE_SCOPES.map(scope => option(scope, 'enum', 'floors')) : []);
    if (done.length) return null;
    if (indent === 0) {
      return result([
        snippetCompletion('rules "${name}"', { label: 'rules "name"', type: 'keyword', detail: 'your own set', boost: 2 }),
        snippetCompletion('rules ${residential}', { label: 'rules', type: 'keyword', detail: 'pick built-in sets', boost: 1 }),
      ]);
    }
    return result([option('on', 'keyword', 'only some floors: on upper', 1), ...SUBJECT_WORDS.map(each => option(each, 'class', 'subject')), ...itemOptions()]);
  }

  const above = subjectAbove(context, line.number, indent);
  let subject = above?.subject ?? null;
  let rest: readonly string[] = done;
  if (rest[0] === 'have') {
    if (rest.length === 1) return result(itemOptions());
    subject = subjectOf(rest[1] ?? '');
    rest = rest.slice(2);
  }
  const relationsFor = (): Completion[] => RULE_VOCABULARY.relations
    .filter(relation => !subject || (relation.subjects as readonly string[]).includes(subject.type))
    .map(relation => option(relation.name, 'function', relation.phrase, 1));
  const last = rest[rest.length - 1];
  if (!rest.length) return result([...relationsFor(), option('not', 'keyword', 'the opposite'), ...(subject?.type === 'room' && !done.length ? [option('have', 'keyword', 'have ITEM: items in these rooms')] : [])]);
  if (last === 'not' || last === 'and' || last === 'or') return result([...relationsFor(), ...(last === 'not' ? [] : [option('not', 'keyword', 'the opposite')])]);
  if (LEVEL_WORDS.has(last ?? '')) return null;
  const relation = [...rest].reverse().find(each => RELATION_NAMES.has(each));
  const afterRelation = relation ? rest.slice(rest.lastIndexOf(relation) + 1) : [];
  return result([...(relation && !afterRelation.length ? wordsFor(relation) : []), ...(afterRelation.length ? [...wordsFor(relation ?? ''), option('and', 'keyword', 'both'), option('or', 'keyword', 'either'), ...levelOptions()] : [])]);
}
