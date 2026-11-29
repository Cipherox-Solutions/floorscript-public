/** The reference page, read from the grammar: every keyword and attribute, each pointing at an example. */
import { CATALOG } from '../src/engine/catalog.ts';
import { CHOICE_DOCS, DOCUMENT_SPEC, KEYWORD_GROUP_TITLES, KEYWORDS, signatureOf, type KeywordGroup, type KeywordSpec, type PropSpec } from '../src/engine/schema.ts';
import { LAYERS, SHEETS } from '../src/engine/sheets.ts';
import { attributeKey, type Coverage, type Use } from './examples.ts';
import { escapeHtml, highlightLine, readingPage, type AssetLinks } from './html.ts';

const keywordAnchor = (name: string): string => `kw-${name}`;
const keywordLink = (name: string): string => `<a href="#${keywordAnchor(name)}"><code>${escapeHtml(name)}</code></a>`;
const exampleLink = (use: Use): string => `<a href="/examples/${use.example.slug}/#L${use.line + 1}">${escapeHtml(use.example.title)}</a>`;

/** The line that writes it, and the example it comes from. */
function exampleLine(use: Use | undefined): string {
  if (!use) return '';
  const line = use.example.source.split('\n')[use.line]?.trim() ?? '';
  return `<div class="sample"><code>${highlightLine(line)}</code> ${exampleLink(use)}</div>`;
}

const valuesOf = (prop: PropSpec): string =>
  prop.values.map(value => (value.choices ? value.choices.map(choice => `<code>${escapeHtml(choice)}</code>`).join(' ') : `<var>${escapeHtml(value.name.toUpperCase())}</var>`)).join(' ') || '<span class="muted">no value</span>';

/** Attributes a whole family shares are listed once, not under each of its keywords. */
const FAMILIES: readonly { readonly id: string; readonly prefix: string; readonly title: string }[] = [
  { id: 'floor-items', prefix: 'floor-item.', title: 'Every item that stands on the floor' },
  { id: 'wall-items', prefix: 'wall-item.', title: 'Every item that hangs on a wall' },
  { id: 'ceiling-items', prefix: 'ceiling-item.', title: 'Every item on the ceiling' },
  { id: 'site-features', prefix: 'site-feature.', title: 'Every outdoor feature' },
];
const familyOf = (spec: KeywordSpec, prop: PropSpec) => FAMILIES.find(family => attributeKey(spec, prop).startsWith(family.prefix));

function attributeTable(spec: KeywordSpec, props: readonly PropSpec[], coverage: Coverage): string {
  if (!props.length) return '';
  const rows = props.map(prop => `<tr><th scope="row"><code>${escapeHtml(prop.name)}</code>${prop.aliases?.length ? `<div class="muted">or ${prop.aliases.map(alias => `<code>${escapeHtml(alias)}</code>`).join(' ')}</div>` : ''}</th>
<td>${valuesOf(prop)}</td><td>${escapeHtml(prop.doc)}${exampleLine(coverage.attributes.get(attributeKey(spec, prop))?.[0])}</td></tr>`).join('\n');
  return `<div class="scroll"><table><thead><tr><th scope="col">Attribute</th><th scope="col">Values</th><th scope="col">What it does</th></tr></thead><tbody>
${rows}
</tbody></table></div>`;
}

const writtenOnLines = (spec: KeywordSpec): readonly PropSpec[] => spec.props.filter(prop => !prop.ofValue);

function familySections(coverage: Coverage): string {
  return FAMILIES.map(family => {
    const spec = KEYWORDS.find(each => writtenOnLines(each).some(prop => familyOf(each, prop) === family));
    if (!spec) return '';
    return `<section class="keyword" id="${family.id}">
<h3>${family.title}</h3>
${attributeTable(spec, writtenOnLines(spec).filter(prop => familyOf(spec, prop) === family), coverage)}
</section>`;
  }).join('\n');
}

