#!/usr/bin/env node
// The floorscript command: lint, fmt and export plans. `floorscript help` lists the commands.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import manifest from '../packages/floorscript/package.json' with { type: 'json' };
import { beautify, compile, lint, SHEET_NAMES, SHEETS, toDxf, toJson, toSvg, type LintProblem } from '../src/lib/index.ts';
import { PAPER_SIZES, svgToPdf, svgToPng, type Paper } from '../src/lib/node.ts';

const HELP = `floorscript ${manifest.version}: house plans as text

  floorscript lint <files|dirs…> [--format text|json|github] [--strict] [--no-style]
      Report every problem in the plans. Exit 1 on an error (on a warning too with --strict).
      --no-style skips the "not formatted" check.
  floorscript fmt <files|dirs…> [--check]
      Beautify the plans in place: dots on attribute lines, two-space indents, comments kept.
      --check changes nothing and exits 1 when a file would change.
  floorscript export <plan.pac> [--to svg|pdf|png|json|dxf] [--sheet <name>] [--out <file>|-]
      Draw the plan. --to defaults to the --out extension, else svg. --out - writes to stdout.
      --sheet: ${SHEET_NAMES.join(', ')} (default presentation).
      --paper fit|${Object.keys(PAPER_SIZES).filter(size => size !== 'fit').join('|')} (pdf; fit = 1/4" to the foot).  --scale <n> (png, default 2).
      --force writes the drawing even when the plan has errors.
  floorscript sheets
      List the sheets with what each shows.
`;

const FORMATS = ['svg', 'pdf', 'png', 'json', 'dxf'] as const;
type Format = (typeof FORMATS)[number];

class UsageError extends Error {}

/** Files named, and every .pac under the directories named. */
function plansIn(paths: readonly string[]): string[] {
  if (!paths.length) throw new UsageError('Name at least one .pac file or directory.');
  return paths.flatMap(path => {
    if (!statSync(path).isDirectory()) return [path];
    return readdirSync(path, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.pac')).sort().map(name => join(path, name));
  });
}

function printProblems(file: string, problems: readonly LintProblem[], style: string): void {
  for (const problem of problems) {
    if (style === 'github') {
      const level = problem.severity === 'error' ? 'error' : problem.severity === 'warn' ? 'warning' : 'notice';
      process.stdout.write(`::${level} file=${file},line=${problem.line},title=floorscript ${problem.rule}::${problem.message.replaceAll('\n', ' ')}\n`);
    } else process.stderr.write(`${file}:${problem.line}: ${problem.severity}: ${problem.message}\n`);
  }
}

function runLint(args: readonly string[]): number {
  const { values, positionals } = parseArgs({ args: [...args], allowPositionals: true, options: { format: { type: 'string', default: 'text' }, strict: { type: 'boolean', default: false }, 'no-style': { type: 'boolean', default: false } } });
  if (!['text', 'json', 'github'].includes(values.format)) throw new UsageError(`--format is text, json or github, not "${values.format}".`);
  let errors = 0, warnings = 0;
  const report: { file: string; problems: readonly LintProblem[] }[] = [];
  for (const file of plansIn(positionals)) {
    const result = lint(readFileSync(file, 'utf8'), { format: !values['no-style'] });
    errors += result.errors;
    warnings += result.warnings;
    if (values.format === 'json') report.push({ file, problems: result.problems });
    else printProblems(file, result.problems, values.format);
  }
  if (values.format === 'json') process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else process.stderr.write(`${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}\n`);
  return errors > 0 || (values.strict && warnings > 0) ? 1 : 0;
}

function runFmt(args: readonly string[]): number {
  const { values, positionals } = parseArgs({ args: [...args], allowPositionals: true, options: { check: { type: 'boolean', default: false } } });
  let changed = 0;
  for (const file of plansIn(positionals)) {
    const source = readFileSync(file, 'utf8');
    const formatted = beautify(source);
    if (formatted === source) continue;
    changed++;
    if (values.check) process.stderr.write(`${file}: not formatted\n`);
    else { writeFileSync(file, formatted); process.stderr.write(`${file}: formatted\n`); }
  }
  return values.check && changed > 0 ? 1 : 0;
}

async function runExport(args: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...args], allowPositionals: true,
    options: { to: { type: 'string' }, sheet: { type: 'string', default: 'presentation' }, out: { type: 'string' }, paper: { type: 'string', default: 'fit' }, scale: { type: 'string', default: '2' }, force: { type: 'boolean', default: false } },
  });
  const file = positionals[0];
  if (!file || positionals.length > 1) throw new UsageError('Export one plan: floorscript export <plan.pac> [--to …].');
  const named = values.to ?? (values.out && values.out !== '-' ? extname(values.out).slice(1).toLowerCase() : 'svg');
  if (!FORMATS.includes(named as Format)) throw new UsageError(`--to is one of ${FORMATS.join(', ')}, not "${named}".`);
  const format = named as Format;
  if (!(values.paper in PAPER_SIZES)) throw new UsageError(`--paper is one of ${Object.keys(PAPER_SIZES).join(', ')}.`);
  const scale = Number(values.scale);
  if (!(scale > 0)) throw new UsageError('--scale is a number above 0.');
  if (!SHEET_NAMES.includes(values.sheet)) throw new UsageError(`--sheet is one of ${SHEET_NAMES.join(', ')}.`);

  const compiled = compile(readFileSync(file, 'utf8'));
  printProblems(file, compiled.diagnostics.map(d => ({ rule: 'compiler', severity: d.severity, line: d.line + 1, message: d.message })), 'text');
  const failed = compiled.diagnostics.some(d => d.severity === 'error');
  if (failed && !values.force) { process.stderr.write(`${file}: not exported, the plan has errors (--force draws it anyway)\n`); return 1; }

  const output: string | Uint8Array = format === 'json' ? `${JSON.stringify(toJson(compiled), null, 2)}\n`
    : format === 'dxf' ? toDxf(compiled)
      : format === 'pdf' ? await svgToPdf(toSvg(compiled, values.sheet), values.paper as Paper)
        : format === 'png' ? svgToPng(toSvg(compiled, values.sheet), scale)
          : toSvg(compiled, values.sheet);
  const target = values.out ?? `${basename(file, extname(file))}${values.sheet === 'presentation' || format === 'json' || format === 'dxf' ? '' : `-${values.sheet}`}.${format}`;
  if (target === '-') process.stdout.write(output);
  else { writeFileSync(target, output); process.stderr.write(`${file} → ${target}\n`); }
  return failed ? 1 : 0;
}

async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  switch (command) {
    case 'lint': return runLint(rest);
    case 'fmt': return runFmt(rest);
    case 'export': return runExport(rest);
    case 'sheets':
      for (const sheet of SHEETS) process.stdout.write(`${sheet.id.padEnd(14)} ${sheet.doc}\n`);
      process.stdout.write(`${'elevation'.padEnd(14)} The four elevations, south, east, north and west.\n`);
      return 0;
    case '--version': case '-v': process.stdout.write(`${manifest.version}\n`); return 0;
    case undefined: case 'help': case '--help': case '-h': process.stdout.write(HELP); return 0;
    default: throw new UsageError(`Unknown command "${command}".`);
  }
}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }, (error: unknown) => {
  if (!(error instanceof UsageError)) throw error;
  process.stderr.write(`floorscript: ${error.message}\nRun "floorscript help" for the commands.\n`);
  process.exitCode = 2;
});
