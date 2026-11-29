/** The front page. Every drawing, message and number on it is made from the engine at build time. */
import { CATALOG, MATERIALS } from '../src/engine/catalog.ts';
import { compile, type Compiled } from '../src/engine/compile.ts';
import { KEYWORDS } from '../src/engine/schema.ts';
import { SHEETS } from '../src/engine/sheets.ts';
import { renderStandalone } from '../src/render/svg.ts';
import { TEMPLATES } from '../src/templates.ts';
import { FAULTY_PLAN, HERO_PLAN, STORY_STEPS, storySource, WALL_PLAN } from './demoPlans.ts';
import { BLUEPRINT_PALETTE, draftDrawing, renderedElevations } from './drawings.ts';
import { playgroundHref, type Example } from './examples.ts';
import { codeBlock, escapeHtml, highlightLine, PLAYGROUND_PATH, pageHtml, type AssetLinks } from './html.ts';

/** The house the "every drawing" section draws from. */
const SHOWCASE_TEMPLATE = 'family-home';
const FEATURED_HOUSES = ['modern-villa', 'craftsman', 'farmhouse', 'carport', 'patio-bungalow', 'townhouse'];

const template = (id: string): (typeof TEMPLATES)[number] => {
  const found = TEMPLATES.find(each => each.id === id);
  if (!found) throw new Error(`The front page shows the template "${id}", which no longer exists`);
  return found;
};

/** A listing where the lines the previous one did not have are marked. */
function growingCode(source: string, previous: string): string {
  const before = previous.split('\n');
  let matched = 0;
  const lines = source.replace(/\n+$/, '').split('\n').map(line => {
    const old = before[matched] === line;
    if (old) matched++;
    return `<span class="line${old ? '' : ' added'}">${highlightLine(line) || ' '}\n</span>`;
  });
  return `<pre class="code night"><code>${lines.join('')}</code></pre>`;
}

function hero(): string {
  return `<section class="hero blueprint">
<div class="wrap hero-head">
  <p class="sheet">A-00 · A language for houses</p>
  <h1>Write a house.<br><em>Walk through it.</em></h1>
  <div class="hero-side">
    <p class="lede">Floorscript is a small language for house plans. Declare rooms in plain text and get the floor plan, the elevations, a 3D model and a walk-through. Drag anything in the drawing and the text rewrites itself.</p>
    <div class="actions"><a class="button primary" href="${PLAYGROUND_PATH}">Open the playground</a><a class="button" href="/docs/">Read the guide</a></div>
  </div>
</div>
<div class="wrap">
  <div class="board" data-demo>
    <div class="board-bar">
      <span class="file">house.pac</span>
      <div class="views" role="group" aria-label="View">
        <button type="button" data-view="plan" aria-pressed="true">Plan</button>
        <button type="button" data-view="elevation" aria-pressed="false">Elevation</button>
        <button type="button" data-view="model" aria-pressed="false">3D</button>
      </div>
      <a class="board-open" data-open href="${playgroundHref(HERO_PLAN)}">Open in playground ↗</a>
    </div>
    <div class="board-body">
      <div class="board-code" data-code>${codeBlock(HERO_PLAN, { night: true })}</div>
      <div class="board-view">
        <div class="board-drawing" data-drawing><img src="/drawings/hero.svg" alt="Floor plan drawn from the code beside it: living room, kitchen, bedroom, bath and study"></div>
        <div class="board-model" data-model hidden></div>
      </div>
    </div>
    <p class="board-status" data-status role="status">This is the real compiler: change a number or a word and the drawing follows.</p>
  </div>
</div>
</section>`;
}

const PROBLEM = `<section class="band"><div class="wrap">
<p class="sheet">A-01 · The problem</p>
<h2>A drawing is a poor place<br>to keep a house.</h2>
<div class="triptych">
  <div><h3>Lines don't know they are walls</h3><p>Move one in a drawing tool and what stood around it stays where it was. Every change is redrawn by hand.</p></div>
  <div><h3>Nothing is reused</h3><p>The bedroom you laid out yesterday is laid out again for the next room, line by line.</p></div>
  <div><h3>No history you can read</h3><p>Two versions of a drawing cannot be compared, reviewed or merged.</p></div>
</div>
<p class="statement">So the house became a program: <em>text you can read, change, diff and run.</em></p>
</div></section>`;

