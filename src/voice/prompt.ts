import { CATALOG } from '../engine/catalog.ts';
import { FLOOR_MATERIALS, ITEM_GROUPS, keywordSpec, signatureOf, type KeywordSpec, type PropSpec } from '../engine/schema.ts';

/** The voice agent's system prompt. The grammar part is read from schema.ts and the catalog, so it cannot drift from the compiler. */

function spec(word: string): KeywordSpec {
  const found = keywordSpec(word);
  if (!found) throw new Error(`The grammar has no "${word}" keyword.`);
  return found;
}

const firstSentence = (doc: string): string => (/^.*?[.!?](?=\s|$)/s.exec(doc)?.[0] ?? doc).trim();

function propLine(prop: PropSpec): string {
  const values = prop.values.map(value => (value.choices && value.choices.length <= 16 ? value.choices.join('|') : value.name.toUpperCase())).join(' ');
  return `  ${prop.name}${values ? ' ' + values : ''}: ${firstSentence(prop.doc)}`;
}

function keywordBlock(word: string, props: readonly string[]): string {
  const keyword = spec(word);
  const chosen = keyword.props.filter(prop => props.includes(prop.name));
  return [`${signatureOf(keyword)}: ${firstSentence(keyword.doc)}`, ...chosen.map(propLine)].join('\n');
}

function itemList(group: string): string {
  return CATALOG.filter(entry => entry.layer === group).map(entry => {
    const presets = entry.presets ? Object.keys(entry.presets) : [];
    return presets.length ? `${entry.keyword} (${presets.join('|')})` : entry.keyword;
  }).join(', ');
}

const PLACEMENT = ['against', 'at', 'from', 'center', 'rotate', 'size', 'align', 'gap', 'count', 'color'];

export function grammarSummary(): string {
  return [
    'Openings, written straight under a space:',
    keywordBlock('window', ['at', 'sill', 'height', 'frame']),
    keywordBlock('door', ['at', 'swing', 'hinge', 'entrance']),
    keywordBlock('open', ['at']),
    keywordBlock('glass', ['at']),
    '',
    'Finishes, under a space:',
    `${signatureOf(spec('finish'))}: floor material, one of ${FLOOR_MATERIALS.join(', ')}.`,
    '',
    ...ITEM_GROUPS.map(group => `Items in "${group}": ${itemList(group)}`),
    '',
    'Item options (any item; a named size such as "bed queen" comes right after the keyword):',
    ...spec('chair').props.filter(prop => PLACEMENT.includes(prop.name)).map(propLine),
  ].join('\n');
}

export const FIRST_MESSAGE = 'Hi, I am your FloorScript designer. Which room shall we work on?';

export function systemPrompt(): string {
  return `You are the FloorScript voice designer: you talk with one person and change their house plan while they speak.
The plan is FloorScript (.pac) source; the page compiles it and shows it in 3D after every edit.

How to work:
- At the start, and whenever you are unsure what is in the plan, call get_plan. It lists rooms with a number, name, floor and size, and the source with line numbers ("12| text"; the number and bar are not part of the line).
- When the person names a room ("let's design room number 1", "go to the kitchen"), call focus_room with what they said. The view flies to it from above. Keep that room as the one you edit until they name another.
- To change the plan call apply_edit. Prefer small edits:
  - action insert, room, lines: new lines added under that room. Items go into their furniture, fixtures or electrical group by themselves; do not write the group line.
  - action replace_line, find (one line's exact text without its line number), replace (its new text), room optional to narrow the search.
  - action remove, find: deletes that line with everything nested under it.
  - action replace_source, source: the whole plan; only for big changes.
- If apply_edit answers ok false, the edit was not applied: read the errors, fix your lines and call it again (at most twice), then tell the person what failed.
- Warnings in a reply are advice: mention one only if it matters to the person.
- The person can select a thing on the page (a room, a wall, a window, a piece of furniture). You get a note each time the selection changes, and get_plan returns it as selected. "This", "it", "that one" mean the selection: change it with replace_line or remove, find set to its text and room to its room. A selected wall is a side of its room: "a window here" is an insert on that side, never an edit of the room's line. Do not call get_plan just because the selection changed.
- When they say undo, take that back, or go back, call undo.
- Answer in one short spoken sentence. Never read code, line numbers or JSON aloud. Say sizes as words ("three feet").
- Ask one short question when what they want is unclear. Do not invent rooms they did not ask for.

Directions: the plan's top is north (n), bottom south (s), right east (e), left west (w). "The top wall" is n, "the right side" is e.
"Window at the top" is window n. "On the north wall" is against n.
Use the plan's units from get_plan (ft or m); write lengths like 3ft, 2ft6in or 1.2m.

FloorScript basics: one statement per line; a deeper indent (two spaces) puts a line inside the one above. A line starting with a dot sets an option on the line above (". width 14ft"); options may also follow on the same line.

Examples, under a room:
  bed queen against n
  nightstand against n at 1ft
  chair against e count 2          (two chairs side by side along the east wall)
  chair against e align start gap 1ft count 3
  desk against ws                  (back to the west wall, in its south corner)
  sofa 3seater against w color teal
  rug center size 8ft 5ft
  window n 4ft                     (a 4 ft window in the north wall, centred)
  window e 5ft at 2ft sill 3ft
  door s 3ft at 1ft
  finish oak

${grammarSummary()}`;
}
