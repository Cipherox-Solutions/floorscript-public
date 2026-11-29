/** The shared page shell and code highlighting of the product site. */
import { StringStream } from '@codemirror/language';
import { floorscriptTokens, type LineState } from '../src/editor/language.ts';

export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);

/** The highlighter's memory between lines (a block comment runs over several). */
function newLineState(): LineState {
  const state = floorscriptTokens.startState?.(2);
  if (!state) throw new Error('The highlighter has no start state.');
  return state;
}

/** The editor's own highlighter, so code reads the same here as in the playground. */
export function highlightLine(line: string, state = newLineState()): string {
  const stream = new StringStream(line, 2, 2);
  let html = '';
  while (!stream.eol()) {
    stream.start = stream.pos;
    const token = floorscriptTokens.token(stream, state);
    if (stream.pos === stream.start) throw new Error(`The highlighter did not advance on: ${line}`);
    const text = escapeHtml(stream.current());
    html += token ? `<span class="t-${token}">${text}</span>` : text;
  }
  return html;
}

export interface CodeBlockOptions {
  /** Line N can be linked to as #LN. */
  readonly anchors?: boolean;
  /** Dark, for code on a blueprint or paper page that wants contrast. */
  readonly night?: boolean;
}

export function codeBlock(source: string, { anchors = false, night = false }: CodeBlockOptions = {}): string {
  const state = newLineState();
  const lines = source.replace(/\n+$/, '').split('\n')
    .map((line, index) => `<span class="line"${anchors ? ` id="L${index + 1}"` : ''}>${highlightLine(line, state)}\n</span>`);
  return `<pre class="code${anchors ? ' numbered' : ''}${night ? ' night' : ''}"><code>${lines.join('')}</code></pre>`;
}

/** The bundles a page can load; the build fills in their real addresses. */
export type ClientEntry = 'base' | 'landing';
export interface EntryLinks { readonly scripts: readonly string[]; readonly styles: readonly string[] }
export type AssetLinks = (entry: ClientEntry) => EntryLinks;

/** Where the playground is served. */
export const PLAYGROUND_PATH = '/play/';
export const PROJECT_PAGE = 'https://cipherox.com/open-source/floorscript/';
export const COMPANY_PAGE = 'https://cipherox.com/';
export const SOURCE_REPOSITORY = 'https://github.com/Cipherox-Solutions/floorscript-public';

export type SiteSection = 'home' | 'how' | 'examples' | 'guide' | 'reference';

const NAVIGATION: readonly { readonly section: SiteSection; readonly href: string; readonly label: string }[] = [
  { section: 'how', href: '/how-it-works/', label: 'How it works' },
  { section: 'examples', href: '/examples/', label: 'Examples' },
  { section: 'guide', href: '/docs/', label: 'Guide' },
  { section: 'reference', href: '/docs/reference/', label: 'Reference' },
];

/** A small floor plan: an outer wall, two partitions and a door swing. */
const LOGO = '<svg viewBox="0 0 26 26" fill="none" aria-hidden="true"><path d="M2 2h22v22h-8M10 24H2V2" stroke="currentColor" stroke-width="2.4"/><path d="M2 13h9M15 2v15h9" stroke="currentColor" stroke-width="1.4"/><path d="M10 24v-6a6 6 0 0 1 6 6" stroke="#e8562e" stroke-width="1.4"/></svg>';

/** GitHub's mark (Octicons, MIT), for the link to the source. */
const GITHUB_MARK = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M 8 0 c 4.42 0 8 3.58 8 8 a 8.013 8.013 0 0 1 -5.45 7.59 c -.4 .08 -.55 -.17 -.55 -.38 0 -.27 .01 -1.13 .01 -2.2 0 -.75 -.25 -1.23 -.54 -1.48 1.78 -.2 3.65 -.88 3.65 -3.95 0 -.88 -.31 -1.59 -.82 -2.15 .08 -.2 .36 -1.02 -.08 -2.12 0 0 -.67 -.22 -2.2 .82 -.64 -.18 -1.32 -.27 -2 -.27 -.68 0 -1.36 .09 -2 .27 -1.53 -1.03 -2.2 -.82 -2.2 -.82 -.44 1.1 -.16 1.92 -.08 2.12 -.51 .56 -.82 1.28 -.82 2.15 0 3.06 1.86 3.75 3.64 3.95 -.23 .2 -.44 .55 -.51 1.07 -.46 .21 -1.61 .55 -2.33 -.66 -.15 -.24 -.6 -.83 -1.23 -.82 -.67 .01 -.27 .38 .01 .53 .34 .19 .73 .9 .82 1.13 .16 .45 .68 1.31 2.69 .94 0 .67 .01 1.3 .01 1.49 0 .21 -.15 .45 -.55 .38 A 7.995 7.995 0 0 1 0 8 c 0 -4.42 3.58 -8 8 -8 Z"/></svg>';

