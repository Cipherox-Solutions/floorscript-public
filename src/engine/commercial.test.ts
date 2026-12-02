import { describe, expect, it } from 'vitest';
import { compile } from './compile.ts';
import { headroomUnder, steepestSlope } from './stairs.ts';

const mall = (ground: string, upper = ''): string => `plot 140ft 100ft
  building "Mall"
    . construction concrete
    floor "Ground" 120ft 80ft
      . height 15ft
${ground}
    floor "Level 1" 120ft 80ft
      . height 15ft
${upper}`;

// The stair's own problems; the design rules (coded) are tested in rules.test.ts and ruleCheck.test.ts.
const problems = (source: string): string[] => compile(source).diagnostics.filter(each => each.severity !== 'info' && !each.code).map(each => each.message);

describe('escalator', () => {
  it('climbs at 30° between level ends, with glass balustrades', () => {
    const compiled = compile(mall('      stair "Escalator" 5ft 45ft\n        . type escalator\n        . up n\n        open e\n        open w'));
    const [stair] = compiled.floors[0]?.stairs ?? [];
    expect(stair?.plan.type).toBe('escalator');
    expect(stair?.plan.landings.map(landing => landing.height)).toEqual([0, 15]);
    // 15ft at 30° is 26ft of incline: twenty 400 mm steps.
    expect(stair?.plan.risers).toBe(20);
    expect(compiled.floors[0]?.spaces[0]?.space.stairRail).toBe('glass');
    expect(problems(mall('      stair "Escalator" 5ft 45ft\n        . type escalator\n        . up n')).filter(each => each.includes('Escalator'))).toEqual([]);
  });

  it('warns when it is too short or too narrow for the climb, not about riser height', () => {
    const found = problems(mall('      stair "Escalator" 3ft 30ft\n        . type escalator\n        . up n')).filter(each => each.includes('"Escalator"'));
    expect(found.join('\n')).toContain('needs 42′-0″ of length');
    expect(found.join('\n')).toContain('needs at least 4′-0″');
    expect(found.join('\n')).not.toContain('risers');
  });
});

describe('ramp', () => {
  const ramp = (size: string, lines = ''): string => mall(`      stair "Ramp" ${size}\n        . type ramp\n        . up e${lines}`);
  const forCars = '\n        . for cars';
  const plan = (source: string) => compile(source).floors[0]?.stairs[0]?.plan;
  const own = (source: string): string => problems(source).filter(each => each.includes('"Ramp"')).join('\n');

  it('takes cars up a storey at no more than 1:6, easing in at half the slope at each end', () => {
    const source = ramp('116ft 12ft', forCars);
    const found = plan(source);
    if (!found) throw new Error('No ramp.');
    expect(found.landings.map(landing => landing.height)).toEqual([0, 15]);
    expect(found.treads).toEqual([]);
    const [first, main, last] = found.inclines.map(incline => ({ run: incline.run, slope: (incline.h1 - incline.h0) / incline.run, top: incline.h1 }));
    expect(found.inclines).toHaveLength(3);
    expect(first?.run).toBe(8);
    expect(first?.slope).toBeCloseTo((main?.slope ?? 0) / 2);
    expect(last?.top).toBe(15);
    expect(steepestSlope(found)).toBeLessThanOrEqual(1 / 6);
    expect(own(source)).toBe('');
  });

  it('warns when a car ramp is too steep or too narrow for its lane', () => {
    expect(own(ramp('80ft 12ft', forCars))).toContain('a ramp for cars is at most 1:6');
    expect(own(ramp('116ft 8ft', forCars))).toContain('needs at least 10′-0″');
  });

  it('gives people a level rest after every 2ft6in of rise, at no more than 1:12', () => {
    const found = plan(ramp('116ft 5ft'));
    // 15ft of rise: six runs, five rests between them and a level end at each end.
    expect(found?.inclines).toHaveLength(6);
    expect(found?.landings).toHaveLength(7);
    expect(own(ramp('116ft 5ft'))).toContain('a ramp for people is at most 1:12, which with its level ends needs 215′-0″');
  });

  it('is higher overhead toward its top, so what stands under it is checked against the slope', () => {
    const found = plan(ramp('116ft 12ft', forCars));
    if (!found) throw new Error('No ramp.');
    const under = (incline: number): number => {
      const [x, y] = found.inclines[incline]?.outline[0] ?? [0, 0];
      return headroomUnder(found, { x: x + 0.5, y: y + 2, width: 1, height: 1 });
    };
    expect(under(2)).toBeGreaterThan(under(0) + 10);
  });

  it('keeps for to ramps and refuses steps on one', () => {
    expect(problems(mall('      stair "Stair" 4ft 20ft' + forCars)).join('\n')).toContain('for is for a ramp');
    expect(problems(ramp('116ft 12ft', forCars + '\n        . steps 12')).join('\n')).toContain('A ramp has no steps');
  });
});