function keywordSection(spec: KeywordSpec, coverage: Coverage): string {
  const own = writtenOnLines(spec).filter(prop => !familyOf(spec, prop));
  const shared = [...new Set(writtenOnLines(spec).map(prop => familyOf(spec, prop)).filter(family => family !== undefined))];
  const uses = coverage.keywords.get(spec.name) ?? [];
  return `<section class="keyword" id="${keywordAnchor(spec.name)}">
<h3><code>${escapeHtml(signatureOf(spec))}</code></h3>
<p>${escapeHtml(spec.doc)}</p>
${spec.aliases?.length ? `<p class="muted">Also written ${spec.aliases.map(alias => `<code>${escapeHtml(alias)}</code>`).join(', ')}.</p>` : ''}
${attributeTable(spec, own, coverage)}
${shared.map(family => `<p><span class="muted">Also takes the attributes of</span> <a href="#${family.id}">${family.title.replace(/^E/, 'e')}</a>.</p>`).join('')}
${spec.children.length ? `<p><span class="muted">Takes:</span> ${spec.children.map(keywordLink).join(' ')}</p>` : ''}
<p><span class="muted">Examples:</span> ${uses.slice(0, 4).map(exampleLink).join(' · ')}</p>
</section>`;
}

export function referencePage(assets: AssetLinks, coverage: Coverage): string {
  const groups = (Object.keys(KEYWORD_GROUP_TITLES) as KeywordGroup[]).filter(group => KEYWORDS.some(spec => spec.group === group));
  const body = `<p>Top level: ${DOCUMENT_SPEC.children.map(keywordLink).join(' ')}.
Every value on a main line can also be a line of its own under it, in any order (<code>stair "S"</code>, then <code>width 5ft</code>).</p>
<nav class="index" aria-label="Keywords">
${groups.map(group => `<p><strong><a href="#group-${group}">${KEYWORD_GROUP_TITLES[group]}</a></strong> ${KEYWORDS.filter(spec => spec.group === group).map(spec => keywordLink(spec.name)).join(' ')}</p>`).join('\n')}
</nav>
<h2 id="shared">Shared attributes</h2>
${familySections(coverage)}
${groups.map(group => `<h2 id="group-${group}">${KEYWORD_GROUP_TITLES[group]}</h2>\n${KEYWORDS.filter(spec => spec.group === group).map(spec => keywordSection(spec, coverage)).join('\n')}`).join('\n')}
<h2 id="catalog-sizes">Catalog sizes</h2>
<div class="scroll"><table><thead><tr><th scope="col">Item</th><th scope="col">Layer</th><th scope="col">Default size (ft)</th><th scope="col">Sizes</th><th scope="col">Styles</th></tr></thead><tbody>
${CATALOG.map(entry => `<tr><th scope="row">${keywordLink(entry.keyword)}</th><td>${entry.layer}</td><td>${entry.width} × ${entry.depth}, ${entry.height} high</td><td>${Object.keys(entry.presets ?? {}).map(name => `<code>${name}</code>`).join(' ')}</td><td>${Object.keys(entry.styles ?? {}).map(name => `<code>${name}</code>`).join(' ')}</td></tr>`).join('\n')}
</tbody></table></div>
<h2 id="values">Values</h2>
<div class="scroll"><table><thead><tr><th scope="col">Value</th><th scope="col">Meaning</th></tr></thead><tbody>
${Object.entries(CHOICE_DOCS).map(([value, meaning]) => `<tr><th scope="row"><code>${escapeHtml(value)}</code></th><td>${escapeHtml(meaning)}</td></tr>`).join('\n')}
</tbody></table></div>
<h2 id="layers">Layers and sheets</h2>
<div class="scroll"><table><thead><tr><th scope="col">Layer</th><th scope="col">Shows</th></tr></thead><tbody>
${LAYERS.map(layer => `<tr><th scope="row">${escapeHtml(layer.name)}</th><td>${escapeHtml(layer.doc)}</td></tr>`).join('\n')}
</tbody></table></div>
<div class="scroll"><table><thead><tr><th scope="col">Sheet</th><th scope="col">Layers</th></tr></thead><tbody>
${SHEETS.map(sheet => `<tr><th scope="row">${escapeHtml(sheet.name)}</th><td>${sheet.layers.join(', ')}</td></tr>`).join('\n')}
</tbody></table></div>`;
  return readingPage(assets, {
    title: 'Reference', section: 'reference', sheet: 'A-30 · Reference', heading: 'Every keyword', article: body,
    description: 'Every Floorscript keyword and attribute, with an example of each.',
    intro: "Every keyword and attribute, generated from the compiler's grammar, each with a line from an example that uses it.",
    contents: [{ href: '#shared', label: 'Shared attributes' }, ...groups.map(group => ({ href: `#group-${group}`, label: KEYWORD_GROUP_TITLES[group] })), { href: '#catalog-sizes', label: 'Catalog sizes' }, { href: '#values', label: 'Values' }, { href: '#layers', label: 'Layers and sheets' }],
  });
}
