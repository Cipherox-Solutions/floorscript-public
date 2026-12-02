import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, selectedCompletionIndex, setSelectedCompletion, startCompletion } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { foldGutter, foldKeymap, indentUnit } from '@codemirror/language';
import { lintGutter, linter, lintKeymap, type Diagnostic as LintDiagnostic } from '@codemirror/lint';
import { indentationMarkers } from '@replit/codemirror-indentation-markers';
import { EditorSelection, EditorState, StateEffect, Transaction, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder, rectangularSelection, ViewPlugin } from '@codemirror/view';
import type { Compiled } from '../engine/compile.ts';
import type { Diagnostic } from '../engine/model.ts';
import { floorscriptCompletions, floorscriptHover } from './assist.ts';
import { floorscript } from './language.ts';
import { ruleCompletions, rulesLanguage } from './rulesLanguage.ts';
import { scrubKeymap } from './scrub.ts';

/** Pointing at a suggestion selects it, so its picture shows as the mouse moves down the list. */
const completionFollowsMouse = ViewPlugin.define(view => {
  const follow = (event: MouseEvent): void => {
    const option = event.target instanceof Element ? event.target.closest('.cm-tooltip-autocomplete li[id]') : null;
    if (!option) return;
    const index = Number(option.id.slice(option.id.lastIndexOf('-') + 1));
    if (Number.isInteger(index) && selectedCompletionIndex(view.state) !== index) view.dispatch({ effects: setSelectedCompletion(index) });
  };
  view.dom.addEventListener('mouseover', follow);
  return { destroy: () => view.dom.removeEventListener('mouseover', follow) };
});

export interface EditorCallbacks {
  /** The document changed (typing, undo, or a plan edit). */
  /** typed: the change came from the keyboard (typing or deleting), not from the plan or a template. */
  readonly onChange: (source: string, typed: boolean) => void;
  /** The caret moved to another line (0-based). */
  readonly onCaretLine: (line: number) => void;
  readonly getCompiled: () => Compiled | null;
  /** The problems on this editor's lines, for its text as it is now (0-based lines of this editor). */
  readonly diagnostics: (source: string) => readonly Diagnostic[];
}

/** plan: the Code tab, with the plan's suggestions, hover and number scrubbing. rules: the Rules tab. */
export type EditorLanguage = 'plan' | 'rules';

/** One change covering only what differs, so the caret and scroll stay put. */
function minimalChange(current: string, next: string): { from: number; to: number; insert: string } {
  let start = 0;
  while (start < current.length && start < next.length && current[start] === next[start]) start++;
  let endCurrent = current.length, endNext = next.length;
  while (endCurrent > start && endNext > start && current[endCurrent - 1] === next[endNext - 1]) { endCurrent--; endNext--; }
  return { from: start, to: endCurrent, insert: next.slice(start, endNext) };
}

const RULES_PLACEHOLDER = 'rules residential feng-shui\n\nrules "this house"\n  space kind bedroom\n    - next-to bath preferred\n    - open-in kitchen error\n\nPick built-in sets, or write your own. Ctrl+Space lists what fits.';

function languageExtensions(language: EditorLanguage, callbacks: EditorCallbacks): Extension[] {
  const suggest = (source: typeof floorscriptCompletions): Extension => autocompletion({ override: [source], activateOnTyping: true, icons: true, defaultKeymap: true, maxRenderedOptions: 60 });
  if (language === 'rules') return [rulesLanguage(), suggest(ruleCompletions), placeholder(RULES_PLACEHOLDER)];
  return [floorscript(), scrubKeymap(() => callbacks.getCompiled()?.document.units ?? 'ft'), suggest(floorscriptCompletions), floorscriptHover(callbacks.getCompiled)];
}

const relintEffect = StateEffect.define<null>();

export class SourceEditor {
  readonly view: EditorView;
  private lastCaretLine = -1;
  private previewBase: string | null = null;