export interface PageContent {
  readonly title: string;
  readonly description: string;
  readonly section: SiteSection;
  /** Everything between the header and the footer. */
  readonly body: string;
  readonly entries?: readonly ClientEntry[];
}

export function pageHtml(assets: AssetLinks, { title, description, section, body, entries = [] }: PageContent): string {
  const links = (['base', ...entries] as const).map(assets);
  const styles = [...new Set(links.flatMap(each => each.styles))].map(href => `<link rel="stylesheet" href="${href}">`).join('\n');
  const scripts = [...new Set(links.flatMap(each => each.scripts))].map(src => `<script type="module" src="${src}"></script>`).join('\n');
  const fullTitle = title.startsWith('Floorscript') ? title : `${title} · Floorscript`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:title" content="${escapeHtml(fullTitle)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta name="theme-color" content="#061428">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(LOGO.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" color="#2b5fb3" '))}">
${styles}
${scripts}
</head>
<body class="page-${section}">
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap bar">
  <a class="brand" href="/">${LOGO}Floorscript</a>
  <nav aria-label="Main"><ul>
    ${NAVIGATION.map(item => `<li><a href="${item.href}"${item.section === section ? ' aria-current="page"' : ''}>${item.label}</a></li>`).join('\n    ')}
  </ul></nav>
  <div class="end">
    <a class="source" href="${SOURCE_REPOSITORY}" aria-label="Source on GitHub" title="Source on GitHub">${GITHUB_MARK}</a>
    <a class="button primary" href="${PLAYGROUND_PATH}">Open playground</a>
  </div>
</div></header>
<main id="main">
${body}
</main>
<footer class="foot blueprint"><div class="wrap">
  <div class="columns">
    <div><a class="brand" href="/">${LOGO}Floorscript</a><p class="muted">A small language for house plans: write it, see it, walk through it.</p></div>
    <nav aria-label="Product"><h2>Product</h2><ul><li><a href="${PLAYGROUND_PATH}">Playground</a></li><li><a href="/how-it-works/">How it works</a></li><li><a href="/examples/">Examples</a></li><li><a href="${SOURCE_REPOSITORY}">Source on GitHub</a></li></ul></nav>
    <nav aria-label="Documentation"><h2>Documentation</h2><ul><li><a href="/docs/">Guide</a></li><li><a href="/docs/reference/">Reference</a></li></ul></nav>
    <nav aria-label="Cipherox"><h2>Cipherox</h2><ul><li><a href="${COMPANY_PAGE}">cipherox.com</a></li><li><a href="${PROJECT_PAGE}">The project</a></li></ul></nav>
  </div>
  <p class="legal">Open source under the Apache-2.0 licence. Designed and built by Cipherox. Every drawing on this site is generated from the plan beside it.</p>
</div></footer>
</body>
</html>
`;
}

export interface ReadingPageContent extends Omit<PageContent, 'body'> {
  readonly heading: string;
  /** One or two sentences under the heading, as HTML. */
  readonly intro: string;
  /** Under the intro, on the blueprint: buttons, as HTML. */
  readonly actions?: string;
  readonly sheet: string;
  readonly article: string;
  /** Links within the page, shown beside it. */
  readonly contents?: readonly { readonly href: string; readonly label: string }[];
}

/** A documentation page: a blueprint title block, then paper to read on. */
export function readingPage(assets: AssetLinks, { heading, intro, actions, sheet, article, contents, ...page }: ReadingPageContent): string {
  const aside = contents?.length
    ? `<nav class="contents" aria-label="On this page"><h2>On this page</h2><ul>${contents.map(item => `<li><a href="${item.href}">${escapeHtml(item.label)}</a></li>`).join('')}</ul></nav>`
    : '';
  return pageHtml(assets, {
    ...page,
    body: `<div class="masthead blueprint"><div class="wrap">
<p class="sheet">${escapeHtml(sheet)}</p>
<h1>${escapeHtml(heading)}</h1>
<p>${intro}</p>
${actions ? `<div class="actions">${actions}</div>` : ''}
</div></div>
<div class="wrap layout${aside ? ' with-contents' : ''}">
${aside}
<article class="doc">
${article}
</article>
</div>`,
  });
}
