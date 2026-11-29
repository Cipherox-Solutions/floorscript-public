// <floor-plan> draws a Floorscript plan on any web page: <floor-plan src="house.pac" sheet="furniture"></floor-plan>,
// or the plan written inside it. Importing this module defines the element; embed.global.js is the same as one <script>.
import { compile } from '../engine/compile.ts';
import { SHEET_NAMES, toSvg } from './sheet.ts';

const STYLE = `:host{display:block;position:relative}svg{display:block;width:100%;height:auto}
.problems{margin:.5em 0 0;padding:.5em .75em;list-style:none;font:13px/1.4 system-ui,sans-serif;color:#8a1c1c;background:#fdf0f0;border-radius:4px}
.problems:empty{display:none}`;

/** Drops the indent every line shares, so a plan can be written indented inside HTML. */
export function dedent(text: string): string {
  const lines = text.replace(/^\s*\n/, '').replace(/\s+$/, '').split('\n');
  const indent = Math.min(...lines.filter(line => line.trim()).map(line => /^[ \t]*/.exec(line)?.[0].length ?? 0));
  return lines.map(line => line.slice(Number.isFinite(indent) ? indent : 0)).join('\n') + '\n';
}

/** The SVG for a plan and its errors (1-based lines); for frameworks that render it themselves. */
export function drawPlan(source: string, sheet = 'presentation'): { svg: string; errors: readonly string[] } {
  const compiled = compile(source);
  const errors = compiled.diagnostics.filter(d => d.severity === 'error').map(d => `Line ${d.line + 1}: ${d.message}`);
  return { svg: toSvg(compiled, sheet), errors };
}

// On a server (SSR) there is no HTMLElement: the module still imports, and the element is defined only in a browser.
const ElementBase = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

export class FloorPlanElement extends ElementBase {
  static readonly observedAttributes = ['src', 'sheet'];
  readonly #root = this.attachShadow({ mode: 'open' });
  #request = 0;

  connectedCallback(): void { void this.refresh(); }
  attributeChangedCallback(): void { if (this.isConnected) void this.refresh(); }

  /** The plan to draw; setting it replaces `src` and the text inside the element. */
  set source(text: string) { this.removeAttribute('src'); this.textContent = text; }

  async refresh(): Promise<void> {
    const request = ++this.#request;
    const sheet = this.getAttribute('sheet') ?? 'presentation';
    const src = this.getAttribute('src');
    let source: string;
    try {
      if (!SHEET_NAMES.includes(sheet)) throw new Error(`Unknown sheet "${sheet}". Sheets: ${SHEET_NAMES.join(', ')}`);
      if (src) {
        const response = await fetch(src);
        if (!response.ok) throw new Error(`Could not load ${src}: HTTP ${response.status}`);
        source = await response.text();
      } else source = dedent(this.textContent ?? '');
      if (request !== this.#request) return;
      const { svg, errors } = drawPlan(source, sheet);
      this.#show(svg, errors);
    } catch (error) {
      if (request === this.#request) this.#show('', [error instanceof Error ? error.message : String(error)]);
    }
  }

  #show(svg: string, problems: readonly string[]): void {
    const list = problems.map(problem => `<li>${problem.replace(/[&<>]/g, char => `&#${char.charCodeAt(0)};`)}</li>`).join('');
    this.#root.innerHTML = `<style>${STYLE}</style>${svg}<ul class="problems" part="problems">${list}</ul>`;
    const drawing = this.#root.querySelector('svg');
    if (drawing) {
      drawing.setAttribute('role', 'img');
      drawing.setAttribute('aria-label', this.getAttribute('aria-label') ?? 'Floor plan');
      drawing.setAttribute('part', 'drawing');
    }
    this.dispatchEvent(new CustomEvent('floorplan-render', { detail: { problems } }));
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('floor-plan')) customElements.define('floor-plan', FloorPlanElement);
