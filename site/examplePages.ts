/** The examples index and one page per example: its code, its drawings and a playground link. */
import { compile } from '../src/engine/compile.ts';
import { SHEETS } from '../src/engine/sheets.ts';
import { renderElevationsStandalone } from '../src/render/elevation.ts';
import { renderStandalone } from '../src/render/svg.ts';
import { coverageOf, playgroundHref, type Example, type ExampleSection } from './examples.ts';
import { codeBlock, escapeHtml, readingPage, type AssetLinks } from './html.ts';

const SECTIONS: readonly { readonly section: ExampleSection; readonly title: string; readonly about: string }[] = [
  { section: 'topic', title: 'By topic', about: 'Short plans, each showing one part of the language.' },
  { section: 'gallery', title: 'Catalog and materials', about: 'Generated from the catalog: everything you can place or finish with.' },
  { section: 'house', title: 'Complete houses', about: 'The templates of the playground.' },
];

const DRAWING_LAYERS = new Set(SHEETS.find(sheet => sheet.id === 'presentation')?.layers ?? []);

function examplePage(assets: AssetLinks, example: Example): [string, string][] {
  const compiled = compile(example.source);
  const directory = `examples/${example.slug}`;
  const keywords = [...coverageOf([example]).keywords.keys()].sort();
  const body = `<figure class="drawing"><img src="/${directory}/plan.svg" alt="Floor plan of ${escapeHtml(example.title)}" loading="lazy"><figcaption>Plan</figcaption></figure>
<figure class="drawing"><img src="/${directory}/elevations.svg" alt="Elevations of ${escapeHtml(example.title)}" loading="lazy"><figcaption>Elevations</figcaption></figure>
<h2 id="source">Source</h2>
${codeBlock(example.source, { anchors: true, night: true })}
<p><span class="muted">Keywords used:</span> ${keywords.map(name => `<a href="/docs/reference/#kw-${name}"><code>${name}</code></a>`).join(' ')}</p>`;
  return [
    [`${directory}/index.html`, readingPage(assets, {
      title: example.title, description: example.about, section: 'examples', sheet: 'A-40 · Example', heading: example.title, intro: escapeHtml(example.about), article: body,
      actions: `<a class="button primary" href="${playgroundHref(example.source)}">Open in playground</a><a class="button" href="/${directory}/plan.pac" download="${example.slug}.pac">Download .pac</a><a class="button" href="/examples/">All examples</a>`,
    })],
    [`${directory}/plan.svg`, renderStandalone(compiled, DRAWING_LAYERS)],
    [`${directory}/elevations.svg`, renderElevationsStandalone(compiled)],
    [`${directory}/plan.pac`, example.source],
  ];
}

function indexPage(assets: AssetLinks, examples: readonly Example[]): string {
  const cards = (section: ExampleSection): string => examples.filter(example => example.section === section).map(example => `<li class="card">
<a href="/examples/${example.slug}/"><img src="/examples/${example.slug}/plan.svg" alt="" loading="lazy"><span class="name">${escapeHtml(example.title)}</span></a>
<p>${escapeHtml(example.about)}</p>
<a class="open" href="${playgroundHref(example.source)}">Open in playground →</a>
</li>`).join('\n');
  const body = `${SECTIONS.map(({ section, title, about }) => `<h2 id="${section}">${title}</h2>\n<p class="muted">${about}</p>\n<ul class="cards">\n${cards(section)}\n</ul>`).join('\n')}`;
  return readingPage(assets, {
    title: 'Examples', section: 'examples', sheet: 'A-40 · Examples', heading: 'Houses and pieces of houses', article: body,
    description: 'Floorscript example plans for every part of the language, each opening in the playground.',
    intro: 'Each one compiles as written and opens in the playground, where you can change it by mouse or by code.',
    contents: SECTIONS.map(({ section, title }) => ({ href: `#${section}`, label: title })),
  });
}

export const exampleFiles = (assets: AssetLinks, examples: readonly Example[]): [string, string][] =>
  [['examples/index.html', indexPage(assets, examples)], ...examples.flatMap(example => examplePage(assets, example))];
