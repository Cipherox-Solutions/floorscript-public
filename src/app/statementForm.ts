/**
 * A form for any line of the plan, generated from the grammar: every value and option of the keyword is a
 * field, so nothing needs the code. Each change is one text edit.
 */
import { CATALOG, PAINT_COLORS } from '../engine/catalog.ts';
import { insertChild, setAnchor, setLabel, setOption, setPositional, setSettingValue, settingValues, writtenValues, type EditResult } from '../engine/edits.ts';
import type { Corner } from '../engine/model.ts';
import type { Statement } from '../engine/parse.ts';
import { attributeOf, ITEM_GROUPS, ITEM_KEYWORDS, keywordSpec, type KeywordSpec, type PropSpec, type ValueSpec } from '../engine/schema.ts';
import type { DocUnits } from '../engine/units.ts';

const escape = (text: string): string => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
/** Lines that only group others: they have no settings of their own. */
export const GROUPING: ReadonlySet<string> = new Set([...ITEM_GROUPS, 'finish']);
/** A snippet with its fields filled with their defaults: what "Add" writes. */
const filled = (snippet: string): string => snippet.replace(/#\{([^}]*)\}/g, '$1');
export const nameOf = (spec: KeywordSpec): string => CATALOG.find(entry => entry.keyword === spec.name)?.name ?? spec.name[0]?.toUpperCase() + spec.name.slice(1);

/** The option a line sets (`wall` under a floor), or null when the line is a thing of its own. */
export function settingAt(statements: readonly Statement[], target: Statement, parent: Statement | null = null): PropSpec | null {
  for (const statement of statements) {
    if (statement === target) {
      const spec = parent ? keywordSpec(parent.keyword) : undefined, prop = spec ? attributeOf(spec, target.keyword, !!target.mark, target.args[0]?.text) : undefined;
      return prop && prop.values.length ? prop : null;
    }
    const found = settingAt(statement.children, target, statement);
    if (found) return found;
  }
  return null;
}

/** Whether a statement is an option's line, read by the names of its values. */
const isSetting = (spec: KeywordSpec): boolean => spec.snippet === spec.name && !spec.positional.length && !spec.children.length && spec.group === 'document' && spec.name !== 'document';

export function statementTitle(statement: Statement, spec: KeywordSpec): string {
  if (statement.label && spec.label !== 'none') return statement.label;
  // A quoted word that is a value (beam "A" "B") is shown with the rest.
  const words = [...(statement.labelToken?.line === statement.line ? [statement.labelToken] : []), ...statement.args.filter(arg => arg.line === statement.line)].sort((a, b) => a.start - b.start).map(arg => arg.text).join(' ');
  return `${nameOf(spec)}${words ? ` · ${words}` : ''}`;
}

function control(id: string, label: string, value: ValueSpec | undefined, count: number, current: string | null, doc: string): string {
  const field = `id="option-${id}" data-option="${id}"`;
  const row = (input: string): string => `<div class="field-row" title="${escape(doc)}"><label for="option-${id}">${escape(label)}</label>${input}</div>`;
  if (!value) return `<div class="field-row" title="${escape(doc)}"><label class="check"><input type="checkbox" ${field} data-flag${current !== null ? ' checked' : ''}> ${escape(label)}</label></div>`;
  const select = (choices: readonly string[]): string => row(`<select ${field}><option value=""${current === null ? ' selected' : ''}>—</option>${choices.map(choice => `<option${choice === current ? ' selected' : ''}>${escape(choice)}</option>`).join('')}${current !== null && !choices.includes(current) ? `<option selected>${escape(current)}</option>` : ''}</select>`);
  if (count === 1 && value.kind === 'color') return select(Object.keys(PAINT_COLORS));
  if (count === 1 && value.kind === 'choice' && value.choices) return select(value.choices);
  return row(`<input ${field} value="${escape(current ?? '')}" spellcheck="false" autocomplete="off" placeholder="${escape(count > 1 ? doc.split('.')[0] ?? '' : value.name)}">`);
}

/** Name, values, options and "Add inside" for one statement. */
export function statementFields(statement: Statement, spec: KeywordSpec, units: DocUnits): string {
  if (isSetting(spec)) {
    const values = settingValues(statement, spec, units);
    return spec.props.map(prop => control(`set-${prop.name}`, prop.name, prop.values[0], 1, values.get(prop.name) ?? null, prop.doc)).join('');
  }
  const written = writtenValues(statement, units);
  const positional = spec.positional.map((value, index) => control(`pos-${index}`, value.name, value, 1, written.positional[index] ?? null, `${nameOf(spec)} ${value.name}`)).join('');
  const props = spec.props
    // What the fields above already hold.
    .filter(prop => !spec.positional.some(v => v.name === prop.name || (prop.name === 'height' && v.name === 'depth')))
    .map(prop => control(`prop-${prop.name}`, prop.name, prop.values[0], prop.values.length, written.props.get(prop.name) ?? null, prop.doc)).join('');
  const children = spec.children.filter(child => !GROUPING.has(child) || child === 'finish').flatMap(child => { const found = keywordSpec(child); return found ? [found] : []; }).filter(child => !ITEM_KEYWORDS.includes(child.name));
  const add = children.length ? `<div class="field-row"><label for="option-add">Add inside</label><select id="option-add" data-option="add"><option value="">＋ choose…</option>${children.map(child => `<option value="${child.name}" title="${escape(child.doc)}">${escape(child.name)}</option>`).join('')}</select></div>` : '';
  return `${spec.label !== 'none' ? control('label', 'name', { name: 'name', kind: 'name' }, 1, statement.label, 'Its name') : ''}${positional}${props}${add}`;
}

/** The edit one changed field makes, or null when there is nothing to write. */
export function applyStatementField(source: string, statement: Statement, target: HTMLInputElement | HTMLSelectElement, units: DocUnits): EditResult | null {
  const field = target.dataset['option'];
  if (!field) return null;
  const value = target instanceof HTMLInputElement && target.dataset['flag'] !== undefined ? (target.checked ? '' : null) : target.value.trim() || null;
  // Picking another corner keeps the thing where it is and rewrites its numbers.
  if (field === 'prop-from') return setAnchor(source, statement.line, (value ?? 'nw') as Corner);
  if (field.startsWith('prop-')) return setOption(source, statement, field.slice(5), value, units);
  if (field.startsWith('set-')) return setSettingValue(source, statement, field.slice(4), value, units);
  if (!value) return null;
  if (field === 'label') return setLabel(source, statement, value);
  if (field.startsWith('pos-')) return setPositional(source, statement, Number(field.slice(4)), value, units);
  const child = keywordSpec(value);
  if (field !== 'add' || !child) return null;
  // Names stay apart: "Room 2", "Floor 3".
  const count = statement.children.filter(each => keywordSpec(each.keyword)?.name === child.name).length + 1;
  return insertChild(source, statement, filled(child.snippet).replace(/"([^"]+)"/, (_, label: string) => `"${label}${count > 1 ? ` ${count}` : ''}"`));
}
