# Floorscript

Declare a house in text; get the floor plan in 2D and 3D.

```
plot 60ft 50ft
  . setback 5ft
  columns 12in span 15ft

  floor "Ground" 40ft 32ft
    space "Living" 27ft 14ft
      window n 8ft
      door s 3ft
      furniture
        sofa against w
    space "Kitchen" 13ft 14ft
      open s
    space "Bed" 14ft fill
      furniture
        bed queen against w

  pool 20ft 8ft
```

No coordinates and no grid: spaces fill the floor in order, each going to the first spot where it fits, and what is left shows as open area. Neighbours share walls. In the playground, drag a wall, a door, a sofa or a whole room: the text is rewritten, as one undoable edit, and the open areas follow.

## Run

```
npm ci
npm run dev        # site on http://localhost:5173, playground on /play/, voice demo on /voice/
npm run check      # strict typecheck + tests + docs drift check
npm run build      # static site in dist/: product pages, docs, examples, playground
```

Or in a container: `docker compose up` (source mounted, hot reload).

## The pieces

The language stands on its own; the tools around it are separate, and each can be used without the others.

| piece | what it is | where |
|---|---|---|
| Language | `.pac` files: [docs/language.md](docs/language.md), [docs/reference.md](docs/reference.md) | `src/engine/schema.ts` is the grammar |
| Library | `npm i floorscript`: `compile`, `lint`, `beautify`, `toSvg`, `toJson`, `toDxf`; `floorscript/node` adds PDF and PNG. No DOM: Node, Deno, workers, browsers | `src/lib/`, [packages/floorscript](packages/floorscript/README.md) |
| CLI | `floorscript lint`, `fmt`, `export --to svg\|pdf\|png\|json\|dxf` | `cli/floorscript.ts` |
| Web component | `<floor-plan src="house.pac">` on any page, one `<script>` | `src/lib/embed.ts` |
| Playground | the editor on the web, `/play/` | `src/app/`, `src/editor/`, `src/view3d/` |
| Voice demo | design by talking: paste your own ElevenLabs API key, the call edits the plan and moves the 3D view (local demo, D-0013) | `src/voice/`, `/voice/` |
| Desktop app | the playground as a Windows, macOS and Linux app that opens `.pac` files | `desktop/` (Tauri) |

CLI from this checkout (the npm package installs it as `floorscript`):

```
npm run floorscript -- lint examples                 # every problem; exit 1 on an error
npm run floorscript -- fmt --check examples          # exit 1 when Beautify would change a file
npm run floorscript -- export house.pac --to pdf --sheet furniture --paper a3
npm run floorscript -- export house.pac --out house.dxf
npm run build:package                                # packages/floorscript/dist, ready for npm pack/publish
```

Problems go to stderr as `file:line: severity: message`; `lint --format github` writes CI annotations and `--format json` a report.

Desktop app: `npm run desktop` (window on the dev server) and `npm run build:desktop` (installers in `desktop/src-tauri/target/release/bundle/`) need Rust and, on Linux, WebKitGTK ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)). Build on each OS for its installers. On Linux a double-clicked `.pac` opens in the app (the .deb registers the file type; checked); the Windows installers register `.pac` the same way (not yet checked on a Windows build); on macOS the app opens and the file is then opened with 📂 (Finder's open-file event is not handled yet).

## Site

The public site ([floorscript.cipherox.com](https://floorscript.cipherox.com/)) is its own repository,
`Cipherox-Solutions/floorscript-web`. It is built from a tagged release of this code, so its guide,
reference and examples are made from `docs/`, `src/engine/schema.ts`, the catalog and `examples/*.pac`.
A new keyword or attribute needs an example that writes it: add `examples/NN-name.pac` (first comment line:
title; the next: description), or the site's check fails on the release that adds it.

## Playground

- Mouse first: the code is hidden until **‹/› Code**. The left panel lists the plan's parts; click one to set its options on the right. **＋ Add** opens rooms, furniture and outdoor things that fit the selection.
- 2D: drag walls (rooms and open areas follow), doors/windows, furniture (also into another room; wall things snap to walls), rooms (onto another to swap); **＋ Add**; click a wall for paint, panelling, half walls, paintings, lights.
- 3D: floor picker (all, one alone, up to one), drag furniture, cut-away walls, evening, frame view, GLB download. **Walk** with a minimap; Enter at a stair changes floor.
- Elevations (rendered or evening), sheets and layers, spacing tips, structure checks with rough column loads.
- Code view: syntax colours, autocomplete that knows what may come next, hover docs, problems by line; `Ctrl`+`↑`/`↓` steps numbers.
- Templates: twenty, from a studio to two-floor family houses composed with `tools/templates/compose.py`, which also checks the planning rules.

Plans are saved as `.pac` files (`.plan` still opens).

## Layout

```
src/engine/    compiler: units, parse, schema (the grammar), model, layout, edits, sheets, catalog
src/render/    SVG sheets
src/view3d/    three.js scene, item shapes (models.ts) and GLB export
src/editor/    CodeMirror language, autocomplete, hover, lint
src/app/       playground shell and the interactive plan
src/lib/       the library: lint, exports (SVG, JSON, DXF; PDF and PNG in node.ts), the <floor-plan> element
cli/           floorscript (lint, fmt, export), build-package, docs (reference generator)
packages/      floorscript: the npm package's manifest; its dist is built from src/
desktop/       the desktop app (Tauri): native open/save, .pac file association
examples/      the plans the site shows, one per feature
play/          the playground page
docs/          language.md (concepts), reference.md (generated)
```

The schema (`src/engine/schema.ts`) is the one grammar: the compiler, autocomplete, hover, the help dialog and `docs/reference.md` all read it.

See [docs/language.md](docs/language.md) and [ROADMAP.md](ROADMAP.md).

## Support

Floorscript is free and open source. If it helps you, you can support its development at [cipherox.com/support](https://cipherox.com/support/).

## Licence

[Apache-2.0](LICENSE). Copyright 2026 Cipherox (Pvt) Ltd ([NOTICE](NOTICE)).
