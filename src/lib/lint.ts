import { compile, type Compiled } from '../engine/compile.ts';
import { beautify } from '../engine/format.ts';
import type { Severity } from '../engine/model.ts';
import type { DiagnosticCode } from '../engine/rules.ts';

/** `compiler`: the plan is wrong or doubtful. `format`: the text is not in its Beautified form. */
export type LintRule = 'compiler' | 'format';

export interface LintProblem {
  readonly rule: LintRule;
  readonly severity: Severity;
  /** 1-based, as editors and CI annotations count. */
  readonly line: number;
  readonly message: string;
  /** A design rule's name (`item-overlap`…), on compiler problems that come from one. */
  readonly code?: DiagnosticCode;
}

export interface LintResult {
  readonly compiled: Compiled;
  readonly problems: readonly LintProblem[];
  readonly errors: number;
  readonly warnings: number;
}

export interface LintOptions {
  /** Also report a plan whose text differs from `beautify(text)`. Default true. */
  readonly format?: boolean;
}

/** Everything the compiler reports, plus the first line Beautify would change. */
export function lint(source: string, options: LintOptions = {}): LintResult {
  const compiled = compile(source);
  const problems: LintProblem[] = compiled.diagnostics.map(diagnostic => ({ rule: 'compiler', severity: diagnostic.severity, line: diagnostic.line + 1, message: diagnostic.message, ...(diagnostic.code ? { code: diagnostic.code } : {}) }));
  if (options.format ?? true) {
    const formatted = beautify(source);
    if (formatted !== source) {
      const before = source.split('\n'), after = formatted.split('\n');
      const index = before.findIndex((text, at) => text !== after[at]);
      const line = (index < 0 ? Math.min(before.length, after.length) : index) + 1;
      problems.push({ rule: 'format', severity: 'warn', line, message: 'Not formatted: `floorscript fmt` (or Beautify in the playground) rewrites this line.' });
    }
  }
  problems.sort((a, b) => a.line - b.line);
  return {
    compiled,
    problems,
    errors: problems.filter(problem => problem.severity === 'error').length,
    warnings: problems.filter(problem => problem.severity === 'warn').length,
  };
}
