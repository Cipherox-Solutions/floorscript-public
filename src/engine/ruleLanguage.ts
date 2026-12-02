/**
 * The rule language: `rules "set"` blocks of subjects, each listing rules that describe a situation and what it
 * is (error, a warning, preferred, ok). Parsed from the same lines as a plan; what the words mean is
 * `ruleCheck.ts`. The plan's own `rules` blocks override the built-in sets (`ruleSets.ts`) rule by rule.
 */
import { CATALOG, ROOM_SUBKINDS, type ItemLayer } from './catalog.ts';
import { parseSource, type Statement, type Token } from './parse.ts';

export type RuleLevel = 'error' | 'warn' | 'preferred' | 'ok' | 'off';
export const RULE_LEVELS: readonly RuleLevel[] = ['error', 'warn', 'preferred', 'ok', 'off'];

/** Which floors a rule looks at. */
export type FloorScope = { readonly kind: 'ground' | 'upper' | 'basement' | 'top' } | { readonly kind: 'named'; readonly name: string };
export const RULE_SCOPES = ['ground', 'upper', 'basement', 'top'] as const;

/**
 * A side of an item, door or window: an item's front is where it is used from (a fridge's door, a sofa's seat);
 * a door's or window's front looks away from the space it is seen from, its back into it. `sides` is left or
 * right, `around` any side.
 */
export type SideWord = 'front' | 'back' | 'left' | 'right' | 'sides' | 'around';
export const SIDE_WORDS: readonly SideWord[] = ['front', 'back', 'left', 'right', 'sides', 'around'];

/** One relation, possibly negated and from one side: `not open-in any`, `back not faces wall 2ft`. */
export interface Condition {
  readonly negated: boolean;
  readonly side: SideWord | null;
  readonly relation: string;
  readonly words: readonly string[];
}

/** Levels as they are often typed, for a hint. */
export const MISSPELT_LEVELS: Readonly<Record<string, RuleLevel>> = { prefered: 'preferred', preffered: 'preferred', prefer: 'preferred', warning: 'warn', err: 'error', allowed: 'ok', disabled: 'off' };

/** The relations' names; what each measures is `ruleCheck.ts`, which checks this list against its own. */
export const RELATION_WORDS: readonly string[] = ['open-in', 'rises-to', 'next-to', 'against', 'faces', 'blocked', 'swing-into', 'has', 'floors', 'smaller', 'floor', 'walls', 'ceiling', 'narrower'];

/** Kinds a `space kind` subject names: the room kinds, a balcony, and a stair or ramp (a subject of its own). */
export const SPACE_SUBJECT_KINDS: readonly string[] = [...ROOM_SUBKINDS.filter(kind => kind !== 'other'), 'balcony', 'stair', 'ramp'];
/** The item layers each item subject covers. */
export const ITEM_SUBJECT_LAYERS: Readonly<Record<'furniture' | 'fixture', readonly ItemLayer[]>> = { furniture: ['furniture'], fixture: ['fixtures', 'electrical'] };
/** Words that start a subject line. */
export const SUBJECT_KEYWORDS = ['space', 'furniture', 'fixture', 'door', 'entrance', 'window', 'floor', 'building'] as const;
/** Subjects that may sit under a space subject, about those elements of the space. */
const PART_KEYWORDS = new Set(['furniture', 'fixture', 'door', 'entrance', 'window', 'finish']);

/** Which spaces: by kind (null: every room and balcony) or by the name the plan gives one. */
export interface SpaceMatch { readonly kinds: readonly string[] | null; readonly name: string | null }
/** Which items: of these layers, by catalog keyword (null: every one) or by the name the plan gives one. */
export interface ItemMatch { readonly layers: readonly ItemLayer[]; readonly keywords: readonly string[] | null; readonly name: string | null }

/**
 * What a rule is about: `space kind kitchen`, `space named "My living"`, `furniture kind sofa`, `fixture kind fridge`,
 * `door`, `entrance`, `window`, `floor`, `building`. An item, door, window or `finish` subject written under a space subject
 * (or `- have ITEM …`) is about those in that space (`inside`).
 */
