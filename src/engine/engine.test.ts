import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../templates.ts';
import { CATALOG, SITE_FEATURES } from './catalog.ts';
import { compile } from './compile.ts';
import { openingOf, porchPosts } from './layout.ts';
import { snapWall } from './snap.ts';
import { arrange } from './arrange.ts';
import { standingRects } from './cuts.ts';
import { hangsOnWall } from './model.ts';
import { setSettingValue, applyEdits, moveItemTo, moveOpeningTo, moveWallEdits, placeItem, setAnchor, roomFromOpenArea, nextRoomRect, nextGroupRect, addGroup, addRoomToGroup, groupRooms, ungroup, rotateItem, hangItem, setCeiling, setHalfWall, writtenValues, setFloorFinish, setLabel, setOption, setPositional, setSiteBox, setWallFinish, swapBlocks, wallLineAt } from './edits.ts';
import { parseSource } from './parse.ts';
import { KEYWORDS, valuesSpec } from './schema.ts';
import { roofFaces, roofHeight } from './roof.ts';
import { SHEETS } from './sheets.ts';
import { LIGHT_PALETTE, renderStandalone } from '../render/svg.ts';
import { levelElevations, renderElevations } from '../render/elevation.ts';
import { formatLength, parseLength } from './units.ts';

/** Problems other than the structure rules of thumb, for tests about something else. */
const problemsOf = (source: string): unknown[] => compile(source).diagnostics.filter(d => !d.message.startsWith('Structure:') && d.severity !== 'info');
const tipsOf = (source: string): string[] => compile(source).diagnostics.filter(d => d.severity === 'info').map(d => d.message);
const errorsOf = (source: string): string[] => compile(source).diagnostics.filter(d => d.severity === 'error').map(d => d.message);
const floorOf = (body: string, size = '30ft 20ft'): string => `plot 40ft 30ft\n  floor "G" ${size}\n${body.split('\n').map(line => `    ${line}`).join('\n')}\n`;
const room = (body: string): string => floorOf(`space "A" fill fill\n${body.split('\n').map(line => `  ${line}`).join('\n')}`);
const rects = (source: string): string[] => (compile(source).floors[0]?.spaces ?? []).map(s => `${s.space.label}@${s.x},${s.y} ${s.width}x${s.height}`);
const openAreas = (source: string): string[] => (compile(source).floors[0]?.openAreas ?? []).map(a => `${a.x},${a.y} ${a.width}x${a.height}`);

describe('lengths', () => {
  it.each([
    ['12ft', 12], ['12', 12], ['6in', 0.5], ["12'6\"", 12.5], ['12ft6in', 12.5], ['12ft6', 12.5], ['3m', 3 * 3.280839895], ['.5ft', 0.5],
  ])('%s is %f ft', (text, feet) => expect(parseLength(text, 'ft')?.value).toBeCloseTo(feet, 6));
  it('rejects words', () => { expect(parseLength('fill', 'ft')).toBeNull(); expect(parseLength('92deg', 'ft')).toBeNull(); });
  it('writes numbers back in the author\'s style', () => {
    expect(formatLength(12.5, 'ft')).toBe('12ft6in');
    expect(formatLength(12.5, "'")).toBe('12\'6"');
    expect(formatLength(3.6 * 3.280839895, 'm')).toBe('3.6m');
  });
});

describe('parser', () => {
  it('nests by indentation, keeps labels, strips comments but not inch marks', () => {
    // A bullet counts as indentation: "  * floor" is as deep as four spaces.
    const tree = parseSource('plot 40ft 30ft // note\n  * floor "Ground" 12\'6" 20ft\n      space "Living Room" fill # comment\n');
    const plot = tree.statements[0];
    const floor = plot?.children[0];
    expect(floor?.label).toBe('Ground');
    expect(floor?.args[0]?.text).toBe('12\'6"');
    expect(floor?.children[0]?.label).toBe('Living Room');
    expect(plot?.lastLine).toBe(2);
  });
});

describe('placement', () => {
  it('leaves the rest of the floor as open areas: one 5×5 room in 10×10 leaves 5×5 and 10×5', () => {
    const source = 'plot 10ft 10ft\n  floor "G" 10ft 10ft\n    space "A" 5ft 5ft\n';
    expect(rects(source)).toEqual(['A@0,0 5x5']);
    expect(openAreas(source)).toEqual(['5,0 5x5', '0,5 10x5']);
  });
  it('puts a sized space in the first spot where it fits, reading top to bottom, left to right', () => {
    expect(rects(floorOf('space "A" 20ft 12ft\nspace "B" 10ft 12ft\nspace "C" 15ft 8ft'))).toEqual(['A@0,0 20x12', 'B@20,0 10x12', 'C@0,12 15x8']);
  });
  it('lets fill take the first open area as drawn', () => {
    expect(rects(floorOf('space "A" 20ft 12ft\nspace "B" fill fill'))).toEqual(['A@0,0 20x12', 'B@20,0 10x12']);
  });
  it('places pinned spaces first, exactly where asked', () => {
    expect(rects(floorOf('space "A" 10ft 10ft\nspace "P" 10ft 10ft at 0ft 0ft'))).toEqual(['P@0,0 10x10', 'A@10,0 10x10']);
  });
  it('reports a space that does not fit, and overlapping pins', () => {
    expect(errorsOf(floorOf('space "A" 20ft 20ft\nspace "B" 20ft 20ft'))[0]).toMatch(/"B" \(20′-0″ × 20′-0″\) does not fit/);
    expect(errorsOf(floorOf('space "A" 10ft 10ft at 0ft 0ft\nspace "B" 10ft 10ft at 5ft 5ft'))[0]).toMatch(/overlaps "A"/);
  });
  it('requires the plot as the root', () => {
    expect(errorsOf('floor "G" 20ft 10ft\n  space "A" fill fill\n').join(' ')).toMatch(/Floors go inside the plot/);
    expect(errorsOf('plot 40ft 30ft\n  floor "G" 20ft 10ft\n    columns 12in\n    space "A" fill fill\n')[0]).toMatch(/belong to the building/);
  });
  it('flags an unknown keyword with a suggestion', () => {
    expect(errorsOf(room('furniture\n  sofaa'))[0]).toMatch(/Did you mean "sofa"/);
    expect(errorsOf(room('sofa against n'))[0]).toMatch(/sofa is furniture: put it under a "furniture" line/);
  });
  it('places every catalog item without errors', () => {
    for (const entry of CATALOG) {
      const line = entry.mount === 'wall' ? `${entry.keyword} n at 2ft` : entry.mount === 'ceiling' ? entry.keyword : `${entry.keyword} against n`;
      // In a room of the kind it belongs to (a car in a garage).
      const body = `${entry.rooms ? `kind ${entry.rooms[0]}\n` : ''}${entry.layer}\n  ${line}`;
      expect(errorsOf(room(body)), entry.keyword).toEqual([]);
      expect(compile(room(body)).floors[0]?.items.length, entry.keyword).toBe(1);
    }
  });
  it('flows site features around the building', () => {
    const source = 'plot 60ft 60ft\n  . setback 5ft\n  floor "G" 30ft 20ft\n    space "A" fill fill\n  pool 20ft 10ft\n  lawn fill fill\n';
    const compiled = compile(source);
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    expect(compiled.site.map(s => `${s.item.feature.keyword}@${s.rect.x},${s.rect.y}`)).toEqual(['pool@35,0', 'lawn@0,25']);
    expect(SITE_FEATURES.length).toBeGreaterThan(5);
  });
});

describe('cabinetry and variants', () => {
  it('makes a fill-width item as long as the wall it stands against', () => {
    // Room "A" is 28.5 x 18.5 inside the walls.
    const layout = compile(room('furniture\n  wardrobe fill against e\n  sofa sectional against n\nfixtures\n  uppercabinet fill against n')).floors[0];
    const [wardrobe, sofa] = layout?.items ?? [];
    expect(wardrobe?.width).toBeCloseTo(18.5, 6);
    expect(wardrobe?.rect.height).toBeCloseTo(18.5, 6);
    expect(sofa?.item.variant).toBe('sectional');
    expect(sofa?.width).toBe(9);
    expect(layout?.items[2]?.width).toBeCloseTo(28.5, 6);
    expect(layout?.items[2]?.item.entry.elevation).toBe(4.5);
  });
  it('takes glass partitions and door styles', () => {
    const compiled = compile(floorOf('space "A" 15ft fill\n  glass e\n  door s 6ft style sliding\nspace "B" fill fill'));
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    const [glass, door] = compiled.floors[0]?.openings ?? [];
    expect(glass?.opening.type).toBe('glass');
    expect(door?.opening.style).toBe('sliding');
  });
});

describe('stairs', () => {
  const warningsOf = (stair: string): string[] => compile(floorOf(`${stair}\nspace "B" fill fill`)).diagnostics.map(d => d.message);
  it('works out risers from the storey height and flags a straight run that is too short', () => {
    const layout = compile(floorOf('stair "S" 4ft 12ft\n  . up n\nspace "B" fill fill')).floors[0];
    expect(layout?.stairs[0]?.plan.risers).toBe(16);
    expect(layout?.stairs[0]?.plan.riserHeight).toBeCloseTo(10 / 16, 6);
    expect(warningsOf('stair "S" 4ft 12ft\n  . up n')[0]).toMatch(/treads need 12′-6″ of run but the straight shape gives 11′-1″/);
  });
  it('fits the same climb in a U stair', () => {
    expect(warningsOf('stair "S" 8ft 12ft\n  . type u\n  . up n').filter(m => !m.startsWith('Structure:'))).toEqual([]);
    expect(compile(floorOf('stair "S" 8ft 12ft\n  . type u\nspace "B" fill fill')).floors[0]?.stairs[0]?.plan.landings.length).toBe(1);
  });
  it('wants a spiral at least 5ft across', () => {
    expect(warningsOf('stair "S" 5ft 5ft\n  . type spiral').join(' ')).toMatch(/spiral stair needs at least 5′-0″ across/);
  });
});

describe('structure checks', () => {
  const messages = (source: string): string[] => compile(source).diagnostics.map(d => d.message);
  it('flags a long span, and a column inside the room clears it', () => {
    const wide = 'plot 40ft 40ft\n  floor "G" 30ft 30ft\n    space "Hall" fill fill\n';
    expect(messages(wide).join(' ')).toMatch(/"Hall" spans 30′-0″ between supports/);
    expect(compile(wide).floors[0]?.issues[0]?.kind).toBe('span');
    expect(messages('plot 40ft 40ft\n  column 15ft 15ft\n  floor "G" 30ft 30ft\n    space "Hall" fill fill\n').join(' ')).not.toMatch(/spans/);
  });
  it('flags an upper wall with nothing under it, and an overhang', () => {
    const source = 'plot 40ft 30ft\n  floor "G" 20ft 12ft\n    space "A" fill fill\n  floor "F" 26ft 12ft\n    . at 0ft 0ft\n    space "B" 10ft fill\n    space "C" fill fill\n';
    const text = messages(source).join(' ');
    expect(text).toMatch(/the east wall of "B" stands over nothing on "G"/);
    expect(text).toMatch(/"F" overhangs "G" by 6′-0″ on the east side/);
  });
});

