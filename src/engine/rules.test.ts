import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../templates.ts';
import { lint } from '../lib/lint.ts';
import { toJson } from '../lib/export.ts';
import { compile } from './compile.ts';
import { ADJACENCY_FINE, ADJACENCY_NEVER, designRules, type DiagnosticCode } from './rules.ts';

const roomWith = (items: string, size = '20ft 16ft'): string =>
  `plot 40ft 30ft\n  floor "G" ${size}\n    space "A" fill fill\n${items.split('\n').map(line => `      ${line}`).join('\n')}\n`;
const furnished = (items: string, size?: string): string => roomWith(`furniture\n${items.split('\n').map(line => `  ${line}`).join('\n')}`, size);
const fitted = (items: string): string => roomWith(`. kind kitchen\nfixtures\n${items.split('\n').map(line => `  ${line}`).join('\n')}`);
const coded = (source: string, code: DiagnosticCode): { line: number; message: string }[] =>
  compile(source).diagnostics.filter(diagnostic => diagnostic.code === code).map(({ line, message }) => ({ line, message }));

describe('items never overlap', () => {
  it('two sofas in one spot warn once, on the later one, naming both', () => {
    const source = furnished('sofa "Sofa 1" against w\nsofa "Sofa 2" against w');
    const found = coded(source, 'item-overlap');
    expect(found).toHaveLength(1);
    expect(found[0]?.line).toBe(5);
    expect(found[0]?.message).toMatch(/^"Sofa 2" overlaps "Sofa 1" \(3′-0″ × 7′-0″\)/);
    expect(compile(source).diagnostics.find(diagnostic => diagnostic.code === 'item-overlap')?.severity).toBe('warn');
  });
  it('. overlap ok on either keeps it, inline or on its own line', () => {
    expect(coded(furnished('sofa "Sofa 1" against w\nsofa "Sofa 2" against w\n  . overlap ok'), 'item-overlap')).toEqual([]);
    expect(coded(furnished('sofa "Sofa 1" against w overlap ok\nsofa "Sofa 2" against w'), 'item-overlap')).toEqual([]);
  });
  it('touching is not overlapping', () => {
    expect(coded(furnished('sofa 3seater against n at 0ft\nsofa 3seater against n at 7ft'), 'item-overlap')).toEqual([]);
  });
  it('a rug, a painting above, a seat under a table and things inside an L sofa are fine', () => {
    expect(coded(furnished('sofa against w\nrug at 0ft 4ft size 8ft 5ft\npainting against w\ntable at 5ft 1ft\nchair at 6ft 3.5ft\nsofa "Corner" style lshape against se\ncoffeetable at 1ft 1ft from se'), 'item-overlap')).toEqual([]);
  });
  it('fittings in a counter, cabinets above it and two runs meeting in a corner are fine', () => {
    expect(coded(fitted('counter fill against n\n  sink at 2ft\nstove against n at 8ft\nuppercabinet fill against n\nhood against n at 8ft\nmicrowave against n at 12ft\ncounter fill against e'), 'item-overlap')).toEqual([]);
  });
  it('a fitting half off its counter, or a fridge across a corner run, is not', () => {
    expect(coded(fitted('counter 6ft 2ft against n at 0ft\nfridge against n at 5ft'), 'item-overlap')).toHaveLength(1);
    expect(coded(fitted('counter fill against n\nfridge against e at 1ft'), 'item-overlap')).toHaveLength(1);
  });
  it('copies that run out of wall say so once', () => {
    const found = coded(furnished('chair against n align start count 12', '12ft 10ft'), 'item-overlap');
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toMatch(/^The 12 copies of "Chair" overlap one another/);
  });
  it('lint and the JSON export carry the code', () => {
    const source = furnished('sofa "Sofa 1" against w\nsofa "Sofa 2" against w');
    expect(lint(source, { format: false }).problems.find(problem => problem.code === 'item-overlap')?.line).toBe(6);
    expect(toJson(compile(source)).problems.filter(problem => problem.code === 'item-overlap')).toHaveLength(1);
  });
});