function story(): string {
  const sources = STORY_STEPS.map(storySource);
  const figure = (index: number): string => `<figure class="story-figure" data-figure="${index}">
<img src="/drawings/story-${index + 1}.svg" alt="The floor after step ${index + 1}" loading="lazy">
${growingCode(sources[index] ?? '', sources[index - 1] ?? '')}
</figure>`;
  return `<section class="band tinted" id="placement"><div class="wrap">
<p class="sheet">A-02 · Placement</p>
<h2>No coordinates.<br>Rooms place themselves.</h2>
<p class="intro">You say how big a room is, never where it goes. Here is a whole house, one decision at a time.</p>
<div class="story" data-story>
  <ol class="story-steps">
${STORY_STEPS.map((step, index) => `<li class="story-step" data-step="${index}"><span class="number">${String(index + 1).padStart(2, '0')}</span><h3>${escapeHtml(step.title)}</h3><p>${escapeHtml(step.text)}</p>${figure(index)}</li>`).join('\n')}
  </ol>
  <div class="story-stage" aria-hidden="true">${STORY_STEPS.map((_, index) => figure(index)).join('\n')}</div>
</div>
</div></section>`;
}

const TWO_WAY = `<section class="band blueprint" id="both-ways"><div class="wrap">
<p class="sheet">A-03 · Both directions</p>
<h2>Move a wall.<br>The text changes with it.</h2>
<p class="intro">The drawing is not a picture of the code, it is a second way to write it. This slider makes the same edit the playground makes when you drag the wall with your mouse: both rooms are rewritten, in one undo step.</p>
<div class="two-way" data-two-way>
  <div class="two-way-code" data-code>${codeBlock(WALL_PLAN, { night: true })}</div>
  <div class="two-way-view">
    <div data-drawing><img src="/drawings/wall.svg" alt="Two rooms sharing one wall" loading="lazy"></div>
    <label class="slider">Living room width <input type="range" min="12" max="24" step="1" value="18" data-slider disabled> <output data-width>18ft</output></label>
  </div>
</div>
</div></section>`;

const SHEET_TABS: readonly { readonly id: string; readonly label: string; readonly note: string }[] = [
  { id: 'presentation', label: 'Presentation', note: 'The whole house with finishes and furniture.' },
  { id: 'furniture', label: 'Furniture', note: 'Interior layout, with spacing tips where floor is tight.' },
  { id: 'electrical', label: 'Electrical', note: 'Lights, outlets and switches.' },
  { id: 'structural', label: 'Structure', note: 'Walls, the column grid and structure checks.' },
  { id: 'elevations', label: 'Elevations', note: 'Four sides, rendered from the same model.' },
  { id: 'evening', label: 'Evening', note: 'The same elevations with the lights on.' },
];

const drawings = (): string => {
  const house = template(SHOWCASE_TEMPLATE);
  return `<section class="band"><div class="wrap">
<p class="sheet">A-04 · Drawings</p>
<h2>One file.<br>Every drawing.</h2>
<p class="intro">${escapeHtml(house.name)}: ${escapeHtml(house.description)}</p>
<div class="tabs">
${SHEET_TABS.map((tab, index) => `<input type="radio" name="sheet-tab" id="tab-${tab.id}"${index ? '' : ' checked'}>`).join('')}
  <div class="tab-labels">${SHEET_TABS.map(tab => `<label for="tab-${tab.id}">${tab.label}</label>`).join('')}</div>
  <div class="tab-panels">${SHEET_TABS.map(tab => `<figure class="tab-panel" data-tab="${tab.id}"><img src="/drawings/sheet-${tab.id}.svg" alt="${tab.label} drawing of ${escapeHtml(house.name)}" loading="lazy"><figcaption>${tab.note}</figcaption></figure>`).join('')}</div>
</div>
<p class="actions"><a class="button primary" href="${playgroundHref(house.source)}">Walk through this house</a><a class="button" href="/examples/house-${house.id}/">Read its ${house.source.trim().split('\n').length} lines</a></p>
</div></section>`;
};