describe('buildings and basements', () => {
  const source = [
    'plot 90ft 50ft', '  setback 5ft',
    '  building "Home"', '    construction wood', '    basement "Cellar" 30ft 20ft', '      space "Store" fill fill', '    floor "Ground" 30ft 20ft', '      space "Living" fill fill',
    '  building "Shop"', '    construction concrete', '    at 50ft 5ft', '    floor "Shop" 20ft 15ft', '      space "Counter" fill fill',
  ].join('\n');
  it('keeps each building with its floors, levels and construction defaults', () => {
    const { document } = compile(source);
    expect(document.buildings.map(b => `${b.label}:${b.construction}:${b.maxSpan}`)).toEqual(['Home:wood:14', 'Shop:concrete:18']);
    expect(document.floors.map(f => `${f.label}@${f.level} b${f.building} ${f.at.x},${f.at.y} wall ${f.exteriorWall}`)).toEqual([
      'Cellar@-1 b0 5,5 wall 0.5', 'Ground@0 b0 5,5 wall 0.5', 'Shop@0 b1 50,5 wall 0.75',
    ]);
  });
  it('asks a concrete frame for columns, and stops buildings overlapping', () => {
    const messages = compile(source).diagnostics.map(d => d.message).join(' ');
    expect(messages).toMatch(/A concrete frame carries its floors on columns/);
    expect(compile(source.replace('at 50ft 5ft', 'at 20ft 5ft')).diagnostics.map(d => d.message).join(' ')).toMatch(/"Shop" overlaps "Home"/);
  });
  it('puts floors straight under the plot into one building', () => {
    expect(compile(floorOf('space "A" fill fill')).document.buildings).toHaveLength(1);
    expect(compile('plot 40ft 40ft\n  building "A"\n    floor "G" 10ft 10ft\n  floor "Stray" 10ft 10ft\n').diagnostics.map(d => d.message).join(' ')).toMatch(/This plot has buildings: put "floor" inside one of them/);
  });
});

describe('plot edges', () => {
  it('reads setbacks like CSS margin and keeps buildings out of them', () => {
    const plotWith = (setback: string): string => `plot 50ft 40ft\n  . setback ${setback}\n  floor "G"\n    space "A" fill fill\n`;
    expect(compile(plotWith('5ft')).document.plot?.setback).toEqual({ n: 5, e: 5, s: 5, w: 5 });
    expect(compile(plotWith('10ft 2ft')).document.plot?.setback).toEqual({ n: 10, e: 2, s: 10, w: 2 });
    expect(compile(plotWith('10ft 2ft 4ft')).document.plot?.setback).toEqual({ n: 10, e: 2, s: 4, w: 2 });
    const four = compile(plotWith('10ft 1ft 4ft 3ft'));
    expect(four.document.plot?.setback).toEqual({ n: 10, e: 1, s: 4, w: 3 });
    expect(four.document.floors[0]?.at).toEqual({ x: 3, y: 10 });
    expect([four.document.floors[0]?.width, four.document.floors[0]?.depth]).toEqual([46, 26]);
    expect(compile('plot 50ft 40ft\n  . setback 10ft\n  floor "G" 40ft 20ft\n    space "A" fill fill\n').diagnostics.map(d => d.message).join(' ')).toMatch(/reaches into the setback: east by 10′-0″/);
  });
  it('cuts gates into the boundary wall and marks the main one and the entrance', () => {
    const compiled = compile('plot 50ft 40ft\n  boundary 5ft\n  gate s 12ft at 30ft main\n  floor "G" 20ft 10ft\n    space "A" fill fill\n      door s 3ft entrance\n');
    const gate = compiled.boundary?.gates[0];
    // The south edge runs east to west (clockwise), so 30ft along it starts at x = 20.
    expect([gate?.from, gate?.to]).toEqual([[20, 40], [8, 40]]);
    expect(gate?.inward).toEqual([-0, -1]);
    expect(compiled.boundary?.pieces.length).toBe(5);
    expect(compiled.floors[0]?.openings[0]?.opening.entrance).toBe(true);
  });
});

describe('site features and cars', () => {
  const source = 'plot 60ft 60ft\n  . setback 5ft\n  floor "G" 30ft 20ft\n    space "A" fill fill\n  driveway 10ft 30ft at 45ft 5ft\n    car\n  pool\n';
  it('places a car relative to its driveway', () => {
    const compiled = compile(source);
    const driveway = compiled.site[0];
    expect(driveway?.items[0]?.rect).toEqual({ x: 46.75, y: 12.5, width: 6.5, height: 15 });
    expect(compile(source.replace('    car\n', '    car at 1ft 2ft\n')).site[0]?.items[0]?.rect.y).toBe(7);
    expect(compile('plot 40ft 40ft\n  floor "G" 20ft 10ft\n    space "A" fill fill\n  car\n').diagnostics.map(d => d.message).join(' ')).toMatch(/"car" cannot go inside the top level|car is fixtures/);
  });
  it('moves and resizes a site feature by rewriting its size and at', () => {
    const pool = compile(source).site[1]?.item;
    if (!pool) throw new Error('no pool');
    expect(setSiteBox(source, pool, { x: 10, y: 30, width: 22, height: 12 }, 'ft', compile(source).site[1]!.area).source).toContain('  pool 22ft 12ft at 10ft 30ft\n');
  });
});