export interface Subject {
  /** Names the subject in a rule's id: `kitchen`, `bedroom-bath`, `space-named-my-living`, `sofa`, `bath-door`. */
  readonly word: string;
  readonly type: 'room' | 'item' | 'door' | 'window' | 'finish' | 'stair' | 'floor' | 'building';
  readonly space: SpaceMatch | null;
  readonly item: ItemMatch | null;
  readonly inside: SpaceMatch | null;
  /** Only entrance doors, or only ramps. */
  readonly only: 'entrance' | 'ramp' | null;
}

export const ITEM_KEYWORDS = new Set(CATALOG.map(entry => entry.keyword));
const LAYER_OF = new Map(CATALOG.map(entry => [entry.keyword, entry.layer]));
const itemSubjectOf = (layer: ItemLayer): 'furniture' | 'fixture' => (layer === 'furniture' ? 'furniture' : 'fixture');
const slug = (name: string): string => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const plain = { space: null, item: null, inside: null, only: null };

/** The items a `have ITEM` rule is about, inside the spaces of the subject above it. */
export function haveSubject(keyword: string, inside: SpaceMatch): Subject {
  const layer = LAYER_OF.get(keyword);
  if (!layer) throw new Error(`have ${keyword}: not a catalog item`);
  return { ...plain, word: keyword, type: 'item', item: { layers: [layer], keywords: [keyword], name: null }, inside };
}

const SUBJECT_HELP = 'space kind kitchen, space named "My living", space, furniture kind sofa, fixture kind fridge, door, entrance, window, floor or building';

/** A subject line read: `keyword` its first word, `args` the bare words after it, `name` its quoted text. Returns the subject or why it is not one. */
export function readSubject(keyword: string, args: readonly string[], name: string | null): Subject | string {
  const [how, ...listed] = args;
  if (keyword === 'space') {
    if (how === 'kind') {
      if (name !== null) return 'space kind takes kinds, not a name: space kind kitchen, or space named "My living".';
      if (!listed.length) return `space kind needs a kind: ${SPACE_SUBJECT_KINDS.join(', ')}.`;
      const unknown = listed.find(kind => !SPACE_SUBJECT_KINDS.includes(kind));
      if (unknown) return `"${unknown}" is not a space kind: ${SPACE_SUBJECT_KINDS.join(', ')}.`;
      const stair = listed.find(kind => kind === 'stair' || kind === 'ramp');
      if (stair) return listed.length === 1 ? { ...plain, word: stair, type: 'stair', only: stair === 'ramp' ? 'ramp' : null } : `${stair} is a subject of its own: space kind ${stair}, on its own line.`;
      return { ...plain, word: listed.join('-'), type: 'room', space: { kinds: [...new Set(listed)], name: null } };
    }
    if (how === 'named') {
      if (name === null || listed.length) return 'space named takes the quoted name of one space: space named "My living".';
      return { ...plain, word: `space-named-${slug(name)}`, type: 'room', space: { kinds: null, name } };
    }
    if (how !== undefined || name !== null) return `write space kind KIND, space named "NAME", or space alone for every space${name !== null ? `: space named "${name}"` : ''}.`;
    return { ...plain, word: 'space', type: 'room', space: { kinds: null, name: null } };
  }
  if (keyword === 'furniture' || keyword === 'fixture') {
    const layers = ITEM_SUBJECT_LAYERS[keyword];
    if (how === 'kind') {
      if (name !== null) return `${keyword} kind takes kinds, not a name: ${keyword} kind ${keyword === 'furniture' ? 'sofa' : 'fridge'}, or ${keyword} named "NAME".`;
      if (!listed.length) return `${keyword} kind needs an item: ${CATALOG.filter(entry => layers.includes(entry.layer)).slice(0, 6).map(entry => entry.keyword).join(', ')}…`;
      for (const item of listed) {
        const layer = LAYER_OF.get(item);
        if (!layer) return `"${item}" is not an item in the catalog.`;
        if (!layers.includes(layer)) return `${item} is ${itemSubjectOf(layer) === 'fixture' ? 'a fixture' : 'furniture'}: ${itemSubjectOf(layer)} kind ${item}.`;
      }
      return { ...plain, word: listed.join('-'), type: 'item', item: { layers, keywords: [...new Set(listed)], name: null } };
    }
    if (how === 'named') {
      if (name === null || listed.length) return `${keyword} named takes the quoted name of one item: ${keyword} named "NAME".`;
      return { ...plain, word: `${keyword}-named-${slug(name)}`, type: 'item', item: { layers, keywords: null, name } };
    }
    if (how !== undefined || name !== null) return `write ${keyword} kind KIND, ${keyword} named "NAME", or ${keyword} alone for every one.`;
    return { ...plain, word: keyword, type: 'item', item: { layers, keywords: null, name: null } };
  }
  if (keyword === 'finish') {
    if (args.length || name !== null) return 'finish takes nothing after it; its rules go under it:  - floor tile stone preferred';
    return { ...plain, word: 'finish', type: 'finish' };
  }
  if (keyword === 'door' || keyword === 'entrance' || keyword === 'window' || keyword === 'floor' || keyword === 'building') {
    if (args.length || name !== null) return `${keyword} takes nothing after it; its rules go under it.`;
    return { ...plain, word: keyword, type: keyword === 'entrance' ? 'door' : keyword, only: keyword === 'entrance' ? 'entrance' : null };
  }
  if (SPACE_SUBJECT_KINDS.includes(keyword)) return `"${keyword}" is a space kind: write space kind ${keyword}.`;
  const layer = LAYER_OF.get(keyword);
  if (layer) return `"${keyword}" is ${layer === 'furniture' ? 'furniture' : 'a fixture'}: write ${itemSubjectOf(layer)} kind ${keyword}.`;
  if (keyword === 'room') return 'write the kinds: space kind bedroom bath closet, or space for every space.';
  if (keyword === 'item') return 'write furniture or fixture: furniture kind sofa, fixture for every fixture.';
  return `"${keyword}" is not a rule subject: write ${SUBJECT_HELP}.`;
}

