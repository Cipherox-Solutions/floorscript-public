/** The Rules tab's language: highlighting, indenting and suggestions for `rules` blocks. */
import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { indentService, StreamLanguage, syntaxHighlighting, type StreamParser, type StringStream } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { hoverTooltip, type Tooltip } from '@codemirror/view';
import { CATALOG, hasFront as ITEM_FRONTS, isRoomSubkind, kindDoc, MATERIAL_BY_KEYWORD, materialsFor, type Surface } from '../engine/catalog.ts';
import { RULE_VOCABULARY } from '../engine/ruleCheck.ts';
import { RULE_LEVEL_DOCS, RULE_LOOK_DOCS, RULE_RELATION_DOCS, RULE_SIDE_DOCS, RULE_SPACE_WORD_DOCS, RULE_SUBJECT_DOCS, RULE_WORD_DOCS, WATERPROOF_MATERIALS } from '../engine/ruleDocs.ts';
import { haveSubject, ITEM_KEYWORDS, MISSPELT_LEVELS, ITEM_SUBJECT_LAYERS, readSubject, RULE_LEVELS, RULE_SCOPES, SIDE_WORDS, SPACE_SUBJECT_KINDS, SUBJECT_KEYWORDS, type Subject } from '../engine/ruleLanguage.ts';
import { RULE_SET_TEXT } from '../engine/ruleSets.ts';
import { codeOf, highlightStyle, indentWidth } from './language.ts';

const RELATION_NAMES = new Set(RULE_VOCABULARY.relations.map(relation => relation.name));
const JOINERS = new Set(['not', 'and', 'or', 'have', 'kind', 'named']);
const SUBJECT_WORDS = new Set<string>(SUBJECT_KEYWORDS);
const LEVEL_WORDS = new Set<string>(RULE_LEVELS);
const NUMBER = /^(\d*\.?\d+)(ft|mm|cm|m|in|'|")((\d*\.?\d+)(ft|mm|cm|m|in|'|"))*(?=\s|$)/;

interface RuleLineState { atLineStart: boolean; bulleted: boolean; inBlockComment: boolean }
const SIDE_SET = new Set<string>(SIDE_WORDS);
const PARTS = new Set(['door', 'entrance', 'window', 'furniture', 'fixture', 'finish']);
/** Words a rule's first place takes: a relation, not, have, a side, or a part of a space opening a block. */
const RULE_STARTS = new Set(['not', 'have', ...SIDE_WORDS, ...PARTS]);

const ruleTokens: StreamParser<RuleLineState> = {
  name: 'floorscript-rules',
  startState: () => ({ atLineStart: true, bulleted: false, inBlockComment: false }),
  token(stream: StringStream, state: RuleLineState): string | null {
    if (stream.sol()) { state.atLineStart = true; state.bulleted = false; }
    if (state.inBlockComment || stream.match('/*')) {
      state.inBlockComment = !stream.skipTo('*/');
      if (state.inBlockComment) stream.skipToEnd(); else stream.match('*/');
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//') || stream.peek() === '#') { stream.skipToEnd(); return 'comment'; }
    if (state.atLineStart && !state.bulleted && stream.match(/^[*\-•](?=\s)/)) { state.bulleted = true; return 'meta'; }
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
    if (MISSPELT_LEVELS[word]) return 'invalid';
    if (SIDE_SET.has(word)) return 'propertyName';
    if (first && state.bulleted) return PARTS.has(word) ? 'className' : RULE_STARTS.has(word) ? 'keyword' : 'invalid';
    if (first) return SUBJECT_WORDS.has(word) ? 'className' : 'invalid';
    if (ITEM_KEYWORDS.has(word)) return 'className';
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
    const bullet = /^[*\-•]\s/.test(code);
    const opens = bullet ? subjectOfLine(code) !== null : !(code.startsWith('rules') && !code.includes('"'));
    return indentWidth(text) + (opens ? 2 : 0);
  }
  return 0;
});

export function rulesLanguage(): Extension {
  return [StreamLanguage.define(ruleTokens), syntaxHighlighting(highlightStyle), ruleIndent, ruleHover];
}

/** The subject a rule line sits under: the nearest less-indented line that is not a bullet. */
function subjectAbove(context: CompletionContext, lineNumber: number, indent: number): { subject: Subject | null; word: string; depth: number } | null {
  for (let number = lineNumber - 1; number >= 1; number--) {
    const text = context.state.doc.line(number).text, code = codeOf(text).trim();
    if (!code || indentWidth(text) >= indent) continue;
    const subject = subjectOfLine(code);
    return { subject, word: subject?.word ?? '', depth: indentWidth(text) };
  }
  return null;
}

const option = (label: string, type: string, detail: string, boost = 0): Completion => ({ label, type, detail, boost });
/** A subject line read as the rules reader reads it, or null when it is not one. */
function subjectOfLine(line: string): Subject | null {
  const code = line.trim().replace(/^[*\-•]\s+/, '');
  const name = /"([^"]*)"/.exec(code)?.[1] ?? null;
  const [keyword = '', ...args] = code.replace(/"[^"]*"/g, ' ').toLowerCase().split(/\s+/).filter(Boolean);
  const subject = readSubject(keyword, args, name);
  return typeof subject === 'string' ? null : subject;
}
const subjectOptions = (): Completion[] => [
  snippetCompletion('space kind ${kitchen}', { label: 'space kind', type: 'class', detail: 'spaces of a kind', boost: 2 }),
  snippetCompletion('space named "${name}"', { label: 'space named', type: 'class', detail: 'one space, by its name' }),
  snippetCompletion('furniture kind ${sofa}', { label: 'furniture kind', type: 'class', detail: 'furniture of a kind', boost: 1 }),
  snippetCompletion('fixture kind ${fridge}', { label: 'fixture kind', type: 'class', detail: 'fixtures of a kind', boost: 1 }),
  ...['space', 'furniture', 'fixture', 'door', 'entrance', 'window', 'floor', 'building'].map(each => option(each, 'class', each === 'space' || each === 'furniture' || each === 'fixture' ? `every ${each}` : 'subject')),
  option('finish', 'class', 'under a space: its floor, walls, ceiling'),
];
const kindOptions = (subject: string): Completion[] => {
  if (subject === 'space') return SPACE_SUBJECT_KINDS.map(kind => option(kind, 'class', isRoomSubkind(kind) ? kindDoc(kind) : 'space kind'));
  const layers = ITEM_SUBJECT_LAYERS[subject === 'furniture' ? 'furniture' : 'fixture'];
  return CATALOG.filter(entry => layers.includes(entry.layer)).map(entry => option(entry.keyword, 'type', entry.name));
};
const SET_NAMES = Object.keys(RULE_SET_TEXT).filter(name => name !== 'core');
const spaceOptions = (): Completion[] => [
  ...RULE_VOCABULARY.spaces.map(word => option(word, 'enum', RULE_SPACE_WORD_DOCS[word] ?? 'space', 1)),
  ...SPACE_SUBJECT_KINDS.filter(isRoomSubkind).map(kind => option(kind, 'class', kindDoc(kind))),
];
const itemOptions = (): Completion[] => [...ITEM_KEYWORDS].map(item => option(item, 'type', 'item'));

