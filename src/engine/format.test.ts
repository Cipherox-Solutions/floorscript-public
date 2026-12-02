import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../templates.ts';
import { compile } from './compile.ts';
import { beautify } from './format.ts';

const problems = (source: string): string[] => compile(source).diagnostics.map(each => `${each.severity} ${each.message}`).sort();

describe('beautify', () => {
  it('tidies spacing and indentation and leaves comments where they are', () => {
    const messy = [
      '', 'plot   50ft    40ft   // the land', '', '', '',
      '      # ground floor', '      floor "G"    30ft 20ft',
      '            /* the main room:', '               keep it big */',
      '            space   "Living  room"   fill fill',
      '                     door    s   3ft /* front */ at   2ft      # entry',
      '', '',
    ].join('\n');
    expect(beautify(messy)).toBe([
      'plot 50ft 40ft  // the land', '',
      '  # ground floor', '  floor "G" 30ft 20ft',
      '    /* the main room:', '       keep it big */',
      '    space "Living  room" fill fill',
      '      door s 3ft /* front */ at 2ft  # entry', '',
    ].join('\n'));
  });

  it('keeps a comment that starts after a line and runs on', () => {
    const source = 'plot 50ft 40ft /* starts here\n   and ends here */\n  floor "G" 30ft 20ft\n';
    expect(beautify(source)).toBe('plot 50ft 40ft  /* starts here\n   and ends here */\n  floor "G" 30ft 20ft\n');
    expect(problems(source).filter(each => each.startsWith('error'))).toEqual([]);
  });

  it('keeps a rule\'s bullet one level in, under its subject', () => {
    const source = 'rules "mine"\n  bedroom\n  - next-to bath preferred\n  on upper\n    bath\n        -   open-in kitchen error\n';
    expect(beautify(source)).toBe('rules "mine"\n  bedroom\n    - next-to bath preferred\n  on upper\n    bath\n      - open-in kitchen error\n');
  });

  it('says when a comment is never closed', () => {
    expect(problems('plot 50ft 40ft\n/* oops\n  floor "G" 30ft 20ft\n').join()).toContain('never closed');
  });

  it('changes nothing a plan says, and tidying twice is tidying once', () => {
    const sources = [...TEMPLATES.map(template => template.source), ...readdirSync('examples').map(name => readFileSync(`examples/${name}`, 'utf8'))];
    for (const source of sources) {
      const tidy = beautify(source);
      expect(beautify(tidy)).toBe(tidy);
      expect(problems(tidy)).toEqual(problems(source));
    }
  }, 60_000); // compiles every template and example twice
});