/** The words of a line in the order written, its quoted message apart. */
function wordsOf(statement: Statement): { words: Token[]; message: Token | null } {
  const all = [statement.keywordToken, ...(statement.labelToken ? [statement.labelToken] : []), ...statement.args].sort((a, b) => a.start - b.start);
  const message = all.find(token => token.quoted) ?? null;
  return { words: all.filter(token => token !== message), message };
}

export interface Rule {
  /** Subject and words joined: `kitchen-open-in-bath`. Names the rule in warnings and overrides. */
  readonly id: string;
  readonly set: string;
  readonly subject: Subject;
  readonly scope: FloorScope | null;
  /** Any group holds when every condition in it holds: `a and b or c` is [[a, b], [c]]. */
  readonly alternatives: readonly (readonly Condition[])[];
  readonly level: RuleLevel;
  readonly message: string | null;
  /** The words of the rule after its subject, without level and message: one rule's situation, for comparing rules. */
  readonly situation: string;
  /** Where it is written: a line of the plan, or null for a built-in set. */
  readonly line: number | null;
}

export interface RuleSet { readonly name: string; readonly rules: readonly Rule[] }

/** What a plan says about rules: the sets it picks (`rules commercial`) and the sets it writes or overrides. */
export interface PlanRules {
  readonly picked: readonly string[] | null;
  readonly sets: readonly RuleSet[];
  readonly problems: readonly { readonly line: number; readonly message: string }[];
}

