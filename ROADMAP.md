# Roadmap

Floorscript is a **language**, not a platform: a text format for buildings, a compiler, and small tools around it. It comes from Cipherox under [Apache-2.0](LICENSE), with a live demo at [floorscript.cipherox.com](https://floorscript.cipherox.com/).

## Now (0.x, this repository)

- Language: plot (sides + angles, CSS setback, boundary, gates), buildings (construction type, columns, basements), floors (rectangular or following the plot), spaces placed with no grid (room, stair with types, void, balcony), doors/windows/openings/glass, items on furniture/fixtures/electrical layers with presets and full-wall fill, finishes (flooring zones, wall stretches, ceilings, cladding), site features with cars.
- Checks: grammar, fit and overlap, openings, stair geometry, structure rules of thumb (spans, unsupported walls, overhangs).
- Compiler: parse → model → layout → diagnostics, typed (TypeScript strict), pure (no DOM): runs in the browser, in Node and in a CLI.
- Playground: editor with highlighting, grammar-aware autocomplete, hover docs with computed sizes, signature hint, lint; 2D plan where walls, doors, windows, furniture, rooms, pools and cars are dragged and the text follows; sheets and layers; 3D view (three.js) with textures, ceilings, evening lights, first-person walk and GLB export; 9 templates.
- CLI: `floorscript lint`, `fmt`, `export --to svg|pdf|png|json|dxf` (packages/floorscript).

## Next

1. **Name and extension.** Pick the public name and a unique file extension (`.pac` is the working extension; `.fs` is F#; note `.pac` is also the proxy auto-config extension). The licence is Apache-2.0.
2. **Language spec + versioning.** Freeze a 1.0 grammar; a `version` line at the top of a file; semver for the language and the compiler; a changelog; a migration note per breaking change.
3. **Packages.** `floorscript` (compiler library), `floorscript-cli` (render, check, fmt), the playground as a static site (the live demo).
4. **Formatter** (`fmt`): canonical indentation and option order.
5. **Language server (LSP).** The schema already drives completion, hover and lint; an LSP brings them to VS Code and any editor.

## Later

- **Exports** for the trade:
  - **DXF** (AutoCAD's open exchange format): 2D sheets with layers that match ours.
  - **DWG** (AutoCAD native, proprietary): through DXF and an ODA converter.
  - **IFC** (open BIM standard, used by Revit, ArchiCAD, and permit authorities): walls, slabs, openings, spaces and columns as real building elements.
  - **glTF/GLB** (3D on the web, done), **OBJ**, **PDF** sheets with title blocks.
- **More sheets** in the construction set: foundation plan, roof plan, reflected ceiling plan, elevations and sections (cut from the 3D model), door and window schedules, plumbing and HVAC runs.
- **Desktop app**: a small editor and viewer (code on one side, plan/3D on the other, or switch between them), opening plan files directly. Likely Tauri around the same playground.
- **AI authoring**: "a 60×80 plot, 3 bedrooms, open kitchen, double-height living" in, a valid plan out. The one grammar file and the generated reference make the language easy for a model to write; the compiler's diagnostics let it fix its own mistakes.
- **AI import**: point at a PDF, a scanned plan or a photo and get Floorscript back, then correct it by editing text or dragging walls.
- **Materials**: floors, walls, ceilings and cladding have them; still to come: window frame and glazing, door type, per-element materials that drive quantities and cost.
- **Non-rectangular rooms**: floors already follow an angled plot; rooms with angled or curved walls are next.
- **Costing hooks**: quantities (wall area, floor area by finish, openings, fixtures) for an estimate.