describe('floors that follow the plot', () => {
  const source = 'plot\n  . dimensions 40ft 20ft 14.1421ft 30ft 30ft / 90deg 90deg 135deg 135deg 90deg\n  floor "G" shape plot\n    space "A" 12ft 12ft\n      window n 4ft\n    space "B" fill fill\n';
  it('takes the plot outline, packs rooms inside its walls and draws the angled wall', () => {
    const compiled = compile(source);
    const layout = compiled.floors[0];
    expect(layout?.floor.outline?.length).toBe(5);
    expect([layout?.floor.width, layout?.floor.depth].map(v => +(v ?? 0).toFixed(3))).toEqual([40, 30]);
    expect(layout?.spaces[0]?.x).toBeCloseTo(0.75, 4);
    expect(layout?.spaces[0]?.y).toBeCloseTo(0.75, 4);
    expect(layout?.spaces[0]?.wallOutside).toMatchObject({ n: true, w: true, e: false, s: false });
    expect(layout?.outline?.angled).toHaveLength(1);
    // The window on the outline wall cuts the outline's straight run.
    const north = layout?.walls.find(run => run.horizontal && run.exterior && run.near === 0);
    expect(north?.pieces.length).toBe(2);
    expect(compiled.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  });
});

describe('finishes', () => {
  it('places flooring zones and wall finishes, in lengths or % of the room', () => {
    // Room "A" fills 30x20; inside the walls it is 28.5 x 18.5 (9in exterior walls).
    const layout = compile(room('finish oak\n  flooring marble 50% fill at 0ft 0ft\n  wall e walnut 6ft at 2ft height 8ft\n  wall n paint')).floors[0];
    expect(layout?.spaces[0]?.space.finish).toBe('oak');
    const zone = layout?.flooring[0];
    expect(zone?.material).toBe('marble');
    expect(zone?.width).toBeCloseTo(28.5 / 2, 6);
    expect(zone?.height).toBeCloseTo(18.5, 6);
    const [panel, paint] = layout?.wallFinishes ?? [];
    expect(panel?.end && panel.start ? panel.end - panel.start : 0).toBeCloseTo(6, 6);
    expect(panel?.height).toBe(8);
    expect(paint?.end && paint.start ? paint.end - paint.start : 0).toBeCloseTo(28.5, 6);
  });
  it('rejects a material on the wrong surface, listing the right ones', () => {
    expect(errorsOf(room('finish brick'))[0]).toMatch(/"brick" is not a floor material\. Choose one of: wood, oak/);
    expect(errorsOf(room('finish oak\n  wall n carpet'))[0]).toMatch(/"carpet" is not a wall material/);
  });
  it('takes a cladding for the exterior walls', () => {
    expect(compile(floorOf('cladding brick\nspace "A" fill fill')).floors[0]?.floor.cladding).toBe('brick');
  });
});

describe('structure', () => {
  it('draws the base floor\'s columns on every floor and checks them', () => {
    const source = 'plot 40ft 30ft\n  columns 12in span 30ft\n  floor "G" 30ft 20ft\n    space "A" 15ft 10ft\n    space "B" fill 10ft\n    space "C" fill fill\n  floor "F" 30ft 20ft\n    space "D" fill fill\n';
    const compiled = compile(source);
    expect(compiled.floors[0]?.columns.length).toBe(8);
    expect(compiled.floors[1]?.columns.length).toBe(8);
    // (15, 10) is a junction on G but stands in the middle of "D" on F.
    expect(compiled.diagnostics.find(d => d.line === 6)?.message).toMatch(/1 building column stands inside rooms on "F" \(15′-0″, 10′-0″ in "D"\)/);
  });
  it('cuts doors and windows out of the wall runs', () => {
    const layout = compile(room('door n 3ft at 2ft')).floors[0];
    const north = layout?.walls.find(run => run.horizontal && run.exterior && run.near === 0);
    expect(north?.pieces.length).toBe(2);
  });
});

describe('templates', () => {
  it.each(TEMPLATES.map(t => [t.id, t.source] as const))('%s compiles without problems', (_id, source) => {
    expect(problemsOf(source)).toEqual([]);
  });
});

describe('plan edits rewrite the source', () => {
  it('moving a wall resizes the rooms on both sides', () => {
    const source = floorOf('space "A" 20ft 20ft\nspace "B" 10ft 20ft');
    const layout = compile(source).floors[0];
    if (!layout) throw new Error('no layout');
    const line = wallLineAt(layout, 'x', 20, 5);
    if (!line) throw new Error('no wall');
    const next = applyEdits(source, moveWallEdits(layout, line, 2.5, 'ft') ?? []);
    expect(next).toContain('space "A" 22ft6in 20ft');
    expect(next).toContain('space "B" 7ft6in 20ft');
  });
  it('moving a wall next to open area grows the room and shrinks the open area', () => {
    const source = 'plot 10ft 10ft\n  floor "G" 10ft 10ft\n    space "A" 5ft 5ft\n';
    const layout = compile(source).floors[0];
    if (!layout) throw new Error('no layout');
    const line = wallLineAt(layout, 'x', 5, 2);
    if (!line) throw new Error('no wall');
    const next = applyEdits(source, moveWallEdits(layout, line, 2, 'ft') ?? []);
    expect(rects(next)).toEqual(['A@0,0 7x5']);
    expect(openAreas(next)).toEqual(['7,0 3x5', '0,5 10x5']);
  });
  it('dragging the floor\'s outer edge resizes the floor', () => {
    const source = 'plot 40ft 30ft\n  floor "G" 20ft 10ft\n    space "A" fill fill\n';
    const layout = compile(source).floors[0];
    if (!layout) throw new Error('no layout');
    const line = wallLineAt(layout, 'x', 20, 5);
    if (!line) throw new Error('no wall');
    expect(applyEdits(source, moveWallEdits(layout, line, 4, 'ft') ?? [])).toContain('floor "G" 24ft 10ft');
  });
  it('turns an open area into a room that lands on it', () => {
    const source = 'plot 10ft 10ft\n  floor "G" 10ft 10ft\n    space "A" 5ft 5ft\n';
    const compiled = compile(source);
    const area = compiled.floors[0]?.openAreas[1], floor = compiled.floors[0]?.floor;
    if (!area || !floor) throw new Error('setup');
    const result = roomFromOpenArea(source, floor.statement, area, 2, 'ft');
    expect(rects(result.source)).toContain('Room 2@0,5 10x5');
  });
  it('swaps two rooms with their contents', () => {
    const source = floorOf('space "A" 10ft 20ft\n  door s\nspace "B" fill fill');
    const [a, b] = compile(source).floors[0]?.spaces ?? [];
    if (!a || !b) throw new Error('no spaces');
    expect(rects(swapBlocks(source, a.space.statement, b.space.statement).source)).toEqual(['B@0,0 30x20']);
  });
  it('moves a window onto another room\'s wall', () => {
    const source = floorOf('space "A" 20ft 20ft\n  window n 4ft\nspace "B" fill fill');
    const compiled = compile(source);
    const opening = compiled.floors[0]?.openings[0], target = compiled.floors[0]?.spaces[1];
    if (!opening || !target) throw new Error('setup');
    const result = moveOpeningTo(source, opening, target.space.statement, 's', 3, 'ft');
    expect(result.source).toContain('space "B" fill fill\n      window s 4ft at 3ft');
    expect(problemsOf(result.source)).toEqual([]);
  });
  it('dragging furniture writes at X Y; moving it to another room carries its block', () => {
    const source = floorOf('space "A" 20ft 20ft\n  furniture\n    sofa against w\nspace "B" fill fill');
    const compiled = compile(source);
    const item = compiled.floors[0]?.items[0]?.item, target = compiled.floors[0]?.spaces[1];
    if (!item || !target) throw new Error('setup');
    expect(placeItem(source, item, 2, 3, 'ft').source).toContain('        sofa at 2ft 3ft\n');
    const moved = moveItemTo(source, item, target.space.statement, 1, 1, 'ft').source;
    expect(moved).toBe(floorOf('space "A" 20ft 20ft\nspace "B" fill fill\n  furniture\n    sofa at 1ft 1ft'));
    expect(problemsOf(moved)).toEqual([]);
    expect(rotateItem(source, item, 270).source).toContain('sofa against w rotate 0');
  });
});

describe('stress', () => {
  it('compiles a 300-room, 3-floor building quickly', () => {
    const floor = (name: string): string => {
      let text = `  floor "${name}" 200ft 100ft\n`;
      for (let index = 0; index < 100; index++) text += `    space "R${index}" 20ft 10ft\n      door n 2ft6in\n      window s 3ft\n      furniture\n        sofa against w\n      electrical\n        light\n`;
      return text;
    };
    const source = `plot 220ft 120ft\n  columns 12in span 15ft\n${floor('G')}${floor('F1')}${floor('F2')}`;
    const started = performance.now();
    const compiled = compile(source);
    const elapsed = performance.now() - started;
    expect(compiled.floors.flatMap(f => f.spaces)).toHaveLength(300);
    expect(elapsed).toBeLessThan(3000);
  });
});

describe('presets, room kinds, colours', () => {
  const withPreset = (body: string): string => `preset "Lux"\n  finish marble\n    wall all paint color sage\n  furniture\n    plant against n\n${floorOf(body)}`;
  it('a space takes a preset: its finishes and items, its own lines on top', () => {
    const compiled = compile(withPreset('space "Master" fill fill\n  . use "Lux"\n  finish oak\n  furniture\n    bed queen against w'));
    const space = compiled.floors[0]?.spaces[0]?.space;
    expect(compiled.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(space?.finish).toBe('oak');
    expect(space?.wallFinishes.map(w => `${w.side}:${w.color}`)).toEqual(['n:#a9b8a0', 's:#a9b8a0', 'e:#a9b8a0', 'w:#a9b8a0']);
    expect(space?.items.map(i => i.entry.keyword)).toEqual(['plant', 'bed']);
  });
  it('an unknown preset is an error naming the ones there are', () => {
    expect(errorsOf(withPreset('space "A" fill fill use "Luxe"'))[0]).toMatch(/No preset "Luxe". Presets: "Lux"/);
  });
  it('reads the kind from the name and checks fixtures against it', () => {
    const compiled = compile(floorOf('space "Master bath" 10ft 8ft\n  fixtures\n    toilet against n\nspace "Living" fill fill\n  fixtures\n    stove against n\n    car against s'));
    expect(compiled.floors[0]?.spaces.map(s => s.space.roomKind)).toEqual(['bath', 'living']);
    const messages = compiled.diagnostics.map(d => `${d.severity}:${d.message}`);
    expect(messages.some(m => m.startsWith('warn:Stove usually goes in a kitchen'))).toBe(true);
    expect(messages.some(m => m.startsWith('error:A car goes in a garage'))).toBe(true);
    expect(messages.some(m => m.includes('Toilet'))).toBe(false);
  });
  it('kind overrides the name; colours are named or hex', () => {
    const compiled = compile(floorOf('space "Room 4" fill fill\n  . kind kitchen\n  finish tile\n    wall n paint color "#8FA89B"\n    ceiling gypsum color 336699\n  door s material walnut color navy\n  window n frame black grill grid\n  fixtures\n    stove against n'));
    const space = compiled.floors[0]?.spaces[0]?.space;
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    expect(space?.roomKind).toBe('kitchen');
    expect(space?.wallFinishes[0]?.color).toBe('#8fa89b');
    expect(space?.ceiling?.color).toBe('#336699');
    expect(space?.openings.map(o => `${o.material}/${o.color}/${o.frame}/${o.grill}`)).toEqual(['walnut/#2d3e5a/white/null', 'wood/null/black/grid']);
    expect(errorsOf(floorOf('space "A" fill fill\n  finish oak\n    wall n paint color mauve'))[0]).toMatch(/"color" needs COLOR \(got "mauve"\): a colour name/);
  });
  it("a building's cladding reaches its floors; a floor's own wins", () => {
    const compiled = compile('plot 60ft 40ft\n  building "H"\n    . cladding brick\n    floor "G" 30ft 20ft\n      space "A" fill fill\n    floor "F" 30ft 20ft\n      . cladding plaster sage\n      space "B" fill fill\n');
    expect(compiled.document.floors.map(f => `${f.cladding}/${f.claddingColor}`)).toEqual(['brick/null', 'plaster/#a9b8a0']);
  });
});

describe('inspector edits', () => {
  const source = floorOf('space "A" 12ft 10ft\n  door s 3ft style sliding\n  window n\n    . frame black\nspace "B" fill fill');
  const statementOf = (text: string, line: number) => compile(text).tree.statements[0]?.children[0]?.children.flatMap(s => [s, ...s.children]).find(s => s.line === line);
  it('sets, replaces and removes an option inline or on its own line', () => {
    const door = statementOf(source, 3);
    if (!door) throw new Error('no door');
    expect(setOption(source, door, 'style', 'double', 'ft').source.split('\n')[3]).toBe('      door s 3ft style double');
    expect(setOption(source, door, 'style', null, 'ft').source.split('\n')[3]).toBe('      door s 3ft');
    expect(setOption(source, door, 'color', '#8fa89b', 'ft').source.split('\n')[3]).toBe('      door s 3ft style sliding color "#8fa89b"');
    expect(setOption(source, door, 'entrance', '', 'ft').source.split('\n')[3]).toBe('      door s 3ft style sliding entrance');
    const window = statementOf(source, 4);
    if (!window) throw new Error('no window');
    expect(setOption(source, window, 'frame', 'wood', 'ft').source.split('\n')[5]).toBe('        . frame wood');
    expect(setOption(source, window, 'frame', null, 'ft').source.split('\n')).toHaveLength(source.split('\n').length - 1);
  });
  it('renames, resizes and finishes a room; every result compiles', () => {
    const room = statementOf(source, 2);
    if (!room) throw new Error('no room');
    expect(setLabel(source, room, 'Den').source.split('\n')[2]).toBe('    space "Den" 12ft 10ft');
    expect(setPositional(source, room, 1, '11ft', 'ft').source.split('\n')[2]).toBe('    space "A" 12ft 11ft');
    let text = setFloorFinish(source, 2, 'oak').source;
    text = setWallFinish(text, 2, 'all', 'paint', 'sage').source;
    text = setWallFinish(text, 2, 'n', 'brick', null).source;
    text = setCeiling(text, 2, 'cove', '#336699').source;
    text = setWallFinish(text, 2, 'all', 'paint', 'navy').source;
    const space = compile(text).floors[0]?.spaces[0]?.space;
    expect(compile(text).diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(space?.finish).toBe('oak');
    expect(space?.wallFinishes.map(w => `${w.side}:${w.material}:${w.color}`)).toEqual(['n:paint:#2d3e5a', 's:paint:#2d3e5a', 'e:paint:#2d3e5a', 'w:paint:#2d3e5a', 'n:brick:null']);
    expect(space?.ceiling).toEqual({ material: 'cove', height: null, color: '#336699' });
  });
});

describe('overhangs and hanging balconies', () => {
  const house = (columns: string): string => `plot 50ft 60ft\n  . setback 5ft\n  building "H"\n    . construction concrete\n    columns 12in span 15ft\n${columns}    floor "G" 30ft 20ft\n      space "A" 15ft fill\n      space "B" fill fill\n    floor "F" 30ft 32ft\n      space "C" 15ft 20ft\n      space "D" fill 20ft\n      space "E" 15ft fill\n      space "F" fill fill\n      balcony "Deck" 4ft 10ft outside e 4ft\n  parking 28ft 11ft at 6ft 25.5ft\n`;
  it('columns under the edge carry the overhang; they stand as posts; parking fits under it', () => {
    const carried = compile(house('    column 5.5ft 36.5ft\n    column 20ft 36.5ft\n    column 34.5ft 36.5ft\n'));
    expect(carried.diagnostics.filter(d => d.message.startsWith('Structure:'))).toEqual([]);
    expect(carried.posts.map(p => `${p.x},${p.y}->${p.carries}`)).toEqual(['5.5,36.5->1', '20,36.5->1', '34.5,36.5->1']);
    expect(carried.site[0]?.rect).toEqual({ x: 6, y: 25.5, width: 28, height: 11 });
    const bare = compile(house(''));
    expect(bare.diagnostics.some(d => /overhangs "G" by 12′-0″ on the south side.*column 5′-6″ 37′-0″/.test(d.message))).toBe(true);
  });
  it('cantilever on a floor carries up to 12ft without columns, no further', () => {
    const engineered = (depth: string): string => house('').replace('floor "F" 30ft 32ft\n', `floor "F" 30ft ${depth}\n      . cantilever\n`);
    expect(compile(engineered('32ft')).diagnostics.filter(d => d.message.startsWith('Structure:') && /overhang|cantilevers|nothing/.test(d.message))).toEqual([]);
    expect(compile(engineered('35ft')).diagnostics.some(d => /"F" cantilevers 15′-0″ past "G"/.test(d.message))).toBe(true);
  });
  it('a balcony hangs outside the floor with railings on three sides', () => {
    const compiled = compile(house('    column 5.5ft 36.5ft\n    column 20ft 36.5ft\n    column 34.5ft 36.5ft\n'));
    const deck = compiled.floors[1]?.spaces.find(s => s.space.label === 'Deck');
    expect(deck && { x: deck.x, y: deck.y, width: deck.width, height: deck.height }).toEqual({ x: 30, y: 4, width: 4, height: 10 });
    expect(compiled.floors[1]?.walls.filter(run => run.rail)).toHaveLength(3);
    const deep = compile(house('').replace('balcony "Deck" 4ft 10ft', 'balcony "Deck" 8ft 10ft'));
    expect(deep.diagnostics.some(d => d.message.includes('"Deck" cantilevers 8′-0″'))).toBe(true);
  });
});

describe('boundary block, ground cover, features on features', () => {
  const plotWith = (body: string): string => `plot 60ft 50ft\n  . setback 5ft\n${body}\n  floor "G" 20ft 10ft\n    space "A" fill fill\n`;
  it('the boundary holds its gates, a finish per side, lamps and a fence', () => {
    const compiled = compile(plotWith('  . ground chips\n  boundary 6ft\n    . material plaster\n    . color white\n    wall s stone\n    lamp s every 10ft\n    fence e 2ft\n    gate s 12ft at 30ft main sliding'));
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    const boundary = compiled.boundary;
    expect(boundary?.gates).toHaveLength(1);
    expect(boundary?.pieces.map(p => `${p.side}:${p.material}:${p.color}:${p.fence?.height ?? '-'}`)).toEqual(['n:plaster:#f5f3ee:-', 'e:plaster:#f5f3ee:2', 's:stone:null:-', 's:stone:null:-', 'w:plaster:#f5f3ee:-']);
    // 60ft south side less a 12ft gate: two stretches of 18ft and 30ft, lamps about every 10ft.
    expect(boundary?.lamps).toHaveLength(5);
    expect(compiled.document.plot?.ground).toBe('chips');
  });
  it('a gate outside the boundary block still works; a gate without a boundary warns', () => {
    expect(compile(plotWith('  boundary 5ft\n  gate s 12ft')).boundary?.gates).toHaveLength(1);
    expect(compile(plotWith('  gate s 12ft')).diagnostics.some(d => d.message.startsWith('A gate needs a boundary wall'))).toBe(true);
  });
  it('trees and furniture stand on a lawn, placed from its corner, and stay on it when dragged', () => {
    const source = plotWith('  lawn 20ft 15ft at 30ft 25ft\n    tree 6ft 6ft at 2ft 3ft\n    lounger\n  pot at 1ft 1ft');
    const compiled = compile(source);
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    expect(compiled.site.map(s => `${s.item.label}@${s.rect.x},${s.rect.y}:${s.parent}`)).toEqual(['Lawn@30,25:null', 'Tree@32,28:0', 'Lounger@38,25:0', 'Planter@1,1:null']);
    const tree = compiled.site[1];
    if (!tree) throw new Error('no tree');
    const moved = setSiteBox(source, tree.item, { ...tree.rect, x: 40, y: 30 }, 'ft', tree.area);
    expect(compile(moved.source).site[1]?.rect).toMatchObject({ x: 40, y: 30 });
    expect(errorsOf(plotWith('  lawn 10ft 10ft at 30ft 25ft\n    pergola 12ft 12ft'))[0]).toMatch(/Pergola \(12′-0″ × 12′-0″\) does not fit on Lawn/);
  });
});

describe('roofs and elevations', () => {
  const house = (roof: string): string => `plot 50ft 40ft\n  building "H"\n    ${roof}\n    floor "G" 30ft 20ft\n      space "A" fill fill\n        door s 3ft\n        window s 4ft at 10ft\n`;
  it('reads type, pitch (ratio or degrees), ridge, material; the building roof covers its top floor', () => {
    const roof = compile(house('roof gable pitch 8/12 ridge n-s material slate color charcoal')).document.floors[0]?.roof;
    expect(roof).toMatchObject({ type: 'gable', ridge: 'n-s', material: 'slate', color: '#4a4c4f', overhang: 1.5 });
    expect(roof?.pitch).toBeCloseTo(8 / 12, 6);
    expect(compile(house('roof hip pitch 30deg')).document.floors[0]?.roof?.pitch).toBeCloseTo(Math.tan(Math.PI / 6), 6);
    expect(errorsOf(house('roof dome'))[0]).toMatch(/roof needs a type: gable, hip, shed, flat/);
    expect(errorsOf(house('roof gable pitch steep'))[0]).toMatch(/"pitch" needs PITCH \(got "steep"\): a rise per 12/);
  });
  it('builds the faces: a gable has two slopes and two triangular ends at the ridge height', () => {
    const roof = compile(house('roof gable pitch 6/12')).document.floors[0]?.roof;
    if (!roof) throw new Error('no roof');
    const rect = { x: 0, y: 0, width: 30, height: 20 };
    const faces = roofFaces(roof, rect);
    expect(faces.map(face => face.kind)).toEqual(['roof', 'roof', 'wall', 'wall']);
    expect(roofHeight(roof, rect)).toBe(5);
    expect(Math.max(...faces.flatMap(face => face.points.map(point => point[1])))).toBe(5);
    const flat = compile(house('roof flat parapet 3ft')).document.floors[0]?.roof;
    if (!flat) throw new Error('no flat roof');
    expect(roofFaces(flat, rect).filter(face => face.kind === 'wall')).toHaveLength(4);
  });
  it('draws four elevations with the roof, the door and the window on the south one', () => {
    const svg = renderElevations(compile(house('roof hip'))).svg;
    for (const name of ['South elevation', 'East elevation', 'North elevation', 'West elevation']) expect(svg).toContain(name);
    expect((svg.match(/fill="#c9dfea"/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });
});

describe('facade features', () => {
  const source = `plot 60ft 50ft\n  building "H"\n    roof flat parapet 3ft rail glass\n    floor "G" 30ft 20ft\n      space "Living" 18ft fill\n        . raise 3ft\n        finish oak\n          facade s stone 4ft at 1ft\n        window s 6ft at 8ft surround concrete\n        door w 3ft canopy 3ft\n        electrical\n          sconce s at 14ft outside\n      space "Kitchen" fill fill\n      balcony "Porch" 20ft 8ft outside s 5ft\n        . covered\n        . posts round\n  lawn 20ft 10ft at 2ft 30ft\n    bollard at 1ft 1ft\n`;
  it('reads facades, raised rooms, canopies, surrounds, outside lights, covered porches on round posts, roof rails, bollards', () => {
    const compiled = compile(source);
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    const floor = compiled.floors[0];
    const living = floor?.spaces.find(placed => placed.space.label === 'Living');
    expect(living?.space.raise).toBe(3);
    expect(floor?.facades.map(f => `${f.band.side}:${f.material}:${f.end - f.start}`)).toEqual(['s:stone:4']);
    expect(floor?.openings.map(o => `${o.opening.type}:${o.opening.surround}:${o.opening.canopy}`)).toEqual(['window:concrete:null', 'door:null:3']);
    const light = floor?.items.find(item => item.item.entry.keyword === 'sconce');
    expect(light?.item.outside).toBe(true);
    expect(light && light.rect.y + light.rect.height / 2).toBeCloseTo(20, 1);   // on the outside face of the south wall
    const porch = floor?.spaces.find(placed => placed.space.label === 'Porch')?.space;
    expect(porch && { covered: porch.covered, posts: porch.posts }).toEqual({ covered: true, posts: 'round' });
    expect(compiled.document.floors[0]?.roof?.rail).toBe('glass');
    expect(compiled.site.map(s => s.item.feature.keyword)).toEqual(['lawn', 'bollard']);
  });
  it('a facade on an inside wall is flagged; the rendered elevation has sky and glass gradients', () => {
    expect(compile(source.replace('facade s stone', 'facade e stone')).diagnostics.some(d => d.message.includes('is not an outside wall'))).toBe(true);
    const svg = renderElevations(compile(source), undefined, undefined, { render: true, evening: true }).svg;
    expect(svg).toContain('url(#fe-sky)');
    expect(svg).toContain('url(#fe-glow)');
  });
});

describe('corners and solid walls', () => {
  it('against a corner: back to the first wall, pushed to the second; at counts from that corner', () => {
    const items = (line: string) => compile(floorOf(`space "A" 20ft 12ft\n  furniture\n    ${line}`)).floors[0]?.items[0];
    const clear = compile(floorOf('space "A" 20ft 12ft')).floors[0]?.spaces[0]?.clear;
    if (!clear) throw new Error('no room');
    const ne = items('wardrobe 6ft 2ft against ne');
    expect(ne?.rect).toMatchObject({ x: clear.x + clear.width - 6, y: clear.y, width: 6, height: 2 });
    const en = items('wardrobe 6ft 2ft against en');
    expect(en?.rect).toMatchObject({ x: clear.x + clear.width - 2, y: clear.y, width: 2, height: 6 });
    const sw = items('wardrobe 6ft 2ft against sw at 1ft');
    expect(sw?.rect).toMatchObject({ x: clear.x + 1, y: clear.y + clear.height - 2 });
    expect(errorsOf(floorOf('space "A" 20ft 12ft\n  furniture\n    bed against nn'))[0]).toMatch(/"against" needs SIDE \(got "nn"\)/);
  });
  it('a wall written under a room stands where the room next door is open', () => {
    const plan = (kitchen: string) => floorOf(`space "Kitchen" 8ft 10ft\n${kitchen}space "Hall" 8ft 10ft\n  . at 0ft 10ft\n  open n\nspace "C" fill fill`);
    const wallAt = (source: string): number => (compile(source).floors[0]?.walls ?? []).filter(run => run.horizontal && Math.abs((run.near + run.far) / 2 - 10) < 0.5).flatMap(run => run.pieces).reduce((sum, [a, b]) => sum + (b - a), 0);
    const open = wallAt(plan(''));
    const walled = wallAt(plan('  wall s\n'));
    expect(walled - open).toBeGreaterThan(7);
    expect(wallAt(plan('  wall s 3ft at 0ft\n')) - open).toBeCloseTo(3, 1);
    expect(compile(plan('  wall s paint color sage\n')).floors[0]?.spaces.find(p => p.space.label === 'Kitchen')?.space.wallFinishes[0]?.color).toBe('#a9b8a0');
  });
});

describe('lining items up along a wall', () => {
  const placed = (lines: string): { x: number; y: number; width: number; height: number }[] => {
    const compiled = compile(floorOf(`space "A" 20ft 12ft\n  furniture\n${lines.split('\n').map(l => `    ${l}`).join('\n')}`));
    const clear = compiled.floors[0]?.spaces[0]?.clear;
    if (!clear) throw new Error('no room');
    return (compiled.floors[0]?.items ?? []).map(item => ({ ...item.rect, x: +(item.rect.x - clear.x).toFixed(3), y: +(item.rect.y - clear.y).toFixed(3) }));
  };
  it('start: the first gap from the corner, each next one from the item before', () => {
    const chairs = placed('chair against n align start gap 6ft\nchair against n align start gap 1ft\nchair against n align start gap 1ft');
    expect(chairs.map(c => c.x)).toEqual([6, 8.6, 11.2]);
    expect(chairs.every(c => c.y === 0)).toBe(true);
  });
  it('count repeats; end lines up from the far corner; center centres the group', () => {
    expect(placed('chair against e align start gap 1ft count 3').map(c => c.y)).toEqual([1, 3.6, 6.2]);
    const clearWidth = compile(floorOf('space "A" 20ft 12ft')).floors[0]?.spaces[0]?.clear.width ?? 0;
    const end = placed('chair against n align end gap 1ft count 2');
    expect(end.map(c => +(clearWidth - c.x - c.width).toFixed(2))).toEqual([1, 3.6]);
    const center = placed('chair against s align center gap 1ft count 2');
    expect(+(center[0]?.x ?? 0).toFixed(3)).toBeCloseTo((clearWidth - (1.6 * 2 + 1)) / 2, 3);
  });
  it('a gap alone lines up from the start; align without against warns', () => {
    expect(placed('chair against w gap 2ft').map(c => c.y)).toEqual([2]);
    expect(compile(floorOf('space "A" 20ft 12ft\n  furniture\n    chair center gap 2ft')).diagnostics.some(d => d.message.includes('add  against SIDE'))).toBe(true);
  });
});

describe('double-height rooms', () => {
  it('the floor above leaves a void over the room, and its own rooms flow around it', () => {
    const compiled = compile('plot 50ft 40ft\n  floor "G" 30ft 20ft\n    space "Living" 14ft fill\n      . double\n    space "Kitchen" fill fill\n  floor "F" 30ft 20ft\n    space "Bed" fill fill\n');
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    const upper = compiled.floors[1]?.spaces.map(p => `${p.space.label}:${p.space.kind}:${p.x},${p.width}`);
    expect(upper).toEqual(['Open to Living:void:0,14', 'Bed:room:14,16']);
  });
  const three = (ground: string): string => `plot 50ft 40ft\n  floor "G" 30ft 20ft\n    space "Hall" 10ft fill\n${ground}    space "A" fill fill\n  floor "F" 30ft 20ft\n    space "B" fill fill\n  floor "S" 30ft 20ft\n    space "C" fill fill\n`;
  const shapes = (compiled: ReturnType<typeof compile>): string[] => compiled.floors.map(f => f.spaces.map(p => `${p.space.kind}${p.cover ? `/${p.cover}` : ''}`).join(' '));
  it('open top raises only through the floor above; double 2 raises through two', () => {
    const one = compile(three('      . open top\n'));
    expect(one.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    expect(shapes(one)).toEqual(['room room', 'void room', 'room']);
    expect(shapes(compile(three('      . double 2\n')))).toEqual(['room room', 'void room', 'void room']);
  });
  it('top caps the upper end of the volume: grill, glass or none', () => {
    expect(shapes(compile(three('      . open top\n      . top grill\n')))).toEqual(['room room', 'void/grill room', 'room']);
    expect(shapes(compile(three('      . double 2\n      . top glass\n')))).toEqual(['room room', 'void room', 'void/glass room']);
  });
  it('open top with no floor above is open to the sky', () => {
    const compiled = compile('plot 50ft 40ft\n  floor "G" 30ft 20ft\n    space "Court" 10ft fill\n      . open top\n    space "A" fill fill\n');
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    expect(shapes(compiled)).toEqual(['room/none room']);
  });
  it('a ledge brings the floor above into the opening', () => {
    const compiled = compile(three('      . double\n      ledge 1ft\n      ledge n 1ft rail none\n'));
    expect(compiled.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    const gap = compiled.floors[1]?.spaces.find(p => p.space.kind === 'void');
    expect(gap).toBeDefined();
    if (!gap) return;
    const opening = openingOf(gap);
    expect([opening.x - gap.clear.x, opening.y - gap.clear.y, gap.clear.width - opening.width, gap.clear.height - opening.height]).toEqual([1, 2, 2, 3].map(n => expect.closeTo(n, 5)));
    expect(compile(three('      . double\n      ledge 6ft\n')).diagnostics.some(d => d.message.includes('leave no opening'))).toBe(true);
  });
  it('double height on the top floor warns', () => {
    expect(compile('plot 50ft 40ft\n  floor "G" 30ft 20ft\n    space "Living" fill fill\n      . double\n').diagnostics.some(d => d.message.includes('has no floor above it'))).toBe(true);
  });
});

describe('stair options', () => {
  const stair = (lines: string) => compile(floorOf(`stair "S" 10ft 16ft\n${lines.split('\n').map(l => `  ${l}`).join('\n')}\nspace "B" fill fill`, '40ft 20ft')).floors[0];
  it('rest landings split a straight flight; turn start puts an L landing at the bottom; hand mirrors it', () => {
    const straight = stair('landings 1');
    expect(straight?.stairs[0]?.plan.landings).toHaveLength(1);
    const lEnd = stair('type l')?.stairs[0]?.plan, lStart = stair('type l\nturn start')?.stairs[0]?.plan;
    expect(lEnd?.landings[0]?.height).toBeGreaterThan(lStart?.landings[0]?.height ?? Infinity);
    const right = stair('type u')?.stairs[0]?.plan.treads[0]?.outline[0], left = stair('type u\nhand left')?.stairs[0]?.plan.treads[0]?.outline[0];
    expect(right?.[0]).not.toBe(left?.[0]);
  });
  it('reads open risers and rails, and every flight has its two edges', () => {
    const floor = stair('type u\nrisers open\nrail grill');
    const space = floor?.spaces.find(p => p.space.kind === 'stair')?.space;
    expect(space && { open: space.openRisers, rail: space.stairRail }).toEqual({ open: true, rail: 'grill' });
    expect(floor?.stairs[0]?.plan.edges).toHaveLength(4);
    expect(compile(floorOf('stair "S" 10ft 16ft\n  . type u\n  . landings 2\nspace "B" fill fill', '40ft 20ft')).diagnostics.some(d => d.message.includes('Rest landings are for a straight stair'))).toBe(true);
  });
});

describe('half walls', () => {
  const plan = (lines: string) => compile(floorOf(`space "A" 10ft fill\n  open e\nspace "B" fill fill\n${lines}`, '20ft 12ft'));
  it('a half wall stands where the neighbour opened, with its height and what is above', () => {
    const compiled = plan('  halfwall w 3ft above grill\n');
    expect(compiled.diagnostics).toEqual([]);
    expect(compiled.floors[0]?.halfWalls.map(h => ({ height: h.height, above: h.above, length: Math.round(h.end - h.start) }))).toEqual([{ height: 3, above: 'grill', length: 12 }]);
  });
  it('a stretch of half wall replaces only that part of a full wall', () => {
    const compiled = compile(floorOf('space "A" 10ft fill\nspace "B" fill fill\n  halfwall w 4ft 5ft at 2ft', '20ft 12ft'));
    const layout = compiled.floors[0];
    expect(layout?.halfWalls).toHaveLength(1);
    const run = layout?.walls.find(w => !w.horizontal && !w.exterior);
    expect(run?.pieces).toHaveLength(2);
  });
  it('needs a side and a height', () => {
    expect(errorsOf(floorOf('space "A" fill fill\n  halfwall n', '20ft 12ft'))[0]).toMatch(/halfwall needs a side and a height/);
  });
});

describe('layout blocks', () => {
  const rooms = (source: string) => compile(source).floors[0]?.spaces.map(p => `${p.space.label}:${p.x},${p.y} ${p.width}x${p.height}`);
  it('flow across shares the width among fill rooms; nested down stacks under', () => {
    const source = floorOf('space "Living" 14ft fill\nblock "Right" fill fill flow down\n  block fill 10ft flow across\n    space "Bed" 9ft fill\n    space "Bath" fill fill\n  space "Kitchen" fill fill', '30ft 20ft');
    expect(errorsOf(source)).toEqual([]);
    expect(rooms(source)).toEqual(['Living:0,0 14x20', 'Bed:14,0 9x10', 'Bath:23,0 7x10', 'Kitchen:14,10 16x10']);
  });
  it('a sized block packs its rooms inside it, and sizes itself from a flow', () => {
    const source = floorOf('block 12ft 20ft\n  space "A" fill 8ft\n  space "B" fill fill\nblock flow across\n  space "C" 6ft 10ft\n  space "D" 6ft 10ft', '30ft 20ft');
    expect(errorsOf(source)).toEqual([]);
    expect(rooms(source)).toEqual(['A:0,0 12x8', 'B:0,8 12x12', 'C:12,0 6x10', 'D:18,0 6x10']);
  });
  it('rooms that do not fit their block are an error', () => {
    expect(errorsOf(floorOf('block "Wing" 10ft 10ft flow across\n  space "A" 8ft fill\n  space "B" 8ft fill', '30ft 20ft'))[0]).toMatch(/rooms of "Wing" need 16′-0″/);
  });
});

describe('spacing tips', () => {
  const hall = (items: string, size = '20ft 16ft'): string => floorOf(`space "A" fill fill\n  furniture\n${items.split('\n').map(line => `    ${line}`).join('\n')}`, size);
  it('a table with room all round is fine; squeezed against a wall it says how much is left', () => {
    expect(tipsOf(hall('table center'))).toEqual([]);
    expect(tipsOf(hall('table at 1ft 5ft'))[0]).toMatch(/Tight around "Table": 1′-0″ on the west side \(wall\); allow 2′-6″/);
  });
  it('chairs belong at their table; a cupboard does not', () => {
    expect(tipsOf(hall('table center\nchair at 9ft 4ft'))).toEqual([]);
    expect(tipsOf(hall('table center\nsideboard against e')).join(' ')).toBe('');
    expect(tipsOf(hall('table center\nsideboard at 15ft 6ft rotate 90', '22ft 16ft')).join(' ')).toMatch(/Sideboard/);
  });
  it('clear overrides the usual space, and clear 0 silences it', () => {
    expect(tipsOf(hall('table at 1ft 5ft clear 1ft'))).toEqual([]);
    expect(tipsOf(hall('table at 1ft 5ft clear 0'))).toEqual([]);
  });
  it('nothing stands just inside a door: a warning, not a tip', () => {
    const source = floorOf('space "A" fill fill\n  door s 3ft at 1ft\n  furniture\n    armchair at 1ft 12ft', '20ft 16ft');
    expect(tipsOf(source).join(' ')).not.toMatch(/stands in the way/);
    expect(compile(source).diagnostics.find(d => d.code === 'door-zone')?.message).toMatch(/"Armchair" stands in the way of the door on the south wall/);
  });
});

describe('roof extras, slat screens and plinths', () => {
  const house = (roof: string): string => `plot 50ft 50ft\n  building "H"\n    . plinth 2ft\n    roof gable pitch 8/12 ridge e-w\n${roof}    floor "G" 30ft 20ft\n      space "A" fill fill\n        finish\n          facade s wood 6ft slats\n`;
  it('dormers and cross gables add faces to their slope, and need one', () => {
    const plain = compile(house('')).floors[0]?.floor.roof, both = compile(house('      dormer s 5ft at 3ft\n      crossgable n 12ft\n'));
    expect(both.diagnostics.filter(d => !d.message.startsWith('Structure:'))).toEqual([]);
    const roof = both.floors[0]?.floor.roof;
    expect(roof?.extras.map(e => `${e.kind} ${e.side} ${e.width}`)).toEqual(['dormer s 5', 'crossgable n 12']);
    if (!roof || !plain) return;
    const rect = { x: 0, y: 0, width: 30, height: 20 };
    expect(roofFaces(roof, rect).filter(f => f.kind === 'glass')).toHaveLength(2);
    expect(roofFaces(roof, rect).length).toBeGreaterThan(roofFaces(plain, rect).length + 8);
    expect(compile(house('      dormer e\n')).diagnostics.some(d => d.message.includes('no slope for a dormer'))).toBe(true);
  });
  it('a plinth raises the floors; a slat facade draws battens', () => {
    const compiled = compile(house(''));
    expect(levelElevations(compiled)).toEqual([2]);
    expect(compiled.floors[0]?.facades[0]?.slats).toBe(true);
    expect(renderElevations(compiled).svg.length).toBeGreaterThan(1000);
  });
});

describe('curved stair ends', () => {
  const stair = (lines: string) => compile(floorOf(`stair "S" 3ft6in 18ft\n${lines.split('\n').map(l => `  ${l}`).join('\n')}\nspace "B" fill fill`, '30ft 20ft')).floors[0];
  it('wedge steps turn inside the same width, at the bottom, the top or both', () => {
    for (const [curve, wedges] of [['start', 3], ['end', 3], ['both', 6]] as const) {
      const floor = stair(`curve ${curve}`), space = floor?.spaces[0], plan = floor?.stairs[0]?.plan;
      expect(plan?.treads).toHaveLength((plan?.risers ?? 0) - 1);
      expect(plan?.treads.filter(t => t.outline.length !== 4 || new Set(t.outline.map(p => p[0].toFixed(2))).size > 2)).toHaveLength(wedges);
      const clear = space?.clear;
      for (const tread of plan?.treads ?? []) for (const [x, y] of tread.outline) {
        expect(x).toBeGreaterThanOrEqual((clear?.x ?? 0) - 0.01); expect(x).toBeLessThanOrEqual((clear?.x ?? 0) + (clear?.width ?? 0) + 0.01);
        expect(y).toBeGreaterThanOrEqual((clear?.y ?? 0) - 0.01); expect(y).toBeLessThanOrEqual((clear?.y ?? 0) + (clear?.height ?? 0) + 0.01);
      }
    }
  });
  it('is for a straight stair', () => {
    expect(compile(floorOf('stair "S" 8ft 16ft\n  . type u\n  . curve start\nspace "B" fill fill', '30ft 20ft')).diagnostics.some(d => d.message.includes('curve is for a straight stair'))).toBe(true);
  });
});

describe('styles, colours and wall items', () => {
  const items = (lines: string) => compile(room(`furniture\n${lines.split('\n').map(l => `  ${l}`).join('\n')}`)).floors[0]?.items ?? [];
  it('a style brings its size, and a wall TV hangs on the nearest wall', () => {
    const [plain, wall] = items('tv against n\ntv style wall at 20ft 8ft');
    expect([plain?.item.style, plain?.width, plain?.depth]).toEqual(['console', 5, 1.4]);
    expect([wall?.item.style, wall?.width, wall?.rotation]).toEqual(['wall', 4.6, 90]);
    expect(wall && hangsOnWall(wall.item)).toBe(true);
    expect(errorsOf(room('furniture\n  tv style neon'))[0]).toMatch(/"style" needs STYLE \(got "neon"\)/);
  });
  it('color paints an item; hanging it rewrites the line', () => {
    const source = room('furniture\n  painting color sage center');
    const placed = compile(source).floors[0]?.items[0];
    expect(placed?.item.color).toBe('#a9b8a0');
    expect(placed?.item.placement.mode).toBe('center');
    if (!placed) return;
    expect(hangItem(source, placed.item, 'e', 3, 'ft').source).toMatch(/painting color sage against e at 3ft/);
  });
});

describe('wall options', () => {
  it('panel height and slats are kept when the paint changes; half walls are written and removed', () => {
    const source = room('furniture\n  chair center');
    const panelled = setWallFinish(source, 2, 'n', 'walnut', null, { height: '4ft', slats: true }).source;
    expect(panelled).toMatch(/wall n walnut height 4ft slats/);
    expect(setWallFinish(panelled, 2, 'n', 'walnut', 'sage').source).toMatch(/wall n walnut height 4ft slats color sage/);
    const half = setHalfWall(source, 2, 'e', '3ft', 'grill').source;
    expect(half).toMatch(/halfwall e 3ft above grill/);
    expect(setHalfWall(half, 2, 'e', null, null).source).not.toMatch(/halfwall/);
    expect(compile(panelled).floors[0]?.wallFinishes.map(f => f.slats)).toEqual([true]);
  });
});

describe('reading what a statement says (the settings form)', () => {
  it('reads positional values and options written inline or on their own line', () => {
    const source = 'plot 30ft 30ft\n  floor "G" 20ft 20ft\n    stair "S" 4ft 14ft type straight\n      . curve both\n      . turn start\n';
    const statement = parseSource(source).statements[0]?.children[0]?.children[0];
    expect(statement).toBeDefined();
    if (!statement) return;
    const written = writtenValues(statement, 'ft');
    expect(written.positional).toEqual(['4ft', '14ft']);
    expect([...written.props]).toEqual(expect.arrayContaining([['type', 'straight'], ['curve', 'both'], ['turn', 'start']]));
  });
});

describe('named columns, beams and loads', () => {
  const house = (extra: string): string => `plot 50ft 50ft\n  building "H"\n    . at 10ft 10ft\n    column "A" 0ft 0ft from building\n    column "B" 30ft 0ft from building\n    column "C" 0ft 20ft from building\n    column "D" 30ft 20ft from building\n${extra}    floor "G" 30ft 20ft\n      space "R" fill fill\n    floor "F" 30ft 20ft\n      space "S" fill fill\n`;
  it('measures from the building and runs beams between names', () => {
    const compiled = compile(house('    beam "A" "B"\n'));
    expect(compiled.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(compiled.beams.map(b => [b.from, b.to])).toEqual([[[10, 10], [40, 10]]]);
    expect(errorsOf(house('    beam "A" "Z"\n'))[0]).toMatch(/No column named "Z"/);
  });
  it('brings slabs, roof and upper walls down the columns of a frame; masonry walls take their share', () => {
    const frame = compile(house('').replace('building "H"\n', 'building "H"\n    . construction concrete\n')).loads;
    expect(frame.map(l => l.name)).toEqual(['A', 'B', 'C', 'D']);
    // 600 sq ft of upper slab and roof, and 100ft of outside wall standing on the upper slab.
    const total = (loads: typeof frame): number => loads.reduce((sum, l) => sum + l.tonnes, 0);
    expect(total(frame)).toBeGreaterThan(600 * (65 + 50) / 1000 + 30);
    expect(total(frame)).toBeLessThan(600 * (65 + 50) / 1000 + 40);
    expect(total(compile(house('')).loads)).toBeLessThan(total(frame) / 2);
  });
});

describe('under the stairs', () => {
  const under = (lines: string) => compile(`plot 30ft 30ft\n  floor "G" 20ft 20ft\n    stair "S" 4ft 16ft\n      . up n\n${lines.split('\n').map(l => `      ${l}`).join('\n')}\n    space "H" fill fill\n  floor "F" 20ft 20ft\n    space "B" fill fill\n`);
  it('a toilet fits under the high end, not the low end', () => {
    const high = under('under enclosed\nfixtures\n  toilet against n');
    expect(high.diagnostics.filter(d => d.message.includes('of height'))).toEqual([]);
    expect(high.floors[0]?.stairs[0]?.enclosure?.width).toBeGreaterThan(2);
    expect(under('fixtures\n  toilet against s').diagnostics.some(d => d.message.includes('needs 5′-0″ of height'))).toBe(true);
  });
  it('shelves built to the slope need no height check', () => {
    expect(under('under open\nfurniture\n  stairshelves 10ft 1ft against w').diagnostics.filter(d => d.message.includes('of height'))).toEqual([]);
  });
});

describe('porch posts', () => {
  it('stand on the open edge of a porch inside the floor as well as a hanging balcony', () => {
    const compiled = compile(floorOf('space "A" fill 12ft\nbalcony "Porch" fill fill\n  . posts classical', '30ft 20ft'));
    const porch = compiled.floors[0]?.spaces.find(p => p.space.label === 'Porch');
    expect(porch && porchPosts(porch).map(([x, y]) => [x, Math.round(y * 10) / 10])).toEqual([[0.5, 19.5], [10.2, 19.5], [19.8, 19.5], [29.5, 19.5]].map(([x, y]) => [expect.closeTo(x as number, 0), y]));
  });
});

describe('ceiling plan', () => {
  it('names each ceiling with its height', () => {
    const compiled = compile(room('finish\n  ceiling cove height 9ft'));
    const sheet = renderStandalone(compiled, new Set(SHEETS.find(each => each.id === 'ceiling')?.layers ?? []), LIGHT_PALETTE, 8);
    expect(sheet).toContain('Cove-lit false ceiling · 9′-0″');
  });
});

describe('a roof on one wing', () => {
  const house = (upper: string): string => `plot 50ft 50ft\n  floor "G" 30ft 20ft\n    space "Main" 20ft fill\n    space "Wing" fill fill\n      roof shed pitch 3/12 slope e\n  floor "F" ${upper} 20ft\n    space "Up" fill fill\n`;
  it('is taken by a room with nothing above, and warns under a floor', () => {
    const fine = compile(house('20ft'));
    expect(fine.floors[0]?.spaces.find(p => p.space.label === 'Wing')?.space.roof?.type).toBe('shed');
    expect(fine.diagnostics.filter(d => d.message.includes('own roof'))).toEqual([]);
    expect(compile(house('30ft')).diagnostics.some(d => d.message.includes('so its own roof would go through that floor'))).toBe(true);
    expect(renderElevations(fine).svg.length).toBeGreaterThan(1000);
  });
});

describe('snapping', () => {
  const plan = compile(floorOf('space "Kitchen" 12ft 10ft\nspace "Study" 9ft 10ft\nspace "Hall" fill fill', '30ft 20ft'));
  const layout = plan.floors[0];
  it('a dragged wall settles where a room beside it matches another room', () => {
    if (!layout) return;
    // The study's right wall is at 21; dragged to 23.8 it would be 11.8 wide, close to the kitchen's 12.
    expect(snapWall(layout, plan.floors, 'x', 21, 23.8, 'ft', 0.5)).toMatchObject({ position: 24, label: expect.stringContaining('same as Kitchen width') });
    expect(snapWall(layout, plan.floors, 'x', 21, 25.5, 'ft', 0.5)).toBeNull();
  });
  it('it also meets other wall lines, and a snapped move is written exactly', () => {
    if (!layout) return;
    expect(snapWall(layout, plan.floors, 'y', 10, 19.7, 'ft', 0.5)?.label).toBe('the outside wall');
    const wall = wallLineAt(layout, 'x', 21, 5);
    const source = floorOf('space "Kitchen" 12ft 10ft\nspace "Study" 9ft 10ft\nspace "Hall" fill fill', '30ft 20ft');
    expect(wall && applyEdits(source, moveWallEdits(layout, wall, 2 + 2 / 3, 'ft', true) ?? [])).toContain('space "Study" 11ft8in 10ft');
  });
});

describe('arranging several things', () => {
  const rects = [{ x: 1, y: 2, width: 2, height: 2 }, { x: 5, y: 4, width: 4, height: 2 }, { x: 15, y: 9, width: 2, height: 4 }];
  const room = { x: 0, y: 0, width: 20, height: 16 };
  const xs = (op: Parameters<typeof arrange>[1]) => arrange(rects, op, room).map(([x]) => x);
  const ys = (op: Parameters<typeof arrange>[1]) => arrange(rects, op, room).map(([, y]) => y);
  it('aligns edges and centres of the selection', () => {
    expect(xs('left')).toEqual([1, 1, 1]);
    expect(xs('right')).toEqual([15, 13, 15]);
    expect(ys('bottom')).toEqual([11, 11, 9]);
    expect(xs('centerX')).toEqual([8, 7, 8]);
  });
  it('spaces them: equal gaps, evenly in the room, packed, and the group centred', () => {
    expect(xs('distributeX')).toEqual([1, 7, 15]);
    expect(xs('evenX')).toEqual([3, 8, 15]);
    expect(xs('rowX')).toEqual([1, 3, 7]);
    expect(xs('centerInX')).toEqual([2, 6, 16]);
    expect(ys('columnY')).toEqual([2, 4, 6]);
  });
});

describe('percentage sizes', () => {
  const rooms = (source: string) => compile(source).floors[0]?.spaces.map(p => `${p.space.label}:${p.x},${p.y} ${p.width}x${p.height}`);
  it('is a share of the floor, and inside a block a share of the block', () => {
    const source = floorOf('space "A" 50% 10ft\nblock 50% 20ft flow down\n  space "B" 100% 50%\n  space "C" 50% fill', '40ft 20ft');
    expect(errorsOf(source)).toEqual([]);
    expect(rooms(source)).toEqual(['A:0,0 20x10', 'B:20,0 20x10', 'C:20,10 10x10']);
  });
  it('two halves sit side by side after the row above', () => {
    const source = floorOf('space "Top" fill 8ft\nspace "L" 50% 8ft\nspace "R" 50% 8ft', '40ft 30ft');
    expect(rooms(source)).toEqual(['Top:0,0 40x8', 'L:0,8 20x8', 'R:20,8 20x8']);
  });
  it('dragging a wall rewrites the percentage', () => {
    const source = floorOf('space "A" 50% 10ft\nspace "B" 50% 10ft', '40ft 10ft');
    const layout = compile(source).floors[0]!;
    const line = wallLineAt(layout, 'x', 20, 5)!;
    const next = applyEdits(source, moveWallEdits(layout, line, 4, 'ft')!);
    expect(next).toContain('space "A" 60% 10ft');
    expect(next).toContain('space "B" 40% 10ft');
  });
  it('stays in whole inches, so thirds still fit side by side', () => {
    const source = floorOf('space "A" 33.33% 10ft\nspace "B" 33.33% 10ft\nspace "C" 33.33% 10ft', '40ft 20ft');
    expect(rooms(source)).toEqual(['A:0,0 13.333333333333334x10', 'B:13.333333333333334,0 13.333333333333334x10', 'C:26.666666666666668,0 13.333333333333334x10']);
  });
  it('rejects a percentage over 100', () => {
    expect(errorsOf(floorOf('space "A" 120% 10ft', '40ft 20ft')).join()).toMatch(/at most 100%/);
  });
});

describe('where the next room goes', () => {
  const next = (body: string) => nextRoomRect(compile(floorOf(body, '40ft 36ft')).floors[0]!);
  it('beside the last room while the row has space', () => {
    expect(next('space "A" 12ft 8ft\nspace "B" 12ft 8ft')).toEqual({ x: 24, y: 0, width: 12, height: 8 });
  });
  it('the next row when the row is full, keeping the depth', () => {
    expect(next('space "A" 13ft6in 7ft3in\nspace "B" 10ft9in 7ft3in\nspace "C" 15ft3in 7ft3in')).toEqual({ x: 0, y: 7.25, width: 15.25, height: 7.25 });
  });
  it('after a pinned room further down, not back at the top', () => {
    expect(next('space "A" 40ft 7ft\nspace "B" 12ft 12ft at 0ft 19ft\nspace "C" 20ft 12ft at 20ft 7ft')).toEqual({ x: 12, y: 19, width: 16, height: 12 });
  });
});

describe('a missing closing quote', () => {
  it('is an error that says how to write the line', () => {
    const [first] = errorsOf(floorOf('space "r1b 30% 7ft\nspace "B" 40% 7ft', '40ft 20ft'));
    expect(first).toContain('no closing quote');
    expect(first).toContain('space "r1b" 30% 7ft');
  });
});

describe('groups', () => {
  const rects = (source: string) => compile(source).floors[0]?.spaces.map(p => `${p.space.label}:${p.x},${p.y} ${p.width}x${p.height}`).sort();
  const start = floorOf('space "A" 10ft 8ft\nspace "B" 50% 8ft\nspace "C" 40ft 10ft', '40ft 30ft');
  const lineOf = (source: string, label: string) => compile(source).floors[0]!.spaces.find(p => p.space.label === label)!.space.line;
  it('grouping keeps every room where it is, and ungrouping does too', () => {
    const grouped = groupRooms(start, 0, [lineOf(start, 'A'), lineOf(start, 'B')], 'Front');
    expect(errorsOf(grouped.source)).toEqual([]);
    expect(rects(grouped.source)).toEqual(rects(start));
    expect(compile(grouped.source).floors[0]!.groups[0]!.rect).toEqual({ x: 0, y: 0, width: 30, height: 8 });
    const apart = ungroup(grouped.source, 0, grouped.line!);
    expect(errorsOf(apart.source)).toEqual([]);
    expect(compile(apart.source).floors[0]!.groups).toEqual([]);
    expect(rects(apart.source)).toEqual(rects(start));
  });
  it('refuses to group rooms with another one between them', () => {
    expect(() => groupRooms(start, 0, [lineOf(start, 'A'), lineOf(start, 'C')], 'X')).toThrow(/sits between/);
  });
  it('a new group shares itself among the rooms added to it', () => {
    const floor = compile(start).floors[0]!;
    const added = addGroup(start, floor.floor.statement, nextGroupRect(floor)!, 1, 4, 'ft');
    expect(errorsOf(added.source)).toEqual([]);
    const layout = compile(added.source).floors[0]!;
    const two = addRoomToGroup(added.source, layout, layout.groups[0]!, 5)!.source;
    expect(errorsOf(two)).toEqual([]);
    const [first, second] = compile(two).floors[0]!.spaces.filter(p => /Room/.test(p.space.label));
    expect(first!.height).toBeCloseTo(second!.height);
  });
});

describe('positions from a corner', () => {
  const rects = (source: string) => compile(source).floors[0]?.spaces.map(p => `${p.space.label}:${p.x},${p.y} ${p.width}x${p.height}`);
  it('counts x and y in from the named corner', () => {
    const site = compile('plot 50ft 70ft\n  pool 12ft 19ft at 3ft 3ft from se\n').site[0]!;
    expect(site.rect).toEqual({ x: 35, y: 48, width: 12, height: 19 });
    expect(rects(floorOf('space "A" 10ft 8ft at 1ft 2ft from se', '40ft 30ft'))).toEqual(['A:29,20 10x8']);
  });
  it('changing the corner keeps the thing where it is', () => {
    const source = floorOf('space "A" 10ft 8ft at 4ft 6ft', '40ft 30ft');
    const line = compile(source).floors[0]!.spaces[0]!.space.line;
    const moved = setAnchor(source, line, 'se').source;
    expect(moved).toContain('at 26ft 16ft from se');
    expect(rects(moved)).toEqual(rects(source));
    expect(setAnchor(moved, line, 'nw').source).toContain('space "A" 10ft 8ft at 4ft 6ft\n');
  });
  it('a dragged wall keeps a room measured from the far side in place', () => {
    const source = floorOf('space "A" 10ft 10ft at 0ft 0ft from ne', '40ft 10ft');
    const layout = compile(source).floors[0]!;
    const next = applyEdits(source, moveWallEdits(layout, wallLineAt(layout, 'x', 30, 5)!, -2, 'ft')!);
    expect(rects(next)).toEqual(['A:28,0 12x10']);
  });
  it('moving furniture keeps its corner', () => {
    const source = floorOf('space "A" 20ft 20ft\n  furniture\n    chair at 1ft 1ft from se', '20ft 20ft');
    const layout = compile(source).floors[0]!, chair = layout.items[0]!, room = layout.spaces[0]!.clear;
    const next = placeItem(source, chair.item, chair.rect.x - room.x - 1, chair.rect.y - room.y, 'ft', { item: chair.rect, area: room }).source;
    expect(next).toContain('chair at 2ft 1ft from se');
  });
});

describe('open stretches in the boundary', () => {
  const walls = (body: string) => {
    const compiled = compile(`plot 50ft 70ft\n  boundary 6ft\n${body}\n`);
    expect(compiled.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    return compiled.boundary!.pieces.map(p => `${p.side} ${Math.round(Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]))}`);
  };
  it('opens a whole side, or a stretch of it', () => {
    expect(walls('    open n')).toEqual(['e 70', 's 50', 'w 70']);
    expect(walls('    open n 10ft at 5ft')).toEqual(['n 5', 'n 35', 'e 70', 's 50', 'w 70']);
  });
});

describe('things stay inside what they belong to', () => {
  const drive = (car: string) => compile(`plot 50ft 70ft\n  driveway 16ft 25ft at 5ft 40ft\n    ${car}\n`);
  const car = (compiled: ReturnType<typeof compile>) => compiled.site[0]!.items[0]!.rect;
  it('a car against a side takes how far along and how far out', () => {
    const compiled = drive('car against n at 3ft 4ft');
    expect(compiled.diagnostics.map(d => d.message).join()).not.toMatch(/Car|against/);
    expect(car(compiled)).toMatchObject({ x: 8, y: 44 });
  });
  it('one written past the edge is kept on the driveway', () => {
    const compiled = drive('car against n at 19ft 3ft');
    const rect = car(compiled);
    expect(rect.x + rect.width).toBeCloseTo(21);
    expect(compiled.diagnostics.map(d => d.message).join()).toContain('kept inside');
  });
});

describe('a gap left before the outside wall', () => {
  const warnings = (source: string) => compile(source).diagnostics.filter(d => d.severity === 'warn').map(d => d.message);
  it('says the entrance opens into it, and what to change', () => {
    const [message] = warnings(floorOf('space "Hall" 20ft 13ft\n  door s 5ft entrance', '20ft 13ft9in')).filter(m => m.includes('gap'));
    expect(message).toContain('The entrance of "Hall" opens into a 0′-9″ gap');
    expect(message).toContain('13′-0″ deep');
  });
  it('is quiet when the rooms reach the wall or a real space is left', () => {
    expect(warnings(floorOf('space "Hall" 20ft 13ft\n  door s 5ft entrance', '20ft 13ft')).filter(m => m.includes('gap'))).toEqual([]);
    expect(warnings(floorOf('space "Hall" 20ft 13ft', '20ft 20ft')).filter(m => m.includes('gap'))).toEqual([]);
  });
});

describe('stair curves', () => {
  const stair = (lines: string) => compile(floorOf(`stair "S" 4ft 16ft up n\n${lines}`, '30ft 20ft'));
  const wedges = (compiled: ReturnType<typeof compile>) => compiled.floors[0]!.stairs[0]!.plan.treads.filter(t => t.outline.length !== 4 || new Set(t.outline.map(p => p[0].toFixed(3))).size !== 2 || new Set(t.outline.map(p => p[1].toFixed(3))).size !== 2).length;
  it('curve start and curve end on two lines curve both ends', () => {
    const compiled = stair('  curve start\n  curve end');
    expect(compiled.diagnostics.map(d => d.message).join()).not.toContain('set twice');
    expect(wedges(compiled)).toBe(6);
  });
  it('winders 2 splits each turn into two triangles', () => {
    const treads = stair('  curve start\n  winders 2').floors[0]!.stairs[0]!.plan.treads;
    expect(treads.slice(0, 2).map(t => t.outline.length)).toEqual([3, 3]);
  });
  it('setting the curve replaces both lines with one', () => {
    const source = floorOf('stair "S" 4ft 16ft up n\n  . curve start\n  . curve end', '30ft 20ft');
    const space = compile(source).floors[0]!.spaces[0]!.space;
    expect(setOption(source, space.statement, 'curve', 'end', 'ft').source.match(/curve \w+/g)).toEqual(['curve end']);
  });
});

describe('values on lines of their own', () => {
  const rects = (source: string) => compile(source).floors[0]?.spaces.map(p => `${p.space.label}:${p.x},${p.y} ${p.width}x${p.height}`);
  it('takes a stair or room sized on separate lines, in either order', () => {
    const source = floorOf('stair "S"\n  . length 14ft\n  . width 5ft\n  . type l', '30ft 20ft');
    expect(errorsOf(source)).toEqual([]);
    expect(rects(source)).toEqual(['S:0,0 5x14']);
  });
  it('takes openings, walls and furniture the same way', () => {
    const source = floorOf('space "A" 20ft 14ft\n  door\n    . side s\n    . width 3ft\n  halfwall\n    . side n\n    . height 3ft\n  furniture\n    sofa\n      . width 7ft\n      . against n', '30ft 20ft');
    expect(errorsOf(source)).toEqual([]);
    const floor = compile(source).floors[0]!;
    expect(floor.openings[0]!.width).toBe(3);
    expect(floor.items[0]!.width).toBe(7);
  });
  it('changes a value where it is written', () => {
    const source = floorOf('space "A"\n  . width 12ft\n  . depth 10ft', '30ft 20ft');
    const next = setPositional(source, compile(source).floors[0]!.spaces[0]!.space.statement, 1, '11ft', 'ft').source;
    expect(next).toContain('height 11ft');
    expect(rects(next)).toEqual(['A:0,0 12x11']);
  });
});

describe('looks of furniture and stairs', () => {
  it('sizes a look and keeps it inside the room', () => {
    const compiled = compile(floorOf('space "A" 20ft 16ft\n  furniture\n    sofa style ushape against n', '30ft 20ft'));
    expect(compiled.floors[0]!.items[0]).toMatchObject({ width: 10, depth: 7 });
  });
  it('takes a stair material and refuses an unknown one', () => {
    expect(compile(floorOf('stair "S" 5ft 14ft type spiral material iron', '30ft 20ft')).floors[0]!.spaces[0]!.space.stairMaterial).toBe('iron');
    expect(errorsOf(floorOf('stair "S" 5ft 14ft material cheese', '30ft 20ft')).join()).toContain('got "cheese"');
  });
});

describe('rooms stepped up or down', () => {
  const levels = (source: string) => compile(source).floors[0]!.spaces.map(p => p.space.floorLevel);
  it('takes a step up or a sunken floor, and warns when it wants a stair', () => {
    expect(levels(floorOf('space "A" 10ft 10ft level 6in\nspace "B" 10ft 10ft level -9in', '20ft 10ft'))).toEqual([0.5, -0.75]);
    expect(compile(floorOf('space "A" 10ft 10ft level 3ft', '20ft 10ft')).diagnostics.map(d => d.message).join()).toContain('wants a stair');
  });
});

describe('raised buildings, ramps and slopes', () => {
  it('takes level on a building as its plinth, and a ramp to the entrance', () => {
    const compiled = compile('plot 40ft 60ft\n  building "H"\n    . level 2ft\n    floor "G" 20ft 20ft\n      space "A" fill fill\n        door s 3ft entrance access ramp 12ft\n');
    expect(compiled.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(compiled.document.buildings[0]!.plinth).toBe(2);
    expect(compiled.floors[0]!.openings[0]!.opening.access).toEqual({ way: 'ramp', reach: 12 });
  });
  it('slopes the boundary sides and ramps a gate', () => {
    const compiled = compile('plot 40ft 60ft\n  boundary 6ft\n    gate s 12ft ramp 5ft\n    apron n 3ft drop 1ft\n');
    expect(compiled.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(compiled.boundary!.aprons.map(a => [a.reach, a.drop])).toEqual([[5, 0.75], [3, 1]]);
  });
});

describe('services outside', () => {
  it('lets a buried tank lie under the driveway without complaint', () => {
    const compiled = compile('plot 40ft 60ft\n  driveway 16ft 25ft at 5ft 30ft\n  watertank 8ft 6ft at 6ft 40ft\n  manhole at 30ft 50ft\n  standtank at 30ft 5ft\n');
    expect(compiled.diagnostics.filter(d => d.severity === 'error' || /overlap/.test(d.message))).toEqual([]);
    expect(compiled.site).toHaveLength(4);
  });
});

describe('cabinets and what is set into them', () => {
  const kitchen = (lines: string) => floorOf(`space "Kitchen" 14ft 12ft\n  fixtures\n${lines}`, '30ft 20ft');
  it('sets items into a counter, on its wall', () => {
    const source = kitchen('    counter against w fill\n      microwave against w at 0ft\n      stove against w\n      sink at 8ft');
    expect(errorsOf(source)).toEqual([]);
    const items = compile(source).floors[0]!.items;
    expect(items.map(i => `${i.item.entry.keyword}:${i.item.setIn}`)).toEqual(['counter:false', 'microwave:true', 'stove:true', 'sink:true']);
    const left = compile(source).floors[0]!.spaces[0]!.clear.x;
    for (const item of items) expect(item.rect.x).toBeCloseTo(left);
  });
  it('reads fronts bay by bay and rewrites them all', () => {
    const source = kitchen('    uppercabinet fill against n style shaker fronts doors vent glass open\n      hood at 4ft');
    expect(errorsOf(source)).toEqual([]);
    const cabinet = compile(source).floors[0]!.items[0]!.item;
    expect(cabinet.fronts).toEqual(['doors', 'vent', 'glass', 'open']);
    const next = setOption(source, cabinet.statement, 'fronts', 'drawers door', 'ft').source;
    expect(next).toContain('style shaker fronts drawers door\n');
    expect(compile(next).floors[0]!.items[0]!.item.fronts).toEqual(['drawers', 'door']);
  });
  it('refuses a front that does not exist', () => {
    expect(errorsOf(kitchen('    counter against n fronts window')).join()).toContain('window');
  });
});

describe('cabinets around doors and windows', () => {
  const room = (lines: string) => compile(floorOf(`space "Bed" 14ft 12ft\n${lines}`, '30ft 20ft')).floors[0]!;
  const item = (layout: ReturnType<typeof room>, keyword: string) => layout.items.find(each => each.item.entry.keyword === keyword)!;
  it('cuts a full-wall wardrobe where a door is, on any wall', () => {
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const layout = room(`  door ${side} 3ft at 2ft\n  furniture\n    wardrobe fill against ${side}`), wardrobe = item(layout, 'wardrobe');
      expect(wardrobe.cuts, side).toHaveLength(1);
      expect(wardrobe.cuts[0]!.to - wardrobe.cuts[0]!.from).toBeCloseTo(3.3);
      expect(standingRects(wardrobe)).toHaveLength(2);
      // Nothing stands in front of the door.
      const door = layout.openings[0]!, along = side === 'n' || side === 's' ? 'x' : 'y', size = along === 'x' ? 'width' : 'height';
      for (const rect of standingRects(wardrobe)) expect(rect[along] >= door.end || rect[along] + rect[size] <= door.start, side).toBe(true);
    }
  });
  it('takes a door of the room next door into account', () => {
    const layout = compile(floorOf('space "A" 14ft 12ft\n  furniture\n    wardrobe fill against e\nspace "B" 10ft 12ft\n  door w 3ft', '30ft 20ft')).floors[0]!;
    expect(item(layout, 'wardrobe').cuts).toHaveLength(1);
  });
  it('lets a counter run under a window but cuts the cupboards above it', () => {
    const layout = room('  window n 4ft\n  fixtures\n    counter fill against n\n    uppercabinet fill against n');
    expect(item(layout, 'counter').cuts).toEqual([]);
    expect(item(layout, 'uppercabinet').cuts).toHaveLength(1);
  });
  it('gives a wardrobe its own bays and top cupboards', () => {
    const layout = room('  furniture\n    wardrobe fill against n loft fronts hanging mirror drawers carousel');
    expect(item(layout, 'wardrobe').item).toMatchObject({ loft: 2, fronts: ['hanging', 'mirror', 'drawers', 'carousel'] });
    expect(errorsOf(floorOf('space "Bed" 14ft 12ft\n  furniture\n    wardrobe against n fronts vent', '30ft 20ft')).join()).toContain('vent');
  });
});

describe('a microwave on a counter', () => {
  const stands = (body: string) => compile(floorOf(`space "K" 14ft 12ft\n  fixtures\n${body}`, '30ft 20ft')).floors[0]!.items.find(i => i.item.entry.keyword === 'microwave')!.stands;
  it('sits on the counter under it, else hangs on its own', () => {
    expect(stands('    counter fill against w\n      microwave at 0ft 0ft')).toBe(3);
    expect(stands('    counter fill against w\n    microwave against w')).toBe(3);
    expect(stands('    microwave against n')).toBeNull();
  });
});

describe('a room under a stair', () => {
  const built = compile(floorOf('stair "S" 5ft 15ft\n  . up n\n  space "WC" kind bath\n    door e 2ft6in at 1ft\n    fixtures\n      toilet against n\nspace "Hall" fill fill', '30ft 20ft'));
  const layout = built.floors[0]!;
  it('fills the high part as a room of its own, sharing the stair walls', () => {
    const under = layout.spaces.find(placed => placed.space.label === 'WC')!, stair = layout.spaces[under.beneath!]!;
    expect(under.space.roomKind).toBe('bath');
    expect([under.x, under.y, under.width]).toEqual([stair.x, stair.y, stair.width]);
    expect(under.height).toBeLessThan(stair.height);
    expect(built.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  });
  it('takes its own door and fixtures', () => {
    const index = layout.spaces.findIndex(placed => placed.space.label === 'WC');
    expect(layout.openings.find(placed => placed.spaceIndex === index)?.opening.height).toBe(6.5);
    expect(layout.items.find(placed => placed.item.entry.keyword === 'toilet')?.spaceIndex).toBe(index);
    expect(layout.underWalls.length).toBeGreaterThan(0);
  });
});


describe('a floor\'s walls, on one line or a value a line', () => {
  const floor = (lines: string) => compile(`plot 50ft 50ft\n  floor "G" 30ft 20ft\n${lines}\n    space "A" fill fill\n`);
  const of = (lines: string) => { const built = floor(lines), plate = built.floors[0]!.floor; return [plate.exteriorWalls.n, plate.exteriorWalls.s, plate.storeyHeight, built.diagnostics.filter(d => d.severity === 'error').length]; };
  it('reads both forms alike', () => {
    expect(of('    . wall all 6in 14ft')).toEqual([0.5, 0.5, 14, 0]);
    expect(of('    . wall\n      . sides all\n      . thickness 6in\n      . height 14ft')).toEqual([0.5, 0.5, 14, 0]);
    expect(of('    . wall 6in')).toEqual([0.5, 0.5, 10, 0]);
    expect(of('    . wall s 1ft')).toEqual([0.75, 1, 10, 0]);
    expect(of('    . wall\n      . height 12ft')).toEqual([0.75, 0.75, 12, 0]);
  });
  it('says what is missing or unknown', () => {
    expect(floor('    . wall all').diagnostics.map(d => d.message).join()).toContain('needs a thickness or a height');
    expect(floor('    . wall\n      . depth 6in').diagnostics.map(d => d.message).join()).toContain('is not part of "wall"');
  });
  it('changes one value keeping the way it was written', () => {
    const change = (lines: string, name: string, value: string | null) => {
      const source = `plot 50ft 50ft\n  floor "G" 30ft 20ft\n${lines}\n`;
      return setSettingValue(source, parseSource(source).statements[0]!.children[0]!.children[0]!, name, value, 'ft').source.split('\n').slice(2, -1);
    };
    expect(change('    . wall 9in', 'sides', 'all')).toEqual(['    . wall all 9in']);
    expect(change('    . wall all 9in', 'height', '12ft')).toEqual(['    . wall all 9in 12ft']);
    expect(change('    . wall all 9in 12ft', 'thickness', null)).toEqual(['    . wall', '      . sides all', '      . height 12ft']);
    expect(change('    . wall\n      . thickness 9in', 'sides', 'n')).toEqual(['    . wall', '      . sides n', '      . thickness 9in']);
  });
});

describe('every value can be written by name', () => {
  it('has an own-line form for every value of every keyword, and of every option', () => {
    for (const spec of KEYWORDS) {
      for (const value of spec.positional.filter(each => !each.repeat)) expect(spec.props.some(prop => prop.name === value.name || prop.aliases?.includes(value.name)), `${spec.name} ${value.name}`).toBe(true);
      for (const prop of spec.props) expect(valuesSpec(prop).props.map(each => each.name)).toEqual(prop.values.map(each => each.name));
    }
  });
});
