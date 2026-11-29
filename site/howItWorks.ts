/** The engineering story. Its listings, drawings and messages are produced by the engine at build time. */
import { compile } from '../src/engine/compile.ts';
import { applyEdits, moveWallEdits, wallLineAt } from '../src/engine/edits.ts';
import { parseSource, type Statement } from '../src/engine/parse.ts';
import { KEYWORDS, signatureOf } from '../src/engine/schema.ts';
import { renderStandalone } from '../src/render/svg.ts';
import { HERO_PLAN, WALL_PLAN } from './demoPlans.ts';
import { renderedElevations } from './drawings.ts';
import { codeBlock, escapeHtml, PLAYGROUND_PATH, readingPage, type AssetLinks } from './html.ts';

const PARSE_SAMPLE = `floor "Ground" 30ft 20ft
  space "Kitchen" fill 12ft
    window n 5ft
`;

/** Two rooms in a 10 × 10 floor, to show how what is left is cut into open areas. */
const OPEN_AREA_PLAN = `plot 14ft 14ft
  setback 2ft

  floor "Ground" 10ft 10ft
    space "Room" 5ft 5ft
`;

const STAGES: readonly { readonly name: string; readonly file: string; readonly what: string }[] = [
  { name: 'Parse', file: 'engine/parse.ts', what: 'Lines become statements; indentation nests them. Every word keeps its exact place.' },
  { name: 'Model', file: 'engine/model.ts', what: 'Statements are read against the grammar into typed buildings, floors, rooms and things.' },
  { name: 'Layout', file: 'engine/layout.ts', what: 'Rooms are placed, shared walls and open areas worked out, items put against their walls.' },
  { name: 'Diagnostics', file: 'engine/structure.ts', what: 'Fit, openings, stairs, structure and placement rules, each tied to its line.' },
  { name: 'Drawings', file: 'render · view3d', what: 'SVG sheets, elevations, a three.js model, GLB export and a command line renderer.' },
];

function statementTree(statements: readonly Statement[], depth = 0): string {
  return statements.map(statement => {
    const label = statement.label === null ? '' : ` "${statement.label}"`;
    const values = statement.args.length ? `  [${statement.args.map(token => token.text).join(', ')}]` : '';
    return `${'  '.repeat(depth)}${depth ? '└ ' : ''}${statement.keyword}${label}${values}  line ${statement.line + 1}
${statementTree(statement.children, depth + 1)}`;
  }).join('');
}

function wallEdit(): { before: string; after: string } {
  const base = compile(WALL_PLAN);
  const floor = base.floors[0];
  const wall = floor && wallLineAt(floor, 'x', 18, 1);
  const edits = floor && wall && moveWallEdits(floor, wall, 3, base.document.units, true);
  if (!edits) throw new Error('How it works shows a wall moving in WALL_PLAN, which has no wall at 18ft any more');
  const changed = new Set(edits.map(edit => edit.line));
  const pick = (source: string): string => source.split('\n').filter((_, line) => changed.has(line)).map(line => line.trim()).join('\n');
  return { before: pick(WALL_PLAN), after: pick(applyEdits(WALL_PLAN, edits)) };
}

