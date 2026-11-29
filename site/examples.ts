/**
 * The examples the docs site shows: the plans in `examples/`, galleries generated from the catalog, and the
 * playground's templates. Also says which keyword attributes they cover, so a new one cannot go undocumented.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { CATALOG } from '../src/engine/catalog.ts';
import { optionsWritten } from '../src/engine/model.ts';
import { parseSource, type Statement } from '../src/engine/parse.ts';
import { ITEM_KEYWORDS, KEYWORDS, keywordSpec, SITE_KEYWORDS, type KeywordSpec, type PropSpec } from '../src/engine/schema.ts';
import { encodeSource, SHARE_PREFIX } from '../src/engine/share.ts';
import { PLAYGROUND_PATH } from './html.ts';
import { TEMPLATES } from '../src/templates.ts';
import { catalogGalleries } from './galleries.ts';

export type ExampleSection = 'topic' | 'gallery' | 'house';

export interface Example {
  readonly slug: string;
  readonly section: ExampleSection;
  readonly title: string;
  readonly about: string;
  readonly source: string;
}

/** A link that opens the plan in the playground of the same site. */
export const playgroundHref = (source: string): string => `${PLAYGROUND_PATH}${SHARE_PREFIX}${encodeSource(source)}`;

const EXAMPLES_DIRECTORY = new URL('../examples/', import.meta.url);

/** `examples/NN-slug.pac`: the first comment line is the title, the following ones describe it. */
function readExample(fileName: string): Example {
  const source = readFileSync(new URL(fileName, EXAMPLES_DIRECTORY), 'utf8').replace(/\r\n/g, '\n');
  const header: string[] = [];
  for (const line of source.split('\n')) {
    if (!line.startsWith('# ')) break;
    header.push(line.slice(2).trim());
  }
  const [title, ...about] = header;
  if (!title || !about.length) throw new Error(`examples/${fileName} needs a "# Title" line and a "# description" line at the top`);
  const slug = fileName.replace(/^\d+-/, '').replace(/\.pac$/, '');
  return { slug, section: 'topic', title, about: about.join(' '), source };
}

export const writtenExamples = (): Example[] =>
  readdirSync(EXAMPLES_DIRECTORY).filter(name => name.endsWith('.pac')).sort().map(readExample);

export const houseExamples = (): Example[] =>
  TEMPLATES.map(template => ({ slug: `house-${template.id}`, section: 'house', title: template.name, about: template.description, source: template.source }));

export function allExamples(): Example[] {
  const examples = [...writtenExamples(), ...catalogGalleries(), ...houseExamples()];
  const slugs = new Set<string>();
  for (const example of examples) {
    if (slugs.has(example.slug)) throw new Error(`Two examples are called "${example.slug}"`);
    slugs.add(example.slug);
  }
  return examples;
}

// ------------------------------------------------------------------ coverage

const SPACE_SHARED_PROPS: ReadonlySet<PropSpec> = new Set(keywordSpec('space')?.props ?? []);
const ITEMS: ReadonlySet<string> = new Set(ITEM_KEYWORDS);
const SITES: ReadonlySet<string> = new Set(SITE_KEYWORDS);

/**
 * What one attribute is counted as. Attributes shared by a family (every item takes `rotate`, every room
 * takes `at`) need one example for the family; a keyword's own attributes need one for that keyword.
 */
export function attributeKey(spec: KeywordSpec, prop: PropSpec): string {
  if (ITEMS.has(spec.name)) {
    const mount = CATALOG.find(entry => entry.keyword === spec.name)?.mount;
    return prop.name === 'style' ? `${spec.name}.style` : `${mount}-item.${prop.name}`;
  }
  if (SITES.has(spec.name) && !ITEMS.has(spec.name)) return `site-feature.${prop.name}`;
  if (SPACE_SHARED_PROPS.has(prop)) return `space.${prop.name}`;
  return `${spec.name}.${prop.name}`;
}

export interface Use {
  readonly example: Example;
  /** Zero-based line in the example's source. */
  readonly line: number;
}

export interface Coverage {
  /** Keyword name → where it is written. */
  readonly keywords: ReadonlyMap<string, readonly Use[]>;
  /** `attributeKey` → where it is written. */
  readonly attributes: ReadonlyMap<string, readonly Use[]>;
}

export function coverageOf(examples: readonly Example[]): Coverage {
  const keywords = new Map<string, Use[]>(), attributes = new Map<string, Use[]>();
  const record = (map: Map<string, Use[]>, key: string, use: Use): void => {
    const uses = map.get(key) ?? [];
    // One place per example is enough to point a reader at.
    if (!uses.some(each => each.example === use.example)) uses.push(use);
    map.set(key, uses);
  };
  for (const example of examples) {
    const units = /^\s*units\s+m\b/m.test(example.source) ? 'm' : 'ft';
    const visit = (statement: Statement): void => {
      const spec = keywordSpec(statement.keyword);
      if (!spec) return;
      record(keywords, spec.name, { example, line: statement.line });
      for (const [name, written] of optionsWritten(statement, spec, units)) {
        const prop = spec.props.find(each => each.name === name);
        if (prop && !prop.ofValue) record(attributes, attributeKey(spec, prop), { example, line: written.key.line });
      }
      // A child line that is an option of this statement was read above.
      for (const child of statement.children) {
        if (!spec.props.some(prop => prop.name === child.keyword || prop.aliases?.includes(child.keyword))) visit(child);
      }
    };
    parseSource(example.source).statements.forEach(visit);
  }
  return { keywords, attributes };
}

/** Every keyword and attribute of the grammar that no example writes. */
export function uncovered(examples: readonly Example[]): string[] {
  const coverage = coverageOf(examples);
  const missing = new Set<string>();
  for (const spec of KEYWORDS) {
    if (!coverage.keywords.has(spec.name)) missing.add(spec.name);
    for (const prop of spec.props) {
      if (!prop.ofValue && !coverage.attributes.has(attributeKey(spec, prop))) missing.add(attributeKey(spec, prop));
    }
  }
  return [...missing].sort();
}
