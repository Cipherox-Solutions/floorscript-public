// Builds the publishable `floorscript` package into packages/floorscript/dist: the library (ESM), floorscript/node,
// the <floor-plan> element (ESM and one-file global), the CLI, type declarations and the PDF fonts.
// Run: node cli/build-package.ts   then: cd packages/floorscript && npm pack (or npm publish)
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const packageDir = join(root, 'packages/floorscript');
const dist = join(packageDir, 'dist');
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
const external = [...Object.keys(manifest.dependencies), /^node:/];

rmSync(dist, { recursive: true, force: true });

await build({
  configFile: false, root, logLevel: 'warn',
  build: {
    outDir: dist, emptyOutDir: false, minify: false, target: 'es2023',
    lib: {
      formats: ['es'],
      entry: { index: 'src/lib/index.ts', node: 'src/lib/node.ts', embed: 'src/lib/embed.ts', cli: 'cli/floorscript.ts' },
      fileName: (_format, name) => `${name}.js`,
    },
    rollupOptions: { external },
  },
});

// One <script src> for pages without a bundler: defines <floor-plan>, exposes window.Floorscript.
await build({
  configFile: false, root, logLevel: 'warn',
  build: {
    outDir: dist, emptyOutDir: false, target: 'es2022',
    lib: { formats: ['iife'], entry: 'src/lib/embed.ts', name: 'Floorscript', fileName: () => 'embed.global.js' },
  },
});

execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(packageDir, 'tsconfig.json')], { stdio: 'inherit' });
// The sources import with .ts; published declarations must name the .js files beside them.
const declarations = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? declarations(path) : path.endsWith('.d.ts') ? [path] : [];
});
for (const file of declarations(join(dist, 'types'))) writeFileSync(file, readFileSync(file, 'utf8').replace(/(from\s+'\.{1,2}\/[^']+)\.ts'/g, "$1.js'"));

const fonts = join(dist, 'fonts');
mkdirSync(fonts);
const require = createRequire(import.meta.url);
for (const file of ['ibm-plex-sans-latin-400-normal.woff', 'ibm-plex-sans-latin-600-normal.woff', 'ibm-plex-sans-latin-400-italic.woff']) {
  copyFileSync(require.resolve(`@fontsource/ibm-plex-sans/files/${file}`), join(fonts, file));
}
copyFileSync(require.resolve('@fontsource/ibm-plex-sans/LICENSE'), join(fonts, 'LICENSE-IBM-Plex.txt'));
for (const file of ['LICENSE', 'NOTICE']) copyFileSync(join(root, file), join(packageDir, file));

const cli = join(dist, 'cli.js');
const body = readFileSync(cli, 'utf8');
if (!body.startsWith('#!')) writeFileSync(cli, `#!/usr/bin/env node\n${body}`);
chmodSync(cli, 0o755);
process.stdout.write(`built ${dist}\n`);
