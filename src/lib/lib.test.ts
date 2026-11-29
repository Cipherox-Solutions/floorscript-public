import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compile, lint, SHEET_NAMES, toDxf, toJson, toSvg } from './index.ts';
import { svgToPdf, svgToPng } from './node.ts';

const ROOT = new URL('../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, ROOT), 'utf8');
const EXAMPLES = readdirSync(new URL('examples/', ROOT)).filter(name => name.endsWith('.pac')).sort();
const RICH = ['01-first-house.pac', '26-kitchen.pac', '11-stairs.pac'];
const SMALL = 'plot 40ft 30ft\n  floor "G" 30ft 20ft\n    space "A" 14ft fill\n      . kind bath\n';

describe('the library', () => {
  it('lints: compiler problems and the first line Beautify would change, 1-based', () => {
    const result = lint('plot 40ft 30ft\n  floor "G" 30ft 20ft\n    space "A" 14ft fill\n      kind bath\n');
    expect(result.problems.filter(problem => problem.rule === 'format').map(problem => problem.line)).toEqual([4]);
    expect(result.problems.some(problem => problem.rule === 'compiler' && problem.line === 4)).toBe(true);
    expect(lint(SMALL).problems.filter(problem => problem.rule === 'format')).toEqual([]);
    expect(lint('plot 40ft').errors).toBeGreaterThan(0);
  });
  it('exports JSON with floors, rooms in feet and 1-based lines', () => {
    const plan = toJson(compile(SMALL));
    expect(plan).toMatchObject({ format: 'floorscript-plan', version: 1, units: 'ft' });
    expect(plan.floors[0]?.spaces[0]).toMatchObject({ name: 'A', type: 'room', kind: 'bath', line: 3 });
    expect(JSON.parse(JSON.stringify(plan))).toEqual(plan);
  });
  it('exports DXF in feet with one layer per kind of line', () => {
    const dxf = toDxf(compile(read('examples/01-first-house.pac')));
    expect(dxf).toMatch(/\$INSUNITS\s+70\s+2\s/);
    for (const layer of ['WALLS', 'ROOMS', 'OPENINGS', 'FURNITURE', 'LABELS']) expect(dxf).toContain(`\n${layer}\n`);
  });
  it('draws every sheet of the richer examples as PDF, and every example as PDF and PNG', async () => {
    for (const name of RICH) {
      const compiled = compile(read(`examples/${name}`));
      for (const sheet of SHEET_NAMES) expect((await svgToPdf(toSvg(compiled, sheet))).length, `${name} ${sheet}`).toBeGreaterThan(1000);
    }
    for (const name of EXAMPLES) {
      const svg = toSvg(compile(read(`examples/${name}`)));
      expect((await svgToPdf(svg, 'a4')).subarray(0, 5).toString(), name).toBe('%PDF-');
      expect(Buffer.from(svgToPng(svg, 0.5).subarray(1, 4)).toString(), name).toBe('PNG');
    }
  }, 120_000);
  it('escapes names in the drawing', () => {
    const svg = toSvg(compile('plot 40ft 30ft\n  floor "<img src=x onerror=alert(1)>" 30ft 20ft\n    space "<script>x</script>" fill fill\n'));
    expect(svg).not.toMatch(/<img|<script/);
  });
  it('rejects an unknown sheet by name', () => {
    expect(() => toSvg(compile(SMALL), 'nope')).toThrow(/Unknown sheet "nope"/);
  });
});

describe('the floorscript command', { timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'floorscript-'));
  const run = (...args: string[]) => spawnSync(process.execPath, [new URL('cli/floorscript.ts', ROOT).pathname.replace(/^\/(\w:)/, '$1'), ...args], { encoding: 'utf8', cwd: dir });
  const file = (name: string, text: string): string => { const path = join(dir, name); writeFileSync(path, text); return path; };

  it('lint exits 1 on an error, and on a warning only with --strict', () => {
    expect(run('lint', file('bad.pac', 'plot 40ft\n')).status).toBe(1);
    const unformatted = file('loose.pac', SMALL.replace('. kind', 'kind'));
    expect(run('lint', '--no-style', file('ok.pac', SMALL)).status).toBe(0);
    expect(run('lint', unformatted).status).toBe(0);
    expect(run('lint', '--strict', unformatted).status).toBe(1);
    expect(JSON.parse(run('lint', '--format', 'json', unformatted).stdout)[0].problems.length).toBeGreaterThan(0);
    expect(run('lint', '--format', 'github', unformatted).stdout).toMatch(/^::warning file=.*,line=4,/m);
  });
  it('fmt --check exits 1 and changes nothing; fmt rewrites the file', () => {
    const path = file('fmt.pac', SMALL.replace('. kind', 'kind'));
    expect(run('fmt', '--check', path).status).toBe(1);
    expect(readFileSync(path, 'utf8')).toContain('      kind bath');
    expect(run('fmt', path).status).toBe(0);
    expect(readFileSync(path, 'utf8')).toBe(SMALL);
  });
  it('export refuses a plan with errors unless --force, and picks the format from --out', () => {
    expect(run('export', file('broken.pac', 'plot 40ft 30ft\n  floor "G" 30ft 20ft\n    space "A" fill fill\n      door q\n'), '--out', 'x.svg').status).toBe(1);
    const ok = file('house.pac', SMALL);
    for (const format of ['svg', 'json', 'dxf']) {
      expect(run('export', ok, '--out', `house.${format}`).status, format).toBe(0);
      expect(readFileSync(join(dir, `house.${format}`), 'utf8').length).toBeGreaterThan(100);
    }
  });
  it('exits 2 on a wrong command or flag', () => {
    expect(run('draw').status).toBe(2);
    expect(run('export', file('s.pac', SMALL), '--to', 'bmp').status).toBe(2);
  });
});

describe('versions', () => {
  it('match across the site, the npm package and the desktop app', () => {
    const site = JSON.parse(read('package.json')) as { version: string; dependencies: Record<string, string> };
    const published = JSON.parse(read('packages/floorscript/package.json')) as { version: string; dependencies: Record<string, string> };
    expect(published.version).toBe(site.version);
    for (const [name, version] of Object.entries(published.dependencies)) expect(site.dependencies[name], name).toBe(version);
    expect(read('desktop/src-tauri/Cargo.toml')).toContain(`\nversion = "${site.version}"\n`);
    expect((JSON.parse(read('desktop/src-tauri/tauri.conf.json')) as { version: string }).version).toBe(site.version);
  });
});
