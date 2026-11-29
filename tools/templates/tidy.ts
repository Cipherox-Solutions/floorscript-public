// Clears spacing tips from a plan by trying other places for the items they name, keeping a change only when
// the plan gets better (fewer errors, then warnings, then tips). Run by compose.py; also by hand:
//
//   node tools/templates/tidy.ts plan.pac            # rewrites the file
//   node tools/templates/tidy.ts --templates         # every template in src/templates.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { compile } from '../../src/engine/compile.ts';

/** Things a room does without, if nowhere suits them. */
const DISPENSABLE = new Set(['plant', 'shelving', 'sidetable', 'floorlamp', 'beanbag', 'nightstand', 'bookshelf', 'planterbox']);
/** Walked all round: never pushed against a wall to hide a tip (a wall side is not checked). */
const FREE_STANDING = new Set(['table', 'island', 'pooltable', 'pingpong']);
const PLACES = ['against n', 'against e', 'against s', 'against w', 'against nw', 'against ne', 'against sw', 'against se', 'against wn', 'against en', 'against ws', 'against es', 'center', 'center rotate 90'];
/** Smaller kinds to try for things that do not fit at their size. */
const SMALLER: Readonly<Record<string, readonly string[]>> = { table: ['table 4seater'], bed: ['bed full'], sofa: ['sofa 2seater'], wardrobe: ['wardrobe 4ft 2ft'], shelving: ['shelving 3ft 1ft'], island: ['island 4ft 2ft'], vanity: ['vanity 2ft 1ft6in'], shower: ['shower 2ft6in 2ft6in'] };

const score = (source: string): number => compile(source).diagnostics
  .filter(d => !d.message.startsWith('Structure:'))
  .reduce((sum, d) => sum + (d.severity === 'error' ? 10_000 : d.severity === 'warn' ? 100 : 1), 0);

/** Every way the item line could be written instead. */
function alternatives(line: string): (string | null)[] {
  const match = /^(\s*)(\S+)(.*)$/.exec(line);
  if (!match) return [];
  const [, indent = '', keyword = '', rest = ''] = match;
  // Its kind and size, apart from where it stands.
  const words = rest.trim().split(/\s+/).filter(Boolean);
  const stop = words.findIndex(word => ['against', 'at', 'center', 'rotate', 'align', 'gap', 'count'].includes(word));
  const kind = (stop < 0 ? words : words.slice(0, stop)).join(' ');
  const keep = /\b(style|color)\s+\S+/g.exec(rest)?.[0];
  const bodies = [[keyword, kind].filter(Boolean).join(' '), ...(SMALLER[keyword] ?? [])];
  // A free-standing piece may turn, shrink or shift a little, but stays out in the room.
  const at = /at\s+(\S+)\s+(\S+)/.exec(rest);
  const shifted = at ? [`at ${at[1]} ${at[2]}`, `at ${at[1]} ${at[2]} rotate 90`] : [];
  const places = FREE_STANDING.has(keyword) ? ['center', 'center rotate 90', ...shifted] : PLACES;
  const out: (string | null)[] = bodies.flatMap(body => places.map(place => `${indent}${body}${keep && !body.includes(keep) ? ` ${keep}` : ''} ${place}`));
  if (DISPENSABLE.has(keyword)) out.push(null);
  return out;
}

export function tidy(source: string): string {
  let text = source, best = score(text);
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    const tips = compile(text).diagnostics.filter(d => d.severity === 'info').map(d => d.line);
    // From the bottom up, so removing a line leaves the earlier line numbers true.
    for (const line of [...new Set(tips)].sort((a, b) => b - a)) {
      const lines = text.split('\n'), current = lines[line];
      if (current === undefined) continue;
      for (const alternative of alternatives(current)) {
        const next = [...lines];
        if (alternative === null) next.splice(line, 1); else next[line] = alternative;
        const candidate = next.join('\n'), value = score(candidate);
        if (value < best) { best = value; text = candidate; changed = true; if (alternative === null) break; lines[line] = alternative; }
      }
    }
    if (!changed) break;
  }
  return text;
}

const target = process.argv[2];
if (target === '--templates') {
  const path = new URL('../../src/templates.ts', import.meta.url);
  let file = readFileSync(path, 'utf-8');
  const { TEMPLATES } = await import('../../src/templates.ts');
  for (const template of TEMPLATES) {
    const tips = (source: string): number => compile(source).diagnostics.filter(d => d.severity === 'info').length;
    const better = tidy(template.source);
    if (better === template.source) continue;
    if (!file.includes(template.source)) throw new Error(`${template.id}: its source is not in templates.ts as written`);
    file = file.replace(template.source, () => better);
    console.log(`${template.id}: ${tips(template.source)} -> ${tips(better)} tips`);
  }
  writeFileSync(path, file);
} else if (target) {
  writeFileSync(target, tidy(readFileSync(target, 'utf-8')));
}