describe('commercial rooms and fit-out', () => {
  it('reads shops, food courts, plant rooms, lifts and car parks from their names', () => {
    const compiled = compile(mall('      space "Shop 1" 30ft 50ft\n      space "Food court" 40ft 50ft\n      space "Plant room" 12ft 12ft\n      space "Lift" 8ft 8ft\n      space "Car park" fill fill'));
    expect(compiled.floors[0]?.spaces.map(placed => placed.space.roomKind)).toEqual(['retail', 'food', 'plant', 'lift', 'garage']);
  });

  it('fits a shop out without warnings, and warns about a checkout in a bedroom', () => {
    const shop = '      space "Shop" 40ft 50ft\n        fixtures\n          checkout against s\n          gondola count 3 gap 4ft\n          rack against e\n          display against n';
    expect(problems(mall(shop)).filter(each => each.includes('usually goes'))).toEqual([]);
    expect(problems(mall('      space "Bedroom" 14ft 14ft\n        fixtures\n          checkout against s')).join('\n')).toContain('Checkout usually goes in a shop or a restaurant or food court');
  });

  it('lays a row of parking bays with cars in a car park', () => {
    const compiled = compile(mall('      space "Car park" 100ft 60ft\n        fixtures\n          bay against n align start count 10\n          car against n align start count 10'));
    expect(compiled.floors[0]?.items.filter(placed => placed.item.entry.keyword === 'bay')).toHaveLength(10);
    expect(compiled.diagnostics.filter(each => each.severity === 'error')).toEqual([]);
  });

  it('parks a row written with at and count one car per bay, each gap after the one before', () => {
    const compiled = compile(mall('      space "Car park" 100ft 60ft\n        fixtures\n          bay against n align start count 5\n          car against n at 1ft3in gap 2ft6in count 5\n            . overlap ok'));
    const cars = (compiled.floors[0]?.items ?? []).filter(placed => placed.item.entry.keyword === 'car');
    const starts = cars.map(placed => placed.rect.x - (compiled.floors[0]?.spaces[0]?.clear.x ?? 0));
    expect(starts.map(start => Number(start.toFixed(2)))).toEqual([1.25, 10.25, 19.25, 28.25, 37.25]);
  });
});

describe('lift shaft', () => {
  const lifts = (upperAt: string): string => mall('      space "Lift A" 8ft 8ft\n        . at 40ft 20ft', `      space "Lift A" 8ft 8ft\n        . at ${upperAt}`);
  it('passes when the lift stands on the same spot on each floor', () => {
    expect(problems(lifts('40ft 20ft')).filter(each => each.includes('shaft'))).toEqual([]);
  });
  it('warns when it moves between floors', () => {
    expect(problems(lifts('44ft 20ft')).join('\n')).toContain('"Lift A" on "Level 1" is not over the same lift on "Ground"');
  });
});

