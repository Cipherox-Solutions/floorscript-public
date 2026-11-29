// floorscript render <plan.pac> [--sheet floor|furniture|…|elevation] [--out plan.svg]
// Prints problems to stderr and exits 1 when the plan has errors.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { compile } from '../src/engine/compile.ts';
import { SHEETS } from '../src/engine/sheets.ts';
import { renderStandalone } from '../src/render/svg.ts';
import { renderElevationsStandalone } from '../src/render/elevation.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { sheet: { type: 'string', default: 'presentation' }, out: { type: 'string' } } });
const file = positionals[0];
if (!file) throw new Error('usage: floorscript render <plan.fs> [--sheet <id>] [--out <file.svg>]');
const sheet = SHEETS.find(candidate => candidate.id === values.sheet);
if (!sheet && values.sheet !== 'elevation') throw new Error(`Unknown sheet "${values.sheet}". Sheets: ${SHEETS.map(s => s.id).join(', ')}, elevation`);

const compiled = compile(readFileSync(file, 'utf8'));
for (const diagnostic of compiled.diagnostics) process.stderr.write(`${file}:${diagnostic.line + 1}: ${diagnostic.severity}: ${diagnostic.message}\n`);
const svg = sheet ? renderStandalone(compiled, new Set(sheet.layers)) : renderElevationsStandalone(compiled);
if (values.out) writeFileSync(values.out, svg); else process.stdout.write(svg);
process.exitCode = compiled.diagnostics.some(d => d.severity === 'error') ? 1 : 0;
