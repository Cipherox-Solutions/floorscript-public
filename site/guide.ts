/** The guide page: `docs/language.md` rendered as it is. */
import { readFileSync } from 'node:fs';
import { Marked, type Tokens } from 'marked';
import { compile } from '../src/engine/compile.ts';
import { playgroundHref } from './examples.ts';
import { codeBlock, escapeHtml, readingPage, type AssetLinks } from './html.ts';

export const slugOf = (heading: string): string => heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const isWholePlan = (code: string): boolean => /^(units|preset|plot)\b/m.test(code) && /^plot\b/m.test(code) && !compile(code).diagnostics.some(each => each.severity === 'error');

export function guidePage(assets: AssetLinks): string {
  const markdown = readFileSync(new URL('../docs/language.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const contents: { href: string; label: string }[] = [];
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth, text }: Tokens.Heading): string {
        // The page's title block carries the top heading.
        if (depth === 1) return '';
        const plain = text.replace(/[`*]/g, '');
        if (depth === 2) contents.push({ href: `#${slugOf(plain)}`, label: plain });
        return `<h${depth} id="${slugOf(plain)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      code({ text, lang }: Tokens.Code): string {
        // Blocks with no language are plans or parts of plans.
        if (lang) return `<pre class="code"><code>${escapeHtml(text)}</code></pre>\n`;
        if (/[├└│]/.test(text) || /^plot {5,}/.test(text)) return `<pre class="code"><code>${escapeHtml(text)}</code></pre>\n`;
        const open = isWholePlan(text) ? `<p class="actions"><a class="button" href="${playgroundHref(text)}">Open in playground</a></p>` : '';
        return `<figure>${codeBlock(text, { night: true })}${open}</figure>\n`;
      },
    },
  });
  // The same links work on GitHub and on the site.
  const body = (marked.parse(markdown, { async: false })).replaceAll('href="reference.md"', 'href="/docs/reference/"');
  return readingPage(assets, {
    title: 'Guide', section: 'guide', sheet: 'A-20 · Guide', heading: 'The language', contents,
    description: 'The Floorscript language: plots, floors, rooms that place themselves, openings, furniture, finishes and roofs.',
    intro: 'Everything the language can say, in the order you would learn it. The <a href="/docs/reference/">reference</a> lists every keyword.',
    article: body,
  });
}
