/**
 * The mouse-only side of the app, shown when the code is hidden: an outline of the house. Every part can be
 * clicked; its settings show in the inspector on the right.
 * Every change is a text edit through edits.ts, so the code stays the single source of truth.
 */
import type { Compiled } from '../engine/compile.ts';
import type { Statement } from '../engine/parse.ts';
import { keywordSpec, type KeywordSpec, attributeOf } from '../engine/schema.ts';
import { GROUPING, statementTitle } from './statementForm.ts';

export interface BuilderHost {
  compiled(): Compiled;
  source(): string;
  commit(next: string, caretLine: number | null): void;
  /** Selects the statement on that line everywhere (plan, 3D, inspector). */
  select(line: number): void;
}

const escape = (text: string): string => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
interface Node { readonly statement: Statement; readonly spec: KeywordSpec; readonly depth: number; readonly parent: number }

export class Builder {
  private readonly host: BuilderHost;
  private readonly outline: HTMLElement;
  private selected = -1;
  /** Statement lines whose parts are shown in the outline; rooms start closed. */
  private readonly open = new Set<number>();
  private nodes: Node[] = [];

  constructor(panel: HTMLElement, host: BuilderHost) {
    this.host = host;
    const outline = panel.querySelector<HTMLElement>('.builder-outline');
    if (!outline) throw new Error('The builder needs .builder-outline.');
    this.outline = outline;
    panel.addEventListener('click', event => this.onClick(event));
  }

  /** Marks the statement on that line as the one being edited, opening the outline down to it. */
  show(line: number): void {
    this.selected = line;
    this.nodes = this.collect();
    let node = this.nodes.find(each => each.statement.line === line);
    while (node && node.parent >= 0) { this.open.add(node.parent); node = this.nodes.find(each => each.statement.line === node?.parent); }
    this.render();
  }

  render(): void {
    this.nodes = this.collect();
    if (!this.nodes.some(node => node.statement.line === this.selected)) this.selected = this.nodes[0]?.statement.line ?? -1;
    this.renderOutline();
  }

  /** Every statement that is a thing (not an option written on its own line), with its depth. */
  private collect(): Node[] {
    const nodes: Node[] = [];
    const walk = (statements: readonly Statement[], depth: number, parent: number, inside: KeywordSpec | null): void => {
      for (const statement of statements) {
        const spec = keywordSpec(statement.keyword);
        // An option on its own line (width 12ft) belongs to its statement's settings.
        if (!spec || (inside && attributeOf(inside, statement.keyword, !!statement.mark, statement.args[0]?.text))) continue;
        if (GROUPING.has(spec.name) && !statement.args.length) { walk(statement.children, depth, parent, spec); continue; }
        nodes.push({ statement, spec, depth, parent });
        walk(statement.children, depth + 1, statement.line, spec);
      }
    };
    walk(this.host.compiled().tree.statements, 0, -1, null);
    return nodes;
  }

  private renderOutline(): void {
    const hidden = new Set<number>(), rows: string[] = [];
    const spaces = new Set(['space', 'stair', 'void', 'balcony', 'preset']);
    for (const node of this.nodes) {
      const line = node.statement.line;
      if (node.parent >= 0 && hidden.has(node.parent)) { hidden.add(line); continue; }
      const children = this.nodes.some(each => each.parent === line);
      const closed = spaces.has(node.spec.name) && !this.open.has(line);
      if (closed) hidden.add(line);
      const twisty = children && spaces.has(node.spec.name) ? `<button type="button" class="twisty" data-toggle="${line}" aria-expanded="${!closed}" aria-label="${closed ? 'Show' : 'Hide'} what is inside">${closed ? '▸' : '▾'}</button>` : '<span class="twisty"></span>';
      rows.push(`<li style="padding-left:${node.depth * 12}px">${twisty}<button type="button" class="node ${node.spec.group}" data-line="${line}" aria-current="${line === this.selected}">${escape(statementTitle(node.statement, node.spec))}</button></li>`);
    }
    const scroll = this.outline.scrollTop;
    this.outline.innerHTML = rows.length ? `<ul>${rows.join('')}</ul>` : '<p class="inspect-hint">Start from a template, or add a plot.</p><div class="button-row"><button type="button" class="tool" data-act="new-plot">＋ Plot</button></div>';
    this.outline.scrollTop = scroll;
    this.outline.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  private onClick(event: Event): void {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-line],[data-toggle],[data-act]') : null;
    if (!target) return;
    const { line, toggle, act } = target.dataset;
    if (toggle !== undefined) {
      const at = Number(toggle);
      if (!this.open.delete(at)) this.open.add(at);
      this.renderOutline();
    } else if (line !== undefined) {
      this.selected = Number(line);
      this.host.select(this.selected);
      this.render();
    } else if (act === 'new-plot') this.host.commit(`plot 50ft 60ft\n  . setback 5ft\n  floor "Ground" 30ft 24ft\n    space "Living" fill fill\n${this.host.source()}`, 0);
  }
}