const lookOptions = (): Completion[] => [
  ...Object.entries(RULE_LOOK_DOCS).map(([word, doc]) => option(word, 'enum', doc, 1)),
  ...itemOptions(), ...spaceOptions().filter(each => each.label !== 'any' && each.label !== 'stair'),
];
const sideOptions = (): Completion[] => SIDE_WORDS.map(side => option(side, 'property', RULE_SIDE_DOCS[side], 1));

const FINISH_SURFACE: Readonly<Record<string, Surface>> = { floor: 'floor', walls: 'wall', ceiling: 'ceiling' };
const WATERPROOF = WATERPROOF_MATERIALS.join(', ');

/** What a relation takes after it. */
function wordsFor(relation: string): Completion[] {
  if (relation === 'against') return lookOptions();
  if (relation === 'faces') return lookOptions();
  if (relation === 'has') return [...itemOptions(), option('furniture', 'enum', 'any furniture'), option('fixture', 'enum', 'any fixture'), ...spaceOptions()];
  if (relation === 'blocked') return [option('swing', 'enum', 'blocked')];
  if (relation === 'narrower') return [option('3ft', 'constant', 'width')];
  if (relation === 'smaller') return [option('10ft', 'constant', 'width, then depth')];
  if (relation === 'floors') return [option('over', 'enum', 'floors'), option('under', 'enum', 'floors')];
  const surface = FINISH_SURFACE[relation];
  if (surface) return [option('waterproof', 'enum', WATERPROOF, 1), option('any', 'enum', 'any finish written', 1), ...materialsFor(surface).map(material => option(material, 'constant', MATERIAL_BY_KEYWORD.get(material)?.name ?? material))];
  return spaceOptions();
}

