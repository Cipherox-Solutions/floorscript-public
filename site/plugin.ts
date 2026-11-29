/**
 * The product site around the playground: served by the dev server, written into dist/ at build.
 * Its pages are made from the sources; only their scripts and styles go through Vite's bundler.
 */
import type { Plugin, ViteDevServer } from 'vite';
import type { AssetLinks, ClientEntry } from './html.ts';
import type { sitePages } from './pages.ts';

interface PagesModule { readonly sitePages: typeof sitePages }

const ENTRIES: Readonly<Record<ClientEntry, string>> = { base: 'site/client/base.ts', landing: 'site/client/landing.ts' };

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  html: 'text/html; charset=utf-8', svg: 'image/svg+xml', pac: 'text/plain; charset=utf-8',
};

/** In dev the browser loads the sources; Vite turns their CSS into styles. */
const devAssets: AssetLinks = entry => ({ scripts: [`/${ENTRIES[entry]}`], styles: [] });

async function serve(server: ViteDevServer, path: string): Promise<{ status: number; type: string; body: string; location?: string } | null> {
  const relative = path.slice(1);
  if (!/^($|(docs|examples|how-it-works|drawings)(\/|$))/.test(relative)) return null;
  const pages = ((await server.ssrLoadModule('/site/pages.ts')) as PagesModule).sitePages(devAssets);
  // A directory address without its slash gets one.
  if (relative && !pages.has(relative) && pages.has(`${relative}/index.html`)) return { status: 301, type: 'text/plain', body: '', location: `${path}/` };
  const fileName = relative === '' || relative.endsWith('/') ? `${relative}index.html` : relative;
  const content = pages.get(fileName);
  if (content === undefined) return { status: 404, type: 'text/plain', body: 'Not found' };
  const type = CONTENT_TYPES[fileName.split('.').pop() ?? ''] ?? 'text/plain';
  return { status: 200, type, body: fileName.endsWith('.html') ? await server.transformIndexHtml(path, content) : content };
}

export function productSite(): Plugin {
  return {
    name: 'floorscript-product-site',
    config: () => ({
      appType: 'mpa',
      build: { rolldownOptions: { input: { play: 'play/index.html', ...ENTRIES } } },
    }),
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = decodeURIComponent((request.url ?? '').split(/[?#]/)[0] ?? '');
        serve(server, path).then(result => {
          if (!result) { next(); return; }
          response.writeHead(result.status, { 'content-type': result.type, ...(result.location ? { location: result.location } : {}) }).end(result.body);
        }).catch(next);
      });
    },
    async generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter(output => output.type === 'chunk');
      const assets: AssetLinks = entry => {
        const chunk = chunks.find(each => each.isEntry && each.name === entry);
        if (!chunk) this.error(`The site's "${entry}" bundle was not built`);
        // Its own styles and those of the chunks it imports up front.
        const imported = [chunk, ...chunk.imports.flatMap(name => chunks.filter(each => each.fileName === name))];
        return { scripts: [`/${chunk.fileName}`], styles: imported.flatMap(each => [...(each.viteMetadata?.importedCss ?? [])].map(file => `/${file}`)) };
      };
      // Loaded by Node itself, not bundled into the config: editing the engine must not restart the dev server.
      const { sitePages: build } = (await import(new URL('./pages.ts', import.meta.url).href)) as PagesModule;
      for (const [fileName, source] of build(assets)) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
