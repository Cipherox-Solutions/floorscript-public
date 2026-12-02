/**
 * The plan's source as two tabs, Code and Rules, over one file: the file is the plan, a blank line, then its
 * rules (`ruleSource.ts`). Everything outside reads and writes the whole file; this splits it between the tabs.
 */
import { compile, type Compiled } from '../engine/compile.ts';
import { joinRules, rulesOffset, splitRules } from '../engine/ruleSource.ts';
import { SourceEditor } from '../editor/setup.ts';

export type SourceTab = 'code' | 'rules';

export interface PlanSourceOptions {
  readonly tabs: Readonly<Record<SourceTab, HTMLButtonElement>>;
  readonly panels: Readonly<Record<SourceTab, HTMLElement>>;
  readonly editors: Readonly<Record<SourceTab, HTMLElement>>;
  readonly initial: string;
  readonly getCompiled: () => Compiled | null;
  /** The file changed; typed: from the keyboard. */
  readonly onChange: (source: string, typed: boolean) => void;
  /** The caret moved to another line of the Code tab (0-based, the same line in the file). */
  readonly onCaretLine: (line: number) => void;
  readonly onTab: (tab: SourceTab) => void;
}

export class PlanSource {
  readonly code: SourceEditor;
  readonly rules: SourceEditor;
  private shownTab: SourceTab = 'code';
  /** While one edit updates both tabs, their changes are reported once, at the end. */
  private batch: { typed: boolean; changed: boolean } | null = null;

  private readonly options: PlanSourceOptions;

  constructor(options: PlanSourceOptions) {
    this.options = options;
    const { plan, rules } = splitRules(options.initial);
    const changed = (typed: boolean): void => {
      if (this.batch) { this.batch.changed = true; this.batch.typed ||= typed; return; }
      options.onChange(this.source, typed);
      this.relint();
    };
    this.code = new SourceEditor(options.editors.code, plan, {
      getCompiled: options.getCompiled,
      onChange: (_source, typed) => changed(typed),
      onCaretLine: options.onCaretLine,
      diagnostics: source => {
        const offset = this.offsetFor(source, this.rules.source);
        return this.compiledFor(joinRules(source, this.rules.source)).diagnostics.filter(each => each.line < offset);
      },
    });
    this.rules = new SourceEditor(options.editors.rules, rules, {
      getCompiled: options.getCompiled,
      onChange: (_source, typed) => changed(typed),
      onCaretLine: () => undefined,
      diagnostics: source => {
        const offset = this.offsetFor(this.code.source, source);
        return this.compiledFor(joinRules(this.code.source, source)).diagnostics.filter(each => each.line >= offset).map(each => ({ ...each, line: each.line - offset }));
      },
    }, 'rules');
    for (const tab of ['code', 'rules'] as const) {
      options.tabs[tab].addEventListener('click', () => this.show(tab, true));
      options.tabs[tab].addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next: SourceTab = event.key === 'Home' ? 'code' : event.key === 'End' ? 'rules' : tab === 'code' ? 'rules' : 'code';
        this.show(next, false);
        options.tabs[next].focus();
      });
    }
    this.show('code', false);
  }

  /** The whole file. */
  get source(): string { return joinRules(this.code.source, this.rules.source); }
  get tab(): SourceTab { return this.shownTab; }
  /** The editor of the tab shown. */
  get shown(): SourceEditor { return this.shownTab === 'code' ? this.code : this.rules; }
  /** The file line of the Rules tab's first line; past the end when there are no rules. */
  get rulesStart(): number { return this.offsetFor(this.code.source, this.rules.source); }

  show(tab: SourceTab, focus: boolean): void {
    this.shownTab = tab;
    for (const each of ['code', 'rules'] as const) {
      const selected = each === tab;
      this.options.tabs[each].setAttribute('aria-selected', String(selected));
      this.options.tabs[each].tabIndex = selected ? 0 : -1;
      this.options.panels[each].hidden = !selected;
    }
    // A hidden editor measured nothing; it lays out again once shown.
    this.shown.view.requestMeasure();
    if (focus) this.shown.focus();
    this.options.onTab(tab);
  }

  /** Shows a plan drag as it happens; drags only change the plan. */
  preview(next: string): void { this.code.preview(splitRules(next).plan); }
  cancelPreview(): void { this.code.cancelPreview(); }

  /** One undoable edit of the file; caretLine is a file line. */
  commit(next: string, caretLine: number | null): void {
    const { plan, rules } = splitRules(next);
    const offset = this.offsetFor(plan, rules);
    this.together(() => {
      this.code.commit(plan, caretLine !== null && caretLine < offset ? caretLine : null);
      this.rules.commit(rules, caretLine !== null && caretLine >= offset ? caretLine - offset : null);
    });
  }

  replaceAll(next: string): void {
    const { plan, rules } = splitRules(next);
    this.together(() => { this.code.replaceAll(plan); this.rules.replaceAll(rules); });
    this.show('code', false);
  }

  /** Shows a file line in its tab. */
  revealLine(line: number): void {
    const offset = this.rulesStart;
    if (line >= offset) { if (this.shownTab !== 'rules') this.show('rules', false); this.rules.revealLine(line - offset); return; }
    if (this.shownTab !== 'code') this.show('code', false);
    this.code.revealLine(line);
  }

  focus(): void { this.shown.focus(); }

  private offsetFor(plan: string, rules: string): number { return rules.trim() ? rulesOffset(plan) : Number.POSITIVE_INFINITY; }

  private compiledFor(source: string): Compiled {
    const latest = this.options.getCompiled();
    return latest && latest.source === source ? latest : compile(source);
  }

  private together(edit: () => void): void {
    this.batch = { typed: false, changed: false };
    try { edit(); } finally {
      const { changed, typed } = this.batch;
      this.batch = null;
      if (changed) { this.options.onChange(this.source, typed); this.relint(); }
    }
  }

  /** An edit in one tab changes the problems of both. */
  private relint(): void { this.code.relint(); this.rules.relint(); }
}