  constructor(parent: HTMLElement, initial: string, callbacks: EditorCallbacks, language: EditorLanguage = 'plan') {
    const lint = linter(view => {
      return callbacks.diagnostics(view.state.doc.toString()).flatMap((diagnostic): LintDiagnostic[] => {
        if (diagnostic.line < 0 || diagnostic.line >= view.state.doc.lines) return [];
        const line = view.state.doc.line(diagnostic.line + 1);
        const indent = line.text.length - line.text.trimStart().length;
        return [{ from: line.from + indent, to: Math.max(line.from + indent, line.to), severity: diagnostic.severity === 'warn' ? 'warning' : diagnostic.severity, message: diagnostic.message }];
      });
    }, { delay: 150, needsRefresh: update => update.transactions.some(transaction => transaction.effects.some(effect => effect.is(relintEffect))) });

    this.view = new EditorView({
      parent,
      state: EditorState.create({
        doc: initial,
        extensions: [
          lineNumbers(), highlightActiveLineGutter(), foldGutter(), lintGutter(), history(), drawSelection(), rectangularSelection(),
          highlightActiveLine(), closeBrackets(), EditorState.tabSize.of(2), indentUnit.of('  '),
          ...languageExtensions(language, callbacks),
          // Depth is meaning in Floorscript: one guide per indent level, the block around the cursor in the accent colour.
          indentationMarkers({ thickness: 1, activeThickness: 1, colors: { light: 'var(--indent-guide)', dark: 'var(--indent-guide)', activeLight: 'var(--indent-guide-active)', activeDark: 'var(--indent-guide-active)' } }),
          completionFollowsMouse, lint,
          keymap.of([...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap, ...lintKeymap, indentWithTab]),
          EditorView.updateListener.of(update => {
            if (update.docChanged) {
              callbacks.onChange(update.state.doc.toString(), update.transactions.some(tr => tr.isUserEvent('input.type') || tr.isUserEvent('delete')));
              // After a space, suggest what comes next on the line.
              let typedSpace = false;
              for (const tr of update.transactions) {
                if (tr.isUserEvent('input.type')) tr.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => { if (inserted.toString() === ' ') typedSpace = true; });
              }
              // Enter, Tab or Shift+Tab onto a blank line: list everything that fits at that depth.
              const head = update.state.selection.main.head, line = update.state.doc.lineAt(head);
              const movedIn = update.transactions.some(tr => tr.isUserEvent('input') || tr.isUserEvent('delete.dedent'));
              const onBlankLine = movedIn && !line.text.trim() && head === line.to;
              if (typedSpace || onBlankLine) queueMicrotask(() => startCompletion(this.view));
            }
            if (update.selectionSet || update.docChanged) {
              const line = update.state.doc.lineAt(update.state.selection.main.head).number - 1;
              if (line !== this.lastCaretLine) { this.lastCaretLine = line; callbacks.onCaretLine(line); }
            }
          }),
          EditorView.contentAttributes.of({ 'aria-label': `${language === 'plan' ? 'Plan source' : 'Design rules'}. Tab indents; press Escape then Tab to leave the editor.`, spellcheck: 'false', autocapitalize: 'off' }),
        ],
      }),
    });
  }

  get source(): string { return this.view.state.doc.toString(); }

  /** Shows a plan drag as it happens, outside the undo history. */
  preview(next: string): void {
    if (this.previewBase === null) this.previewBase = this.source;
    this.view.dispatch({ changes: minimalChange(this.source, next), annotations: Transaction.addToHistory.of(false) });
  }

  cancelPreview(): void {
    if (this.previewBase === null) return;
    const base = this.previewBase;
    this.previewBase = null;
    this.view.dispatch({ changes: minimalChange(this.source, base), annotations: Transaction.addToHistory.of(false) });
  }

  /** One undoable edit (a whole drag counts once); the caret goes to caretLine without stealing focus. */
  commit(next: string, caretLine: number | null): void {
    this.cancelPreview();
    if (next === this.source) return;
    const change = minimalChange(this.source, next);
    const selection = caretLine === null ? undefined : this.selectionAtLine(caretLine, next);
    this.view.dispatch({ changes: change, ...(selection ? { selection } : {}), scrollIntoView: true, userEvent: 'input.plan' });
  }

  replaceAll(next: string): void {
    this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: next }, selection: EditorSelection.cursor(0), scrollIntoView: true, userEvent: 'input.template' });
  }

  private selectionAtLine(line: number, text: string): EditorSelection {
    const lines = text.split('\n');
    let position = 0;
    for (let i = 0; i < line && i < lines.length; i++) position += (lines[i]?.length ?? 0) + 1;
    const indent = /^\s*/.exec(lines[line] ?? '')?.[0].length ?? 0;
    return EditorSelection.single(Math.min(position + indent, text.length));
  }

  revealLine(line: number): void {
    if (line < 0 || line >= this.view.state.doc.lines) return;
    const selection = this.selectionAtLine(line, this.source);
    this.lastCaretLine = line;
    this.view.dispatch({ selection, effects: EditorView.scrollIntoView(selection.main.head, { y: 'center' }) });
  }

  focus(): void { this.view.focus(); }

  /** Checks the text again: its problems changed without it (the other tab was edited). */
  relint(): void { this.view.dispatch({ effects: relintEffect.of(null) }); }
}