/** Parses `rules` statements of a plan (or of a built-in set's text). `set` names the set when `rules` has no name. */
export function readRules(statements: readonly Statement[]): PlanRules {
  const problems: { line: number; message: string }[] = [];
  const sets: RuleSet[] = [];
  let picked: string[] | null = null;
  for (const statement of statements) {
    if (statement.keyword !== 'rules') continue;
    if (!statement.label) {
      if (statement.children.length) problems.push({ line: statement.line, message: 'A rule set needs a name: rules "residential", then its subjects under it.' });
      const names = statement.args.map(token => token.text.toLowerCase());
      if (!names.length) problems.push({ line: statement.line, message: 'rules picks the rule sets this plan is checked by: rules residential feng-shui' });
      picked = [...(picked ?? []), ...names];
      continue;
    }
    const set = statement.label;
    const rules: Rule[] = [];
    const readBlock = (block: Statement, scope: FloorScope | null): void => {
      if (block.keyword === 'on') {
        if (scope) { problems.push({ line: block.line, message: '"on" blocks do not nest.' }); return; }
        const word = block.args[0]?.text.toLowerCase();
        const inner: FloorScope | null = block.label ? { kind: 'named', name: block.label }
          : (RULE_SCOPES as readonly string[]).includes(word ?? '') ? { kind: word as (typeof RULE_SCOPES)[number] } : null;
        if (!inner) { problems.push({ line: block.line, message: 'on takes ground, upper, basement, top or a floor\'s name: on upper' }); return; }
        for (const child of block.children) readBlock(child, inner);
        return;
      }
      const subject = readSubject(block.keyword, block.args.map(token => token.text.toLowerCase()), block.label);
      if (typeof subject === 'string') { problems.push({ line: block.line, message: subject }); return; }
      if (subject.type === 'finish') { problems.push({ line: block.line, message: 'finish goes under a space: space kind bath, then finish, then its rules.' }); return; }
      if (!block.children.length) problems.push({ line: block.line, message: `"${block.keyword}${block.args.length ? ` ${block.args.map(token => token.text).join(' ')}` : ''}" has no rules: list them under it, one per line:  - open-in shared preferred` });
      for (const line of block.children) {
        if (line.children.length && PART_KEYWORDS.has(line.keyword)) { readPart(line, subject, scope); continue; }
        const rule = readRule(line, set, subject, scope, problems);
        if (rule) rules.push(rule);
      }
    };
    /** `door`, `window` or `fixture kind fridge` under a space subject: those of that space. */
    const readPart = (block: Statement, parent: Subject, scope: FloorScope | null): void => {
      if (!parent.space) { problems.push({ line: block.line, message: `${block.keyword} goes under a space subject (space kind bath), or on its own line as a subject.` }); return; }
      const part = readSubject(block.keyword, block.args.map(token => token.text.toLowerCase()), block.label);
      if (typeof part === 'string') { problems.push({ line: block.line, message: part }); return; }
      const subject: Subject = { ...part, word: `${parent.word}-${part.word}`, inside: parent.space };
      for (const line of block.children) {
        if (line.children.length) { problems.push({ line: line.line, message: 'Parts of a space go one level deep: space kind bath, then door, then its rules.' }); continue; }
        const rule = readRule(line, set, subject, scope, problems);
        if (rule) rules.push(rule);
      }
    };
    for (const child of statement.children) readBlock(child, null);
    sets.push({ name: set, rules });
  }
  return { picked, sets, problems };
}

