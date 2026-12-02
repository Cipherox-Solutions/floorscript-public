/**
 * A plan file holds its plan and its rules; the editor shows them apart (Code, Rules). The rules always go at
 * the end of the file, after one blank line, so the plan's lines are the same in the file and in the Code tab,
 * and a rules line is its Rules-tab line plus `rulesOffset`.
 */
import { parseSource, type Statement } from './parse.ts';

const endOf = (statement: Statement): number => Math.max(statement.lastLine, ...statement.children.map(endOf));

/** The plan without its top-level `rules` blocks, and those blocks, in order, a blank line between them. */
export function splitRules(source: string): { plan: string; rules: string } {
  const blocks = parseSource(source).statements.filter(statement => statement.keyword === 'rules').map(statement => [statement.line, endOf(statement)] as const);
  if (!blocks.length) return { plan: source, rules: '' };
  const lines = source.replace(/\r/g, '').split('\n');
  const inRules = (index: number): boolean => blocks.some(([from, to]) => index >= from && index <= to);
  const plan = lines.filter((_line, index) => !inRules(index)).join('\n').trimEnd();
  const rules = blocks.map(([from, to]) => lines.slice(from, to + 1).join('\n').trimEnd()).join('\n\n');
  return { plan: plan ? `${plan}\n` : '', rules: `${rules}\n` };
}

/** The file: the plan, a blank line, the rules. With no rules it is the plan as written. */
export function joinRules(plan: string, rules: string): string {
  if (!rules.trim()) return plan;
  const body = plan.trimEnd();
  return body ? `${body}\n\n${rules.trimEnd()}\n` : `${rules.trimEnd()}\n`;
}

/** The file line where the Rules tab's first line sits. */
export function rulesOffset(plan: string): number {
  const body = plan.trimEnd();
  return body ? body.split('\n').length + 1 : 0;
}