export function howItWorksFiles(assets: AssetLinks): [string, string][] {
  const door = KEYWORDS.find(spec => spec.name === 'door');
  if (!door) throw new Error('How it works quotes the "door" keyword of the grammar');
  const { before, after } = wallEdit();
  const article = `<h2 id="pipeline">From text to house</h2>
<p>One pure TypeScript compiler does all of it. It touches no DOM, so the same code runs in the browser on every keystroke, in Node and on the command line.</p>
<ol class="pipeline">${STAGES.map(stage => `<li><h3>${stage.name}</h3><code>${stage.file}</code><p>${stage.what}</p></li>`).join('')}</ol>

<h2 id="parse">Text in, statements out</h2>
<p>A plan is one statement per line: a keyword, an optional quoted name, values and options. That is the whole syntax.</p>
<div class="pair">${codeBlock(PARSE_SAMPLE, { night: true })}<pre class="code"><code>${escapeHtml(statementTree(parseSource(PARSE_SAMPLE).statements))}</code></pre></div>

<h2 id="grammar">The grammar is data</h2>
<p>Each keyword is described once: what it may hold, which options it takes and what they mean. This is <code>door</code>, as the compiler sees it:</p>
<div class="scroll"><table><thead><tr><th scope="col"><code>${escapeHtml(signatureOf(door))}</code></th><th scope="col">${escapeHtml(door.doc)}</th></tr></thead><tbody>
${door.props.filter(prop => !prop.ofValue).map(prop => `<tr><th scope="row"><code>${prop.name}</code></th><td>${escapeHtml(prop.doc)}</td></tr>`).join('')}
</tbody></table></div>
<p>The compiler reads it to accept or reject a line, the editor to suggest what may come next and to explain a word on hover, and this site to write the <a href="/docs/reference/">reference</a>. A test fails until every attribute has an <a href="/examples/">example</a>. A keyword cannot be valid in one of these places and unknown in another.</p>

<h2 id="placement">Placing rooms without coordinates</h2>
<p>Most layout languages ask for x and y. Floorscript asks only for sizes, then follows three rules:</p>
<ol>
<li>A sized room goes to the first spot, top to bottom and then left to right, where it fits.</li>
<li>A <code>fill</code> side takes the whole of the first open area it lands in.</li>
<li><code>at X Y</code> pins a room; pinned rooms are placed first.</li>
</ol>
<p>What is left over is cut into open areas, largest rectangle first. A 5′ × 5′ room in a 10′ × 10′ floor leaves a 5′ × 5′ space beside it and a 10′ × 5′ one below, and either can be clicked to become a room.</p>
<div class="pair">${codeBlock(OPEN_AREA_PLAN, { night: true })}<figure class="drawing"><img src="/drawings/open-areas.svg" alt="A five foot room in a ten foot floor and the two open areas left" loading="lazy"></figure></div>
<p>Neighbours share one wall, so there is no wall to keep in step by hand, and an exterior wall is simply a side with nothing beyond it.</p>

<h2 id="edits">The drawing writes the text</h2>
<p>Dragging does not change a hidden model that is saved next to your file. It computes the smallest text edit that says the same thing, applies it, and compiles again. The text stays the only truth, and each drag is one undo step.</p>
<p>Moving the wall between two rooms 3′ to the east rewrites exactly these lines:</p>
<div class="pair"><figure>${codeBlock(before, { night: true })}<figcaption>Before</figcaption></figure><figure>${codeBlock(after, { night: true })}<figcaption>After</figcaption></figure></div>
<p>Rooms written as a share of the floor keep their percentage; a room measured from another corner keeps that corner.</p>

<h2 id="views">One model, many drawings</h2>
<p>The plan sheets are filters over layers. The elevations, the 3D model and the walk-through are built from the same compiled house, so they cannot disagree with the plan.</p>
<figure class="drawing"><img src="/drawings/how-elevations.svg" alt="Four elevations of the house on the front page" loading="lazy"><figcaption>Elevations of the house on the front page, from its 30-odd lines</figcaption></figure>
<p class="actions"><a class="button primary" href="${PLAYGROUND_PATH}">Try it in the playground</a><a class="button" href="/docs/">Read the guide</a></p>`;

  return [
    ['how-it-works/index.html', readingPage(assets, {
      title: 'How it works', section: 'how', sheet: 'A-10 · How it works', heading: 'A house is a hard thing to write down.',
      description: 'How Floorscript compiles plain text into floor plans: one grammar, placement without coordinates, and drawings that edit the text.',
      intro: 'Rooms touch, share walls, stack into storeys and have to obey stairs, spans and furniture. Floorscript keeps all of that in a few lines of text that a person can write and a drawing can edit. Here is how.',
      contents: [['pipeline', 'From text to house'], ['parse', 'Statements'], ['grammar', 'The grammar'], ['placement', 'Placement'], ['edits', 'Two-way editing'], ['views', 'Drawings']].map(([id, label]) => ({ href: `#${id}`, label: label ?? '' })),
      article,
    })],
    ['drawings/open-areas.svg', renderStandalone(compile(OPEN_AREA_PLAN), new Set(['site', 'structure', 'labels', 'dimensions']))],
    ['drawings/how-elevations.svg', renderedElevations(compile(HERO_PLAN))],
  ];
}
