/** Every page of the product site, by file name: the front page, how it works, the docs and the examples. */
import { exampleFiles } from './examplePages.ts';
import { allExamples, coverageOf } from './examples.ts';
import { guidePage } from './guide.ts';
import { howItWorksFiles } from './howItWorks.ts';
import { PLAYGROUND_PATH, readingPage, type AssetLinks } from './html.ts';
import { landingFiles } from './landing.ts';
import { referencePage } from './reference.ts';

/** What the server answers for an address that is not there. */
const notFoundPage = (assets: AssetLinks): string => readingPage(assets, {
  title: 'Not found', section: 'home', sheet: 'A-404', heading: 'This room is not on the plan.',
  description: 'The page does not exist.', intro: 'Nothing is at this address.',
  actions: `<a class="button primary" href="/">Front page</a><a class="button" href="${PLAYGROUND_PATH}">Playground</a>`,
  article: '<p>Looking for a keyword? Try the <a href="/docs/reference/">reference</a> or the <a href="/examples/">examples</a>.</p>',
});

export function sitePages(assets: AssetLinks): Map<string, string> {
  const examples = allExamples();
  const coverage = coverageOf(examples);
  return new Map([
    ...landingFiles(assets, examples),
    ['404.html', notFoundPage(assets)],
    ...howItWorksFiles(assets),
    ['docs/index.html', guidePage(assets)],
    ['docs/reference/index.html', referencePage(assets, coverage)],
    ...exampleFiles(assets, examples),
  ]);
}