function checks(): string {
  const diagnostics = compile(FAULTY_PLAN).diagnostics.filter(each => each.severity !== 'info');
  return `<section class="band tinted"><div class="wrap">
<p class="sheet">A-05 · Checks</p>
<h2>It tells you<br>when the house is wrong.</h2>
<p class="intro">Rooms that do not fit, stairs too steep to climb, a stove in a bedroom, a slab spanning too far. Every message points at its line. Structure and stair checks are rules of thumb, not engineering.</p>
<div class="checks">
  <div>${codeBlock(FAULTY_PLAN, { night: true, anchors: false }).replace('class="code night"', 'class="code night numbered"')}</div>
  <ul class="problems">${diagnostics.map(each => `<li class="${each.severity}"><span class="line-number">line ${each.line + 1}</span><span class="severity">${each.severity === 'error' ? 'error' : 'warning'}</span><p>${escapeHtml(each.message.replace(/ Here you can use: .*$/, ''))}</p></li>`).join('')}</ul>
</div>
</div></section>`;
}

const grammar = (examples: readonly Example[]): string => {
  const counts: readonly (readonly [number, string])[] = [
    [KEYWORDS.length, 'keywords'], [CATALOG.length, 'things to place'], [MATERIALS.length, 'materials'], [SHEETS.length, 'drawing sheets'], [examples.length, 'examples'],
  ];
  return `<section class="band blueprint"><div class="wrap">
<p class="sheet">A-06 · Under the drawing</p>
<h2>One grammar.<br>Nothing to drift apart.</h2>
<p class="intro">The language is described once. The compiler, autocomplete, hover help, the reference and the tests that demand an example for every attribute all read that one file.</p>
<dl class="counts">${counts.map(([value, label]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
<div class="actions"><a class="button primary" href="/how-it-works/">How it works</a><a class="button" href="/docs/reference/">Every keyword</a></div>
</div></section>`;
};

const houses = (): string => `<section class="band"><div class="wrap">
<p class="sheet">A-07 · Start from a house</p>
<h2>Take one and change it.</h2>
<ul class="cards">${FEATURED_HOUSES.map(id => template(id)).map(house => `<li class="card">
<a href="/examples/house-${house.id}/"><img src="/examples/house-${house.id}/plan.svg" alt="" loading="lazy"><span class="name">${escapeHtml(house.name)}</span></a>
<p>${escapeHtml(house.description)}</p>
<a class="open" href="${playgroundHref(house.source)}">Open in playground →</a>
</li>`).join('')}</ul>
<p class="actions"><a class="button" href="/examples/">All examples</a></p>
</div></section>`;

const CLOSING = `<section class="closing blueprint"><div class="wrap">
<h2>Your next house<br><em>is a text file.</em></h2>
<div class="actions"><a class="button primary" href="${PLAYGROUND_PATH}">Open the playground</a><a class="button" href="/docs/">Read the guide</a></div>
</div></section>`;

/** A share link used to land on the root, so it is passed on to the playground. */
const FORWARD_SHARE_LINKS = `<script>if (location.hash.startsWith('#src=')) location.replace('${PLAYGROUND_PATH}' + location.hash);</script>`;

export function landingFiles(assets: AssetLinks, examples: readonly Example[]): [string, string][] {
  const house = compile(template(SHOWCASE_TEMPLATE).source);
  const sheetDrawing = (compiled: Compiled, id: string): string => {
    if (id === 'elevations' || id === 'evening') return renderedElevations(compiled, id === 'evening');
    const sheet = SHEETS.find(each => each.id === id);
    if (!sheet) throw new Error(`No sheet "${id}"`);
    return renderStandalone(compiled, new Set(sheet.layers));
  };
  return [
    ['index.html', pageHtml(assets, {
      title: 'Floorscript · Write a house. Walk through it.', section: 'home', entries: ['landing'],
      description: 'A small language for house plans: declare rooms in text, get the floor plan, elevations, 3D and a walk-through. Drag the drawing and the text follows.',
      body: [FORWARD_SHARE_LINKS, hero(), PROBLEM, story(), TWO_WAY, drawings(), checks(), grammar(examples), houses(), CLOSING].join('\n'),
    })],
    ['drawings/hero.svg', draftDrawing(compile(HERO_PLAN), BLUEPRINT_PALETTE)],
    ['drawings/wall.svg', draftDrawing(compile(WALL_PLAN), BLUEPRINT_PALETTE)],
    ...STORY_STEPS.map((step, index): [string, string] => [`drawings/story-${index + 1}.svg`, draftDrawing(compile(storySource(step)))]),
    ...SHEET_TABS.map((tab): [string, string] => [`drawings/sheet-${tab.id}.svg`, sheetDrawing(house, tab.id)]),
  ];
}
