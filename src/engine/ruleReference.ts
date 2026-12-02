/** The rule language as markdown, from the words the checker reads: docs/reference.md and the site's reference page. */
import { familyOf, KIND_NAME, kindNameWords, materialsFor, ROOM_KINDS, ROOM_SUBKINDS } from './catalog.ts';
import { RULE_VOCABULARY } from './ruleCheck.ts';
import { RULE_LEVEL_DOCS, RULE_LOOK_DOCS, RULE_RELATION_DOCS, RULE_SCOPE_DOCS, RULE_SIDE_DOCS, RULE_SPACE_WORD_DOCS, RULE_SUBJECT_DOCS, RULE_WORD_DOCS, WATERPROOF_MATERIALS } from './ruleDocs.ts';
import { MISSPELT_LEVELS } from './ruleLanguage.ts';
import { DEFAULT_RULE_SETS, RULE_SET_TEXT } from './ruleSets.ts';

const code = (words: readonly string[]): string => words.map(word => `\`${word}\``).join(', ');
/** The subjects a relation reads, as a plan writes them. */
const SUBJECT_OF_ELEMENT: Readonly<Record<string, string>> = { room: 'space', item: 'furniture, fixture', door: 'door, entrance', window: 'window', stair: 'space kind stair', floor: 'floor', building: 'building', finish: 'finish' };
export function ruleReference(guideHref: string): string {
  return [
    '## Rule language', '',
    `Every word a \`rules\` block takes. The [guide](${guideHref}) explains them with examples.`, '',
    '```', 'rules "NAME"', '  [on SCOPE]', '    SUBJECT', '      [PART]', '        - [not] [SIDE] [not] RELATION WORDS [and|or [not] RELATION WORDS …] [LEVEL] ["message"]', '```', '',
    'A rule with no level is a warning. `and` binds before `or`. A rule\'s id is its subject and words joined with dashes: it names the rule in problems, and writing the same rule again replaces it.', '',
    '### Subjects', '', '| subject | meaning |', '|---|---|',
    ...Object.entries(RULE_SUBJECT_DOCS).map(([word, doc]) => `| \`${word}\` | ${doc.replace(/\|/g, '\\|')} |`), '',
    '| word | meaning |', '|---|---|',
    ...Object.entries(RULE_WORD_DOCS).map(([word, doc]) => `| \`${word}\` | ${doc.replace(/\|/g, '\\|')} |`), '',
    '### Space kinds', '',
    'A space\'s kind is its `kind`, or the last word of its name that names a kind. A rule about a family covers its narrower kinds; a rule about a narrower kind wins over the family\'s. `space kind` also takes `balcony`, `stair` and `ramp`.', '',
    '| family | narrower kinds | read from names with |', '|---|---|---|',
    ...ROOM_KINDS.map(family => {
      const narrower = ROOM_SUBKINDS.filter(kind => kind !== family && familyOf(kind) === family);
      const words = [family, ...narrower].map(kind => `${kind}: ${kindNameWords(kind).join(' ') || '—'}`).join('; ');
      return `| \`${family}\` (${KIND_NAME[family]}) | ${narrower.length ? code(narrower) : '—'} | ${words} |`;
    }), '',
    '### Which rule wins', '',
    '1. The plan\'s own rule over a built-in one.', '2. A rule under `on` over one for every floor.', '3. The narrower subject: a name, then one narrower kind (`toilet`), one kind (`bath`), several kinds, every space; the same for a part\'s space and for items.', '',
    '`ok` silences only rules no more specific than itself, so a built-in `ok` never silences a plan\'s rule.', '',
    '### Relations', '', '| relation | written | about | sides |', '|---|---|---|---|',
    ...RULE_VOCABULARY.relations.map(relation => `| \`${relation.name}\` | ${(RULE_RELATION_DOCS[relation.name] ?? '').replace(/\|/g, '\\|')} | ${relation.subjects.map(type => SUBJECT_OF_ELEMENT[type] ?? type).join(', ')} | ${relation.sided ? 'yes' : '—'} |`), '',
    '### Sides', '',
    'Before `faces` or `against`; `not` may come before or after the side. An item alike on every side (a table, a rug) takes only `around`; a door or window takes `front`, `back` or `around`.', '',
    '| side | meaning |', '|---|---|', ...Object.entries(RULE_SIDE_DOCS).map(([word, doc]) => `| \`${word}\` | ${doc} |`), '',
    '### What faces and against look for', '',
    'One of these, an item keyword (`sofa`, `fridge`…), or, from a door or window, a space word; `faces` then takes one distance, last.', '',
    '| word | meaning |', '|---|---|', ...Object.entries(RULE_LOOK_DOCS).map(([word, doc]) => `| \`${word}\` | ${doc} |`), '',
    '### Space words', '',
    'After `open-in`, `rises-to`, `next-to`, `swing-into` and `has`: a space kind (it covers its narrower kinds) or one of these.', '',
    '| word | meaning |', '|---|---|', ...Object.entries(RULE_SPACE_WORD_DOCS).map(([word, doc]) => `| \`${word}\` | ${doc} |`), '',
    '### Finish materials', '',
    `Under \`finish\`: \`floor\`, \`walls\` or \`ceiling\`, then materials of that surface, \`waterproof\` (${WATERPROOF_MATERIALS.join(', ')}) or \`any\`. The rule holds when one material written on that surface is one of them; the floor counts its finish and its flooring zones. A finish not written is none.`, '',
    '| surface | materials |', '|---|---|',
    ...(['floor', 'wall', 'ceiling'] as const).map(surface => `| \`${surface === 'wall' ? 'walls' : surface}\` | ${code(materialsFor(surface))} |`), '',
    '### Levels', '', '| level | meaning |', '|---|---|', ...Object.entries(RULE_LEVEL_DOCS).map(([word, doc]) => `| \`${word}\` | ${doc} |`), '',
    `A misspelt level is refused with the word to write: ${Object.entries(MISSPELT_LEVELS).map(([written, level]) => `\`${written}\` → \`${level}\``).join(', ')}.`, '',
    '### Floor scopes', '', '| `on` | floors |', '|---|---|', ...Object.entries(RULE_SCOPE_DOCS).map(([word, doc]) => `| \`${word}\` | ${doc} |`), '',
    '### Built-in sets', '',
    `\`core\` checks every plan; ${code(DEFAULT_RULE_SETS)} checks it unless the plan picks others (\`rules commercial feng-shui\`).`, '',
    ...Object.entries(RULE_SET_TEXT).flatMap(([name, text]) => [`#### ${name}`, '', '```', text.trimEnd(), '```', '']),
  ].join('\n');
}
