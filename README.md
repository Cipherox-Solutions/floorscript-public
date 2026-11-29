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
npm run dev        # site on http://localhost:5173, playground on /play/
npm run check      # strict typecheck + tests + docs drift check
npm run build      # static site in dist/: product pages, docs, examples, playground
```

Or in a container: `docker compose up` (source mounted, hot reload).

CLI:

```
node cli/render.ts house.pac --sheet floor --out house.svg
```

Exits 1 when the plan has errors; problems go to stderr as `file:line: severity: message`.

## Site

The public site (`floorscript.cipherox.com`) is built from this repository, so it cannot drift from the language:

| address | made from |
|---|---|
| `/`, `/how-it-works/` | `site/`: live demos that run the engine, drawings rendered at build |
| `/docs/` | `docs/language.md` |
| `/docs/reference/` | `src/engine/schema.ts` and the catalog |
| `/examples/` | `examples/*.pac`, galleries written from the catalog, the playground templates |
| `/play/` | the playground |

A new keyword or attribute fails `npm test` until an example writes it: add `examples/NN-name.pac` (first comment line: title; the next: description).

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
cli/           render (SVG) and docs (reference generator)
site/          the public site around the playground
examples/      the plans the site shows
play/          the playground page
docs/          language.md (concepts), reference.md (generated)
```

The schema (`src/engine/schema.ts`) is the one grammar: the compiler, autocomplete, hover, the help dialog and `docs/reference.md` all read it.

See [docs/language.md](docs/language.md) and [ROADMAP.md](ROADMAP.md).

## Licence

[Apache-2.0](LICENSE). Copyright 2026 Cipherox (Pvt) Ltd ([NOTICE](NOTICE)).
