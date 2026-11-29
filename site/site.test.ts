import { describe, expect, it } from 'vitest';
import { compile } from '../src/engine/compile.ts';
import { markAttributes } from '../src/engine/format.ts';
import { decodeSource, SHARE_PREFIX } from '../src/engine/share.ts';
import { FAULTY_PLAN, HERO_PLAN, WALL_PLAN } from './demoPlans.ts';
import { allExamples, houseExamples, playgroundHref, uncovered } from './examples.ts';
import { PLAYGROUND_PATH, type AssetLinks } from './html.ts';
import { sitePages } from './pages.ts';

const problems = (source: string, severities: readonly string[]): string[] =>
  compile(source).diagnostics.filter(each => severities.includes(each.severity)).map(each => `line ${each.line + 1}: ${each.message}`);

describe('examples', () => {
  const examples = allExamples();

  it.each(examples.filter(example => example.section !== 'house'))('$slug compiles with no errors or warnings', example => {
    expect(problems(example.source, ['error', 'warn'])).toEqual([]);
  });

  it.each(houseExamples())('$slug compiles with no errors', example => {
    expect(problems(example.source, ['error'])).toEqual([]);
  });

  const shownPlans = [...examples.map(example => ({ name: example.slug, source: example.source })), { name: 'HERO_PLAN', source: HERO_PLAN }, { name: 'FAULTY_PLAN', source: FAULTY_PLAN }, { name: 'WALL_PLAN', source: WALL_PLAN }];
  it.each(shownPlans)('$name starts its attribute lines with a dot', ({ source }) => {
    expect(markAttributes(source)).toBe(source);
  });

  // A keyword or attribute added to the grammar needs an example: write it in a file under examples/.
  it('write every keyword and attribute of the grammar', () => {
    expect(uncovered(examples)).toEqual([]);
  });

  it('open in the playground as written', () => {
    for (const example of examples) {
      const href = playgroundHref(example.source);
      const start = `${PLAYGROUND_PATH}${SHARE_PREFIX}`;
      expect(href.startsWith(start)).toBe(true);
      expect(decodeSource(href.slice(start.length))).toBe(example.source);
    }
  });
});

describe('docs site', () => {
  const noAssets: AssetLinks = () => ({ scripts: [], styles: [] });
  const pages = sitePages(noAssets);

  // The playground is its own page, built by Vite; the icon is inline.
  const elsewhere = (url: string): boolean => url.startsWith('https://') || url.startsWith('data:') || url.startsWith(PLAYGROUND_PATH);

  it('links only to pages and anchors that exist', () => {
    const broken: string[] = [];
    for (const [fileName, content] of pages) {
      if (!fileName.endsWith('.html')) continue;
      for (const match of content.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const url = match[1] ?? '';
        if (elsewhere(url)) continue;
        const [path = '', anchor] = url.split('#');
        const target = path === '' ? fileName : path === '/' ? 'index.html' : path.slice(1).replace(/\/$/, '/index.html');
        const found = pages.get(target);
        if (found === undefined || (anchor && !found.includes(`id="${anchor}"`))) broken.push(`${fileName} → ${url}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('shows the whole guide', () => {
    expect(pages.get('docs/index.html')).toContain('<h2 id="statements">');
  });

  it('has the front page and its story', () => {
    expect(pages.get('index.html')).toContain('data-demo');
    expect(pages.get('how-it-works/index.html')).toContain('id="placement"');
  });
});