describe('regular column grid', () => {
  const office = (grid: string, extra = ''): string => `plot 140ft 100ft
  building "Office"
    . construction concrete
    columns 24in ${grid}
    floor "L1" 120ft 75ft
      . height 14ft${extra}
      space "Open office" fill fill
        window n 100ft
      stair "Stair" 10ft 24ft
        . at 0ft 0ft
    floor "L2"
      . use "L1"
`;

  it('puts a column at every crossing, evened out to the outside walls, leaving out the stair', () => {
    const compiled = compile(office('grid 30ft 25ft'));
    const columns = compiled.floors[0]?.columns ?? [];
    expect(new Set(columns.map(([x]) => x.toFixed(2))).size).toBe(5);
    expect(new Set(columns.map(([, y]) => y.toFixed(2))).size).toBe(4);
    expect(columns).toHaveLength(19);
    expect(compiled.diagnostics.map(each => each.message)).toContain('1 grid column is left out where it falls in "Stair".');
  });

  it('lets slabs span the grid and walls stand on the frame', () => {
    expect(problems(office('grid 30ft 25ft')).filter(each => each.startsWith('Structure'))).toEqual([]);
    expect(problems(office('span 30ft')).filter(each => each.startsWith('Structure')).length).toBeGreaterThan(0);
  });

  it('takes columns behind a curtain wall without a window warning', () => {
    expect(problems(office('grid 30ft 25ft')).join('\n')).toContain('A building column lands in this window');
    expect(problems(office('grid 30ft 25ft', '\n      . cladding glass')).join('\n')).not.toContain('lands in this window');
  });

  it('refuses a grid narrower than two columns', () => {
    expect(problems(office('grid 3ft')).join('\n')).toContain('grid needs a spacing wider than two columns');
  });

  it('numbers its lines west to east and letters them north to south, naming each column by its crossing', () => {
    const compiled = compile(office('grid 30ft 25ft'));
    expect(compiled.floors[1]?.gridLines?.x.map(line => line.name)).toEqual(['1', '2', '3', '4', '5']);
    expect(compiled.floors[1]?.gridLines?.y.map(line => line.name)).toEqual(['A', 'B', 'C', 'D']);
    expect(compiled.loads.map(load => load.name)).toContain('B3');
    // A1 stands in the stair.
    expect(compiled.loads.map(load => load.name)).not.toContain('A1');
  });
});

describe('column sizes', () => {
  // Eight storeys on 24in columns: the inner lines B and C carry more than 24in holds (about 346 t).
  const tower = (lines = '', grid = 'grid 30ft 25ft'): string => `plot 140ft 100ft
  building "Office"
    . construction concrete
    columns 24in ${grid}${lines}
    floor "L1" 120ft 75ft
      . height 12ft
      space "Open office" fill fill
    floor "L2"
      . use "L1"
      . repeat 7
`;
  const overloaded = (source: string): string[] => problems(source).filter(each => each.includes('carries about')).map(each => /Column "(\w+)"/.exec(each)?.[1] ?? '');
  const sizeOf = (source: string, name: string): number | undefined => compile(source).loads.find(load => load.name === name)?.size;

  it('lets larger columns on the loaded grid lines carry what 24in cannot', () => {
    expect(overloaded(tower())).toEqual(['B2', 'C2', 'B3', 'B4', 'C4']);
    const source = tower('\n    column "B" size 30in\n    column "C" size 30in');
    expect(overloaded(source)).toEqual([]);
    expect(sizeOf(source, 'B2')).toBe(2.5);
    expect(sizeOf(source, 'A2')).toBe(2);
    const floor = compile(source).floors[0];
    expect(floor?.columnSizes.filter(size => size === 2.5)).toHaveLength(10);
  });

  it('sizes one crossing or a numbered line, the later line winning', () => {
    const source = tower('\n    column "3" size 30in\n    column "C3" size 36in');
    expect(sizeOf(source, 'A3')).toBe(2.5);
    expect(sizeOf(source, 'C3')).toBe(3);
    expect(sizeOf(source, 'C2')).toBe(2);
  });

  it('gives a written column its own size, checked against its own load', () => {
    const source = tower('\n    column "X1" 75ft 45ft size 12in');
    expect(sizeOf(source, 'X1')).toBe(1);
    expect(overloaded(source)).toContain('X1');
  });

  it('refuses a grid name that is not on the grid, a size too big for it, and grid names without a regular grid', () => {
    expect(problems(tower('\n    column "E" size 30in')).join('\n')).toContain('No grid line or column "E" in "Office": its lines run 1–5 west to east and A–D north to south');
    expect(problems(tower('\n    column "B" size 13ft')).join('\n')).toContain('too big for this grid');
    expect(problems(tower('\n    column "B" size 30in', 'span 15ft')).join('\n')).toContain('"Office" has no regular grid');
    expect(problems(tower('\n    column "B"')).join('\n')).toContain('needs x y, or a size');
  });

  it('warns when the crossing it sizes is left out', () => {
    const source = `plot 140ft 100ft
  building "Office"
    . construction concrete
    columns 24in grid 30ft 25ft
    column "A1" size 30in
    floor "L1" 120ft 75ft
      space "Open office" fill fill
      stair "Stair" 10ft 24ft
        . at 0ft 0ft
`;
    expect(problems(source).join('\n')).toContain('Grid column A1 is left out where it falls in "Stair"');
  });
});