const levelOptions = (): Completion[] => RULE_LEVELS.map(level => option(level, 'keyword', RULE_LEVEL_DOCS[level], 2));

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
    if (done[0] === 'space' || done[0] === 'furniture' || done[0] === 'fixture') {
      if (done.length === 1) return result([option('kind', 'keyword', 'by kind', 1), option('named', 'keyword', 'one, by its name')]);
      return result(done[1] === 'kind' ? kindOptions(done[0]) : []);
    }
    if (done.length) return null;
    if (indent === 0) {
      return result([
        snippetCompletion('rules "${name}"', { label: 'rules "name"', type: 'keyword', detail: 'your own set', boost: 2 }),
        snippetCompletion('rules ${residential}', { label: 'rules', type: 'keyword', detail: 'pick built-in sets', boost: 1 }),
      ]);
    }
    return result([option('on', 'keyword', 'only some floors: on upper', 1), ...subjectOptions()]);
  }

  const above = subjectAbove(context, line.number, indent);
  let subject = above?.subject ?? null;
  let rest: readonly string[] = done;
  if (rest[0] === 'have') {
    if (rest.length === 1) return result(itemOptions());
    const item = rest[1] ?? '';
    subject = ITEM_KEYWORDS.has(item) && subject?.space ? haveSubject(item, subject.space) : null;
    rest = rest.slice(2);
  }
  const relationsFor = (sidedOnly = false): Completion[] => RULE_VOCABULARY.relations
    .filter(relation => (!subject || (relation.subjects as readonly string[]).includes(subject.type)) && (!sidedOnly || relation.sided))
    .map(relation => option(relation.name, 'function', relation.phrase, 1));
  const sided = !subject || subject.type === 'item' || subject.type === 'door' || subject.type === 'window';
  const last = rest[rest.length - 1];
  if (!rest.length) return result([...relationsFor(), option('not', 'keyword', 'the opposite'), ...(sided ? sideOptions() : []), ...(subject?.space && !done.length ? [option('have', 'keyword', 'have ITEM: items in these rooms')] : [])]);
  if (SIDE_SET.has(last ?? '')) return result([...relationsFor(true), ...(rest.includes('not') ? [] : [option('not', 'keyword', 'the opposite')]), ...lookOptions()]);
  if (last === 'not' || last === 'and' || last === 'or') return result([...relationsFor(), ...(last === 'not' ? [] : [option('not', 'keyword', 'the opposite')]), ...(sided ? sideOptions() : [])]);
  if (LEVEL_WORDS.has(last ?? '')) return null;
  const relation = [...rest].reverse().find(each => RELATION_NAMES.has(each));
  const afterRelation = relation ? rest.slice(rest.lastIndexOf(relation) + 1) : [];
  return result([...(relation && !afterRelation.length ? wordsFor(relation) : []), ...(afterRelation.length ? [...wordsFor(relation ?? ''), option('and', 'keyword', 'both'), option('or', 'keyword', 'either'), ...levelOptions()] : [])]);
}

/** What a word of a rule means, on hover. */
const ruleHover = hoverTooltip((view, position): Tooltip | null => {
  const line = view.state.doc.lineAt(position), text = line.text;
  let start = position - line.from, end = start;
  while (start > 0 && /[^\s"]/.test(text[start - 1] ?? '')) start--;
  while (end < text.length && /[^\s"]/.test(text[end] ?? '')) end++;
  const word = text.slice(start, end).toLowerCase();
  const catalog = CATALOG.find(entry => entry.keyword === word);
  const item = catalog ? `${catalog.name}: ${catalog.layer === 'furniture' ? 'furniture' : 'a fixture'}${catalog.keyword && !ITEM_FRONTS(catalog.keyword) ? ', alike on every side (use around)' : ''}.` : undefined;
  const material = MATERIAL_BY_KEYWORD.get(word);
  const surfaces = material ? `${material.name}: a material for ${material.surfaces.join(', ')}${material.waterproof ? ', waterproof' : ''}.` : word === 'waterproof' ? `Any waterproof material: ${WATERPROOF}.` : undefined;
  const kind = isRoomSubkind(word) && word !== 'other' ? `A space kind: ${kindDoc(word)}.` : SPACE_SUBJECT_KINDS.includes(word) ? `A space kind: ${word}.` : undefined;
  const side = (RULE_SIDE_DOCS as Readonly<Record<string, string>>)[word], level = (RULE_LEVEL_DOCS as Readonly<Record<string, string>>)[word];
  const body = ([RULE_RELATION_DOCS[word], (RULE_SUBJECT_DOCS as Readonly<Record<string, string>>)[word]].filter(Boolean).join(' Or ') || undefined) ?? side ?? (level ? `Level: ${level}.` : undefined) ?? RULE_WORD_DOCS[word]
    ?? ([item, kind, surfaces].filter(Boolean).join(' Or ') || undefined);
  if (!body) return null;
  return {
    pos: line.from + start, end: line.from + end, above: true,
    create: () => {
      const dom = document.createElement('div');
      dom.className = 'fs-hover';
      const head = document.createElement('div');
      head.className = 'fs-hover-title';
      head.textContent = word;
      const doc = document.createElement('div');
      doc.textContent = body;
      dom.append(head, doc);
      return { dom };
    },
  };
}, { hoverTime: 350 });