describe('nothing stands in a door\'s keep-clear zone', () => {
  const doorAnd = (door: string, item: string): string => roomWith(`${door}\nfurniture\n  ${item}`);
  const chair = 'armchair at 1ft 2.75ft from sw';
  it('a hinged door keeps its swing free; a sliding or outward one the usual 2ft6in', () => {
    const found = coded(doorAnd('door s 3ft at 1ft', chair), 'door-zone');
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toMatch(/^"Armchair" stands in the way of the door on the south wall of "A": keep 3′-0″ free inside it \(the door swings that far\)/);
    expect(compile(doorAnd('door s 3ft at 1ft', chair)).diagnostics.find(diagnostic => diagnostic.code === 'door-zone')?.severity).toBe('warn');
    expect(coded(doorAnd('door s 3ft at 1ft style sliding', chair), 'door-zone')).toEqual([]);
    expect(coded(doorAnd('door s 3ft at 1ft swing out', chair), 'door-zone')).toEqual([]);
  });
  it('clear 0 allows it, and a shower tray is what a shower door opens onto', () => {
    expect(coded(doorAnd('door s 3ft at 1ft', `${chair} clear 0`), 'door-zone')).toEqual([]);
    expect(coded(roomWith('. kind bath\ndoor s 3ft at 1ft\nfixtures\n  shower at 1ft 0ft from sw'), 'door-zone')).toEqual([]);
  });
  it('a closet too shallow to walk into keeps only the swing free', () => {
    const closet = (door: string): string => `plot 40ft 30ft\n  floor "G" 20ft 16ft\n    space "C" 6ft 4ft\n      ${door}\n      furniture\n        wardrobe against n`;
    expect(coded(closet('door s 2ft6in'), 'door-zone')).toHaveLength(1);
    expect(coded(closet('door s 2ft6in style bifold'), 'door-zone')).toEqual([]);
  });
});

describe('the layout slides an item placed by its wall to the nearest free spot', () => {
  const itemsOf = (source: string): { label: string; x: number; y: number }[] =>
    (compile(source).floors[0]?.items ?? []).map(placed => ({ label: placed.item.label, x: Math.round(placed.rect.x * 100) / 100, y: Math.round(placed.rect.y * 100) / 100 }));
  const designFindings = (source: string): string[] => compile(source).diagnostics.filter(diagnostic => diagnostic.code).map(diagnostic => diagnostic.message);
  it('a nightstand written against the bed wall moves beside the bed, and says so', () => {
    const source = roomWith('furniture\n  bed king against n at 4.5ft\n  nightstand against n');
    expect(designFindings(source)).toEqual([]);
    const bed = itemsOf(source)[0], nightstand = itemsOf(source)[1];
    expect(nightstand?.x).toBeCloseTo((bed?.x ?? 0) + 6.33, 2);
    expect(compile(source).diagnostics.find(diagnostic => diagnostic.severity === 'info' && diagnostic.line === 5)?.message).toMatch(/^"Nightstand" is moved .* along the north wall of "A" to stand clear/);
  });
  it('an item placed with at never moves: it warns instead', () => {
    const source = roomWith('furniture\n  bed king against n at 4.5ft\n  nightstand against n at 5ft');
    expect((itemsOf(source)[1]?.x ?? 0) - (itemsOf(source)[0]?.x ?? 0)).toBeCloseTo(0.5, 2);
    expect(coded(source, 'item-overlap')).toHaveLength(1);
  });
  it('a sideboard centred on a door wall slides out of the door\'s swing; a row lines up past the door', () => {
    expect(designFindings(roomWith('door n 3ft\nfurniture\n  sideboard against n'))).toEqual([]);
    expect(designFindings(roomWith('door s 3ft at 0ft\nfurniture\n  chair against s align start count 3'))).toEqual([]);
  });
  it('with no free spot along its wall it stays where written and warns', () => {
    const source = `plot 40ft 30ft\n  floor "G" 8ft 10ft\n    space "A" fill fill\n      furniture\n        sofa "Sofa 1" 3seater against n\n        sofa "Sofa 2" 3seater against n`;
    expect(coded(source, 'item-overlap')).toHaveLength(1);
  });
  it('is deterministic: the same plan always lands the same way', () => {
    const source = roomWith('door n 3ft\nfurniture\n  sideboard against n\n  armchair against n\n  plant against n');
    expect(itemsOf(source)).toEqual(itemsOf(source));
    expect(designFindings(source)).toEqual([]);
  });
});

