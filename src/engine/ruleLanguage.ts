/**
 * The rule language: `rules "set"` blocks of subjects, each listing rules that describe a situation and what it
 * is (error, a warning, preferred, ok). Parsed from the same lines as a plan; what the words mean is
 * `ruleCheck.ts`. The plan's own `rules` blocks override the built-in sets (`ruleSets.ts`) rule by rule.
 */
import { CATALOG, ROOM_KINDS, roomKindFromName, type RoomKind } from './catalog.ts';
import { parseSource, type Statement, type Token } from './parse.ts';

export type RuleLevel = 'error' | 'warn' | 'preferred' | 'ok' | 'off';
export const RULE_LEVELS: readonly RuleLevel[] = ['error', 'warn', 'preferred', 'ok', 'off'];

/** Which floors a rule looks at. */
export type FloorScope = { readonly kind: 'ground' | 'upper' | 'basement' | 'top' } | { readonly kind: 'named'; readonly name: string };
export const RULE_SCOPES = ['ground', 'upper', 'basement', 'top'] as const;

/** One relation, possibly negated: `not open-in any`. */
export interface Condition {
  readonly negated: boolean;
  readonly relation: string;
  readonly words: readonly string[];
}

/**
 * What a rule is about. A room kind or `room`; an item keyword or `item`; `door`, `entrance`, `stair`, `floor`,
 * `building`. `inside`: a rule written `- have ITEM …` under a room subject is about those items in those rooms.
 */
export interface Subject {
  readonly word: string;
  readonly type: 'room' | 'item' | 'door' | 'stair' | 'floor' | 'building';
  readonly roomKind: RoomKind | null;
  readonly itemKeyword: string | null;
  readonly inside: { readonly word: string; readonly roomKind: RoomKind | null } | null;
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

export const ITEM_KEYWORDS = new Set(CATALOG.map(entry => entry.keyword));
/** Words that stand for a room kind: the kinds, and the words a room's name is read by, except items (`bed` is the item). */
export function roomKindOf(word: string): RoomKind | null {
  if ((ROOM_KINDS as readonly string[]).includes(word)) return word as RoomKind;
  if (ITEM_KEYWORDS.has(word)) return null;
  const kind = roomKindFromName(word);
  return kind === 'other' ? null : kind;
}

export function subjectOf(word: string): Subject | null {
  const plain = { word, roomKind: null, itemKeyword: null, inside: null };
  if (word === 'room') return { ...plain, type: 'room' };
  if (word === 'item') return { ...plain, type: 'item' };
  if (word === 'door' || word === 'entrance') return { ...plain, type: 'door' };
  if (word === 'stair' || word === 'ramp') return { ...plain, type: 'stair' };
  if (word === 'floor') return { ...plain, type: 'floor' };
  if (word === 'building') return { ...plain, type: 'building' };
  const kind = roomKindOf(word);
  if (kind) return { ...plain, type: 'room', roomKind: kind };
  if (ITEM_KEYWORDS.has(word)) return { ...plain, type: 'item', itemKeyword: word };
  return null;
}

/** The words of a line in the order written, its quoted message apart. */
function wordsOf(statement: Statement): { words: Token[]; message: Token | null } {
  const all = [statement.keywordToken, ...(statement.labelToken ? [statement.labelToken] : []), ...statement.args].sort((a, b) => a.start - b.start);
  const message = all.find(token => token.quoted) ?? null;
  return { words: all.filter(token => token !== message), message };
}

const SUBJECT_HELP = 'room, a room kind (bedroom, bath, kitchen…), item, an item (bed, sofa…), door, entrance, stair, floor or building';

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
    const readSubject = (block: Statement, scope: FloorScope | null): void => {
      if (block.keyword === 'on') {
        if (scope) { problems.push({ line: block.line, message: '"on" blocks do not nest.' }); return; }
        const word = block.args[0]?.text.toLowerCase();
        const inner: FloorScope | null = block.label ? { kind: 'named', name: block.label }
          : (RULE_SCOPES as readonly string[]).includes(word ?? '') ? { kind: word as (typeof RULE_SCOPES)[number] } : null;
        if (!inner) { problems.push({ line: block.line, message: 'on takes ground, upper, basement, top or a floor\'s name: on upper' }); return; }
        for (const child of block.children) readSubject(child, inner);
        return;
      }
      const subject = subjectOf(block.keyword);
      if (!subject) { problems.push({ line: block.line, message: `"${block.keywordToken.text}" is not a rule subject: write ${SUBJECT_HELP}.` }); return; }
      if (!block.children.length) problems.push({ line: block.line, message: `"${block.keyword}" has no rules: list them under it, one per line:  - open-in shared preferred` });
      for (const line of block.children) {
        const rule = readRule(line, set, subject, scope, problems);
        if (rule) rules.push(rule);
      }
    };
    for (const child of statement.children) readSubject(child, null);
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
  let subject = written;
  if (words[0] === 'have') {
    if (written.type !== 'room') return fail('have ITEM goes under a room subject: room, then  - have wardrobe against wall');
    const item = words[1];
    if (!item || !ITEM_KEYWORDS.has(item)) return fail(`have needs an item after it (fridge, sofa, wardrobe…)${item ? `: "${item}" is not one` : ''}.`);
    subject = { word: item, type: 'item', roomKind: null, itemKeyword: item, inside: { word: written.word, roomKind: written.roomKind } };
    words.splice(0, 2);
    if (words.includes('have')) return fail('have comes once, at the start of a rule.');
  }
  const situation = words.join(' ');
  const alternatives: Condition[][] = [];
  for (const part of splitOn(words, 'or')) {
    const group: Condition[] = [];
    for (const piece of splitOn(part, 'and')) {
      const negated = piece[0] === 'not';
      const [relation, ...rest] = negated ? piece.slice(1) : piece;
      if (!relation) return fail('An and / or needs a relation on both sides, and not needs one after it.');
      group.push({ negated, relation, words: rest });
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
