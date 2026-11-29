# floorscript

House plans as text. This package is the Floorscript compiler with its tools: a linter, a formatter, exporters (SVG, PDF, PNG, DXF, JSON), the `floorscript` command and a `<floor-plan>` web component.

```
plot 60ft 50ft
  . setback 5ft
  floor "Ground" 40ft 32ft
    space "Living" 27ft 14ft
      window n 8ft
      door s 3ft
    space "Kitchen" 13ft 14ft
      open s
    space "Bed" 14ft fill
      furniture
        bed queen against w
```

The language: [floorscript.cipherox.com/docs](https://floorscript.cipherox.com/docs/). Try it: [the playground](https://floorscript.cipherox.com/play/).

## Command

```
npm i -g floorscript

floorscript lint plans/                      # every problem; exit 1 on an error (--strict: on a warning too)
floorscript lint plans/ --format github      # CI annotations; --format json for a report
floorscript fmt plans/                       # Beautify in place; --check only reports
floorscript export house.pac --to pdf --paper a3 --sheet furniture
floorscript export house.pac --out house.dxf # CAD: walls, rooms, openings, furniture, labels on their own layers, in feet
floorscript sheets                           # the drawing sets: floor, furniture, electrical, plumbing, presentation, elevation…
```

`export` takes `--to svg|pdf|png|json|dxf` (default: the `--out` extension, else SVG) and refuses a plan with errors unless `--force`.

## Library

```js
import { compile, lint, beautify, toSvg, toJson, toDxf } from 'floorscript';
import { svgToPdf, svgToPng } from 'floorscript/node';   // Node only

const result = lint(source);              // { problems: [{ rule, severity, line, message }], errors, warnings, compiled }
const svg = toSvg(result.compiled, 'furniture');
const pdf = await svgToPdf(svg, 'a4');    // Uint8Array
```

`compile`, `lint`, `beautify` and the exporters use no DOM: they run in Node, Deno, workers and browsers.

## On a web page

```html
<script src="https://cdn.jsdelivr.net/npm/floorscript/dist/embed.global.js"></script>

<floor-plan src="house.pac" sheet="furniture"></floor-plan>

<floor-plan>
  plot 40ft 30ft
    floor "Studio" 30ft 20ft
      space "Room" fill fill
</floor-plan>
```

With a bundler: `import 'floorscript/embed'`. The element fires `floorplan-render` with `{ problems }` after each drawing; set `element.source = text` to redraw. It imports safely during server-side rendering and is defined only in the browser.

## License

Apache-2.0. The PDF fonts are IBM Plex Sans (SIL Open Font License), in `dist/fonts`.