function readRule(statement: Statement, set: string, written: Subject, scope: FloorScope | null, problems: { line: number; message: string }[]): Rule | null {
  const { words: tokens, message } = wordsOf(statement);
  const words = tokens.map(token => token.text.toLowerCase());
  const fail = (text: string): null => { problems.push({ line: statement.line, message: text }); return null; };
  if (statement.children.length) return fail('A rule is one line; join conditions with and / or:  - next-to bath or has bath preferred');
  let level: RuleLevel = 'warn';
  const last = words[words.length - 1];
  if (last && (RULE_LEVELS as readonly string[]).includes(last)) { level = last as RuleLevel; words.pop(); }
  else if (last && MISSPELT_LEVELS[last]) return fail(`"${last}": did you mean ${MISSPELT_LEVELS[last]}?`);
  let subject = written;
  if (words[0] === 'have') {
    if (!written.space) return fail('have ITEM goes under a space: space kind bedroom, then  - have wardrobe against wall');
    const item = words[1];
    if (!item || !ITEM_KEYWORDS.has(item)) return fail(`have needs an item after it (fridge, sofa, wardrobe…)${item ? `: "${item}" is not one` : ''}.`);
    subject = haveSubject(item, written.space);
    words.splice(0, 2);
    if (words.includes('have')) return fail('have comes once, at the start of a rule.');
  }
  const situation = words.join(' ');
  const alternatives: Condition[][] = [];
  for (const part of splitOn(words, 'or')) {
    const group: Condition[] = [];
    for (const piece of splitOn(part, 'and')) {
      // `not` goes before or after a side: `not back faces wall`, `back not faces wall`.
      let at = 0, negated = false, side: SideWord | null = null;
      if (piece[at] === 'not') { negated = true; at++; }
      if (SIDE_WORDS.includes(piece[at] as SideWord)) { side = piece[at] as SideWord; at++; }
      if (!negated && piece[at] === 'not') { negated = true; at++; }
      // A side with no relation after it faces: `around any 2ft` is `around faces any 2ft`.
      const [relation, ...rest] = side && !RELATION_WORDS.includes(piece[at] ?? '') ? ['faces', ...piece.slice(at)] : piece.slice(at);
      if (!relation) return fail('An and / or needs a relation on both sides, and not needs one after it.');
      group.push({ negated, side, relation, words: rest });
    }
    alternatives.push(group);
  }
  // `- have fridge error`: those items are the situation, with nothing more to hold.
  if (!alternatives.length && subject !== written) alternatives.push([]);
  if (!alternatives.length && level !== 'off') return fail('A rule needs a relation:  - open-in shared preferred');
  const prefix = scope ? `${scope.kind === 'named' ? scope.name.toLowerCase().replace(/\s+/g, '-') : scope.kind}-` : '';
  const id = `${prefix}${written.word}-${[...(subject !== written ? ['have', subject.word] : []), ...words].join('-')}`.replace(/-$/, '');
  return { id, set, subject, scope, alternatives, level, message: message?.text ?? null, situation, line: statement.line };
}

function splitOn(words: readonly string[], separator: string): string[][] {
  const parts: string[][] = [[]];
  for (const word of words) {
    if (word === separator) parts.push([]);
    else parts[parts.length - 1]?.push(word);
  }
  return parts.filter(part => part.length);
}

/** A built-in set's text, parsed; a mistake in it is ours, so it throws. */
export function builtInSet(text: string): RuleSet {
  const read = readRules(parseSource(text).statements);
  const [set] = read.sets;
  if (read.problems.length || !set || read.sets.length !== 1) throw new Error(`Built-in rules do not parse: ${read.problems.map(problem => `line ${problem.line + 1}: ${problem.message}`).join('; ') || 'one rules "name" block expected'}`);
  return { name: set.name, rules: set.rules.map(rule => ({ ...rule, line: null })) };
}

/**
 * The rules a plan is checked by: the picked sets (`core` always), with the plan's own blocks of the same name
 * replacing rules by id (`off` removes one), and its other blocks added.
 */
export function effectiveRules(builtIn: readonly RuleSet[], plan: PlanRules, defaults: readonly string[]): { rules: Rule[]; unknown: string[]; picked: string[] } {
  const ownNames = new Set(plan.sets.map(set => set.name.toLowerCase()));
  const picked = ['core', ...(plan.picked ?? defaults)];
  const unknown = picked.filter(name => !builtIn.some(set => set.name === name) && !ownNames.has(name));
  const chosen = new Map<string, Rule>();
  for (const set of builtIn.filter(each => picked.includes(each.name))) for (const rule of set.rules) chosen.set(rule.id, rule);
  for (const set of plan.sets) {
    for (const rule of set.rules) {
      if (rule.level === 'off') chosen.delete(rule.id);
      else chosen.set(rule.id, rule);
    }
  }
  return { rules: [...chosen.values()], unknown, picked };
}
