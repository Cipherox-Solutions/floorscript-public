import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compile } from './compile.ts';
import { joinRules, rulesOffset, splitRules } from './ruleSource.ts';
import { TEMPLATES } from '../templates.ts';

describe('the plan and its rules, apart', () => {
  it('a file with its rules at the end comes back the same', () => {
    const source = 'plot 50ft 40ft\n  floor "G" 30ft 20ft\n\nrules commercial\n\nrules "mine"\n  bedroom\n    - next-to bath preferred\n';
    const { plan, rules } = splitRules(source);
    expect(plan).toBe('plot 50ft 40ft\n  floor "G" 30ft 20ft\n');
    expect(rules).toBe('rules commercial\n\nrules "mine"\n  bedroom\n    - next-to bath preferred\n');
    expect(joinRules(plan, rules)).toBe(source);
    expect(source.split('\n')[rulesOffset(plan)]).toBe('rules commercial');
  });

  it('rules written in the middle move to the end; the plan is unchanged', () => {
    const source = 'rules feng-shui\nplot 50ft 40ft\n  floor "G" 30ft 20ft\n    space "A" fill fill\n';
    const { plan, rules } = splitRules(source);
    expect(plan).toBe('plot 50ft 40ft\n  floor "G" 30ft 20ft\n    space "A" fill fill\n');
    expect(joinRules(plan, rules)).toBe(`${plan}\nrules feng-shui\n`);
  });

  it('a file with no rules is left as written', () => {
    expect(splitRules('plot 50ft 40ft\n\n\n')).toEqual({ plan: 'plot 50ft 40ft\n\n\n', rules: '' });
    expect(joinRules('plot 50ft 40ft\n\n\n', '  \n')).toBe('plot 50ft 40ft\n\n\n');
  });

  it('every template and example means the same once split and joined', () => {
    const sources = [...TEMPLATES.map(template => template.source), ...readdirSync('examples').map(name => readFileSync(`examples/${name}`, 'utf8'))];
    for (const source of sources) {
      const { plan, rules } = splitRules(source);
      const joined = joinRules(plan, rules);
      const messages = (text: string): string[] => compile(text).diagnostics.map(each => `${each.severity} ${each.code ?? ''} ${each.message}`).sort();
      expect(messages(joined)).toEqual(messages(source));
      expect(splitRules(joined)).toEqual({ plan, rules });
    }
  }, 60_000);
});