describe('rooms open off the rooms they should', () => {
  // A hall with the front door, a dining room open to it, a kitchen open to the dining room, and a WC between.
  const house = (wc: string, more = ''): string => [
    'plot 40ft 30ft', '  floor "G" 30ft 20ft',
    '    space "Hall" 10ft 20ft', '      . at 0ft 0ft', '      door w 3ft entrance',
    '    space "Dining" 20ft 10ft', '      . at 10ft 10ft', '      open w',
    '    space "Kitchen" 14ft 10ft', '      . at 16ft 0ft', '      open s',
    '    space "WC" 6ft 10ft', '      . at 10ft 0ft', ...wc.split('\n').map(line => `      ${line}`),
    ...more.split('\n').filter(Boolean).map(line => `    ${line}`), '',
  ].join('\n');
  const findings = (source: string): { code: DiagnosticCode | undefined; line: number; message: string }[] =>
    compile(source).diagnostics.filter(diagnostic => diagnostic.code?.startsWith('adjacency')).map(({ code, line, message }) => ({ code, line, message }));
  it('a WC whose only door opens onto the dining room warns, on the room', () => {
    const found = findings(house('door s 2ft6in at 1ft'));
    expect(found).toEqual([{ code: 'adjacency-inside', line: 11, message: '"WC" (a bathroom) is reached only through "Dining": give it a door from a hall, the entry or another room.' }]);
  });
  it('a door from the hall or to the outdoors clears it; an open wall is a way in, a glass one is not', () => {
    expect(findings(house('door s 2ft6in at 1ft\ndoor w 2ft6in at 3ft'))).toEqual([]);
    expect(findings(house('door s 2ft6in at 1ft\ndoor n 2ft6in'))).toEqual([]);
    expect(findings(house('open s 3ft at 1ft')).map(found => found.code)).toEqual(['adjacency-inside']);
    expect(findings(house('door s 2ft6in at 1ft\nglass w')).map(found => found.code)).toEqual(['adjacency-inside']);
  });
  it('a bath door straight onto a kitchen warns on the door; when that is its only way in, only the first rule speaks', () => {
    const onto = findings(house('door w 2ft6in at 3ft\ndoor e 2ft6in at 3ft'));
    expect(onto).toEqual([{ code: 'adjacency-opens-onto', line: 14, message: '"WC" (a bathroom) opens straight onto "Kitchen" (a kitchen) through the door on its east wall: open it onto a hall or lobby instead.' }]);
    expect(findings(house('door e 2ft6in at 3ft')).map(found => found.code)).toEqual(['adjacency-inside']);
  });
  it('a shower room behind the WC is not told again: fixing the WC fixes both', () => {
    const behind = 'space "Shower room" 6ft 4ft\n  . at 10ft 0ft\n  . kind bath\n  door s 2ft6in';
    const source = house('door s 2ft6in at 1ft', behind).replace('space "WC" 6ft 10ft\n      . at 10ft 0ft', 'space "WC" 6ft 6ft\n      . at 10ft 4ft');
    expect(findings(source).map(found => found.message.slice(0, 4))).toEqual(['"WC"']);
  });
  it('a pantry off the kitchen, and an en-suite or walk-in off a bedroom, are fine; a kitchen off a bedroom is not', () => {
    const pantry = house('door e 2ft6in at 3ft').replace('    space "WC" 6ft 10ft', '    space "Pantry" 6ft 10ft');
    expect(findings(pantry)).toEqual([]);
    const suite = (kind: string): string => house('door w 2ft6in at 3ft').replace('space "Kitchen" 14ft 10ft', 'space "Bedroom" 14ft 10ft').replace('      open s\n', '      door s 3ft at 1ft\n').replace('space "WC" 6ft 10ft\n      . at 10ft 0ft\n      door w 2ft6in at 3ft', `space "${kind}" 6ft 10ft\n      . at 10ft 0ft\n      door e 2ft6in at 3ft`);
    expect(findings(suite('Ensuite'))).toEqual([]);
    expect(findings(suite('Walk-in closet'))).toEqual([]);
    expect(findings(suite('Kitchenette')).map(found => found.code)).toEqual(['adjacency-inside']);
  });
  it('lint and the JSON export carry the codes', () => {
    const source = house('door s 2ft6in at 1ft');
    expect(lint(source, { format: false }).problems.find(problem => problem.code === 'adjacency-inside')?.line).toBe(12);
    expect(toJson(compile(source)).problems.filter(problem => problem.code === 'adjacency-inside')).toHaveLength(1);
  });
  it('no pair the rules call fine is also one they forbid', () => {
    for (const fine of ADJACENCY_FINE) for (const room of fine.rooms) for (const host of fine.hosts)
      expect(ADJACENCY_NEVER.some(never => never.relation === fine.relation && never.rooms.includes(room) && never.hosts.includes(host)), `${room} in ${host}`).toBe(false);
  });
});

describe('the plans that ship keep the design rules', () => {
  const examples = readdirSync('examples').map(name => [name, readFileSync(`examples/${name}`, 'utf8')] as const);
  it.each([...TEMPLATES.map(template => [template.id, template.source] as const), ...examples])('%s', (_name, source) => {
    expect(compile(source).diagnostics.filter(diagnostic => diagnostic.code).map(diagnostic => `${diagnostic.line + 1}: ${diagnostic.message}`)).toEqual([]);
  });
});

describe('designRules', () => {
  it('words every rule the compiler checks, by its code', () => {
    const rules = designRules();
    for (const code of ['item-overlap', 'door-zone', 'adjacency-inside', 'adjacency-opens-onto'] satisfies DiagnosticCode[]) expect(rules.some(rule => rule.includes(`(${code})`)), code).toBe(true);
  });
});
