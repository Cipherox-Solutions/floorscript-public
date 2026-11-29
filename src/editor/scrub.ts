import { Prec } from '@codemirror/state';
import { keymap, type EditorView } from '@codemirror/view';
import { parseLength, UNIT_FT, type DocUnits, type LengthUnit } from '../engine/units.ts';

/** How far one press moves a value: fine (Alt), normal, big (Shift). */
export type ScrubStep = 'fine' | 'normal' | 'big';
export interface ScrubEdit { readonly from: number; readonly to: number; readonly text: string }

/** Steps per unit, in that unit. */
const STEPS: Readonly<Record<string, Readonly<Record<ScrubStep, number>>>> = {
  ft: { fine: 1 / 12, normal: 1, big: 5 }, in: { fine: 1, normal: 1, big: 6 },
  m: { fine: 0.01, normal: 0.1, big: 1 }, cm: { fine: 1, normal: 5, big: 50 }, mm: { fine: 1, normal: 10, big: 100 },
  percent: { fine: 1, normal: 5, big: 25 }, deg: { fine: 0.5, normal: 1, big: 15 }, number: { fine: 0.1, normal: 1, big: 10 },
};

const round = (value: number, places: number): number => +value.toFixed(places);

function formatFeet(feet: number, style: "ft" | "'"): string {
  const inches = Math.round(feet * 12), whole = Math.floor(inches / 12), rest = inches - whole * 12;
  if (style === "'") return rest ? `${whole}'${rest}"` : `${whole}'`;
  if (!rest) return `${whole}ft`;
  return whole ? `${whole}ft${rest}in` : `${rest}in`;
}

/** The value under `column` stepped up or down, written back in the author's unit and style; null when the word there is not a number. */
export function scrubValue(lineText: string, column: number, direction: 1 | -1, step: ScrubStep, units: DocUnits): ScrubEdit | null {
  let from = column, to = column;
  while (from > 0 && /\S/.test(lineText[from - 1] ?? '')) from--;
  while (to < lineText.length && /\S/.test(lineText[to] ?? '')) to++;
  const word = lineText.slice(from, to);
  if (!word || word.startsWith('"')) return null;
  const percent = /^(\d*\.?\d+)%$/.exec(word);
  if (percent) return { from, to, text: `${Math.max(0, round(parseFloat(percent[1] ?? '0') + direction * (STEPS['percent']?.[step] ?? 5), 2))}%` };
  const angle = /^(-?\d*\.?\d+)(deg|°)$/i.exec(word);
  if (angle) return { from, to, text: `${round(parseFloat(angle[1] ?? '0') + direction * (STEPS['deg']?.[step] ?? 1), 2)}${angle[2]}` };
  if (/^\d*\.?\d+$/.test(word)) {
    // A bare number: a count (steps 16) or a length in the document's units.
    const delta = (units === 'm' && word.includes('.') ? STEPS['m'] : STEPS['number'])?.[step] ?? 1;
    return { from, to, text: String(Math.max(0, round(parseFloat(word) + direction * delta, 3))) };
  }
  const length = parseLength(word, units);
  if (!length) return null;
  const unit: LengthUnit = length.unit;
  if (unit === 'm' || unit === 'cm' || unit === 'mm') {
    const value = length.value / UNIT_FT[unit] + direction * (STEPS[unit]?.[step] ?? 1);
    return { from, to, text: `${Math.max(0, round(value, unit === 'm' ? 2 : 1))}${unit}` };
  }
  if (unit === 'in' || unit === '"') {
    const inches = Math.max(0, Math.round(length.value * 12 + direction * (STEPS['in']?.[step] ?? 1)));
    return { from, to, text: `${inches}${unit}` };
  }
  const feet = Math.max(0, length.value + direction * (STEPS['ft']?.[step] ?? 1));
  return { from, to, text: formatFeet(feet, unit === "'" ? "'" : 'ft') };
}

/**
 * Ctrl+↑/↓ (Cmd on a Mac) on a number steps it in its own unit; Shift for a big step, Alt for a fine one.
 * Anywhere else the keys keep their usual meaning.
 */
export function scrubKeymap(units: () => DocUnits) {
  const run = (direction: 1 | -1, step: ScrubStep) => (view: EditorView): boolean => {
    const head = view.state.selection.main.head, line = view.state.doc.lineAt(head);
    const edit = scrubValue(line.text, head - line.from, direction, step, units());
    if (!edit) return false;
    const from = line.from + edit.from, to = line.from + edit.to;
    // The caret stays inside the value, so the next press steps it again.
    const caret = Math.max(from, Math.min(from + edit.text.length, head + edit.text.length - (to - from)));
    view.dispatch({ changes: { from, to, insert: edit.text }, selection: { anchor: caret }, userEvent: 'input.scrub' });
    return true;
  };
  return Prec.highest(keymap.of([
    { key: 'Mod-ArrowUp', run: run(1, 'normal') }, { key: 'Mod-ArrowDown', run: run(-1, 'normal') },
    { key: 'Mod-Shift-ArrowUp', run: run(1, 'big') }, { key: 'Mod-Shift-ArrowDown', run: run(-1, 'big') },
    { key: 'Mod-Alt-ArrowUp', run: run(1, 'fine') }, { key: 'Mod-Alt-ArrowDown', run: run(-1, 'fine') },
  ]));
}
