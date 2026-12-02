import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../templates.ts';
import { ALIKE_ALL_ROUND, CATALOG, familyOf, hasFront, ROOM_KINDS, ROOM_SUBKINDS, subkindFromName } from './catalog.ts';
import { compile } from './compile.ts';
import { parseSource } from './parse.ts';
import { effectiveRules, readRules } from './ruleLanguage.ts';
import { BUILT_IN_RULES, RULE_SET_TEXT } from './ruleSets.ts';

const read = (text: string) => readRules(parseSource(text).statements);
/** One floor; `body` is indented under it. */
const plan = (body: string, rules = ''): string =>
  `plot 50ft 40ft\n  floor "G" 30ft 20ft\n${body.split('\n').map(line => `    ${line}`).join('\n')}\n${rules}`;
const coded = (source: string, code: string): string[] => compile(source).diagnostics.filter(each => each.code === code).map(each => `${each.severity} ${each.line + 1}: ${each.message}`);
const ruleFindings = (source: string): string[] => compile(source).diagnostics.filter(each => each.code && /-/.test(each.code) && !['item-overlap', 'door-zone', 'adjacency-inside', 'adjacency-opens-onto'].includes(each.code)).map(each => each.code ?? '');

describe('the rule language', () => {
  it('reads subjects, levels, messages, have, and / or, and floor scopes', () => {
    const { sets, problems } = read(`rules "mine"
  space kind bedroom bath
    - open-in room error "No bedroom through a bedroom"
    - next-to bath or has tub preferred
    - have fridge error
  furniture kind bed
    - against wall and not against window preferred
  on upper
    space kind bath
      - open-in kitchen error
`);
    expect(problems).toEqual([]);
    const rules = sets[0]?.rules ?? [];
    expect(rules.map(rule => `${rule.id} ${rule.level}`)).toEqual([
      'bedroom-bath-open-in-room error', 'bedroom-bath-next-to-bath-or-has-tub preferred', 'bedroom-bath-have-fridge error',
      'bed-against-wall-and-not-against-window preferred', 'upper-bath-open-in-kitchen error',
    ]);
    expect(rules[0]?.message).toBe('No bedroom through a bedroom');
    expect(rules[1]?.alternatives.map(group => group.map(condition => condition.relation))).toEqual([['next-to'], ['has']]);
    expect(rules[2]?.subject).toMatchObject({ type: 'item', item: { keywords: ['fridge'], layers: ['fixtures'] }, inside: { kinds: ['bedroom', 'bath'] } });
    expect(rules[3]?.alternatives[0]?.map(condition => `${condition.negated ? 'not ' : ''}${condition.relation} ${condition.words.join(' ')}`)).toEqual(['against wall', 'not against window']);
    expect(rules[4]?.scope).toEqual({ kind: 'upper' });
  });

  it('a rule with no level is a warning', () => {
    const rule = read('rules "x"\n  furniture kind bed\n    - against wall\n').sets[0]?.rules[0];
    expect(rule?.level).toBe('warn');
    expect(rule?.subject).toMatchObject({ type: 'item', item: { keywords: ['bed'] } });
  });

  it('a subject says what it is: a space kind, a space by name, furniture or a fixture', () => {
    const { sets, problems } = read('rules "x"\n  space kind plant\n    - open-in shared ok\n  furniture kind plant\n    - against window preferred\n  space named "My Living"\n    - has sofa preferred\n  fixture kind fridge\n    - against wall preferred\n  space kind stair\n    - rises-to shared preferred\n  space\n    - open-in any ok\n');
    expect(problems).toEqual([]);
    expect(sets[0]?.rules.map(rule => `${rule.subject.type} ${rule.id}`)).toEqual([
      'room plant-open-in-shared', 'item plant-against-window', 'room space-named-my-living-has-sofa', 'item fridge-against-wall', 'stair stair-rises-to-shared', 'room space-open-in-any',
    ]);
  });

  it('says what is wrong with a rule, on its line', () => {
    const { problems } = read('rules "x"\n  sofaa\n    - against wall\n  space kind bedroom\n    - error\n  space kind bath\n    - have dragon error\n  kitchen\n    - open-in room error\n  furniture kind fridge\n    - against wall\n  space kind attic\n    - open-in shared ok\n  space "Den"\n    - open-in shared ok\n');
    expect(problems.map(problem => `${problem.line + 1}: ${problem.message}`)).toEqual([
      '2: "sofaa" is not a rule subject: write space kind kitchen, space named "My living", space, furniture kind sofa, fixture kind fridge, door, entrance, window, floor or building.',
      '5: A rule needs a relation:  - open-in shared preferred',
      '7: have needs an item after it (fridge, sofa, wardrobe…): "dragon" is not one.',
      '8: "kitchen" is a space kind: write space kind kitchen.',
      '10: fridge is a fixture: fixture kind fridge.',
      expect.stringMatching(/^12: "attic" is not a space kind: kitchen, kitchenette/),
      '14: write space kind KIND, space named "NAME", or space alone for every space: space named "Den".',
    ]);
  });

  it('every built-in set parses', () => {
    expect(BUILT_IN_RULES.map(set => set.name)).toEqual(Object.keys(RULE_SET_TEXT));
  });

  it('every example and template writes its rules in the language', () => {
    const sources = [...TEMPLATES.map(template => [template.name, template.source]), ...readdirSync('examples').map(name => [name, readFileSync(`examples/${name}`, 'utf8')])];
    const problems = sources.flatMap(([name, source]) => read(source ?? '').problems.map(problem => `${name} ${problem.line + 1}: ${problem.message}`));
    expect(problems).toEqual([]);
    expect(compile(readFileSync('examples/30-rules.pac', 'utf8')).preferences).toMatchObject({ met: 11, total: 12 });
  });

  it('a plan picks sets, overrides a built-in rule by writing it again, and turns one off', () => {
    const written = read('rules feng-shui\nrules "residential"\n  space kind bedroom bath closet\n    - open-in room warn\n  space kind bedroom\n    - next-to bath off\n');
    const { rules, unknown } = effectiveRules(BUILT_IN_RULES, written, ['residential']);
    expect(unknown).toEqual([]);
    const ids = rules.map(rule => rule.id);
    expect(ids).toContain('stair-not-open-in-any');
    expect(ids).toContain('bed-not-faces-door');
    expect(ids).not.toContain('bedroom-next-to-bath');
    expect(ids).not.toContain('kitchen-open-in-room');
    expect(rules.find(rule => rule.id === 'bedroom-bath-closet-open-in-room')?.level).toBe('warn');
  });
});

describe('checking a plan', () => {
  const rooms = (bed2Door: string): string => plan(`space "Hall" 10ft fill
  door s 3ft entrance
space "Bed 1" 10ft fill
  door w 3ft at 2ft
space "Bed 2" 10ft fill
  ${bed2Door}`);

  it('a bedroom entered through another bedroom is an error, on both', () => {
    expect(coded(rooms('door w 3ft at 2ft'), 'bedroom-bath-closet-open-in-room')).toEqual([
      'error 5: A private room must not be entered through another private room ("Bed 1": "Bed 2").',
      'error 7: A private room must not be entered through another private room ("Bed 2": "Bed 1").',
    ]);
  });

  it('an en-suite bath may open into its bedroom', () => {
    const source = plan('space "Hall" 10ft fill\n  door s 3ft entrance\nspace "Bed" 10ft fill\n  door w 3ft at 2ft\nspace "Ensuite" 10ft fill\n  . kind bath\n  door w 3ft at 2ft');
    expect(ruleFindings(source)).toEqual([]);
  });

  it('the plan\'s own rule is not silenced by a built-in ok', () => {
    const source = plan('space "Hall" 10ft fill\n  door s 3ft entrance\nspace "Bed" 10ft fill\n  door w 3ft at 2ft\nspace "Ensuite" 10ft fill\n  . kind bath\n  door w 3ft at 2ft',
      'rules "mine"\n  space kind bedroom\n    - open-in bath error "No en-suites"\n');
    expect(coded(source, 'bedroom-open-in-bath')).toEqual(['error 5: No en-suites ("Bed": "Ensuite").']);
  });

  it('a kitchen opening into a bedroom is an error; commercial plans are not checked for it', () => {
    const source = plan('space "Kitchen" 15ft fill\n  door s 3ft entrance\nspace "Bed" fill fill\n  door w 3ft at 2ft');
    expect(ruleFindings(source)).toEqual(['kitchen-open-in-room']);
    expect(ruleFindings(`${source}rules commercial\n`)).toEqual([]);
  });

  it('a fridge in a bedroom is an error; in a kitchen it is not', () => {
    expect(ruleFindings(plan('space "Bed" fill fill\n  door s 3ft entrance\n  fixtures\n    fridge against n'))).toEqual(['bedroom-bath-closet-have-fridge']);
    expect(ruleFindings(plan('space "Kitchen" fill fill\n  door s 3ft entrance\n  fixtures\n    fridge against n'))).toEqual([]);
  });

  const stairs = (ground: string, upperVoid = '4ft 14ft'): string => `plot 50ft 40ft\n  floor "G" 30ft 20ft\n${ground}  floor "F" 30ft 20ft\n    void "Open" ${upperVoid}\n    space "Landing" fill fill\n      . kind hall\n`;
  it('a stair whose foot meets a wall is an error; with floor at its foot it is not', () => {
    expect(coded(stairs('    stair "S" 4ft 20ft\n      . up n\n    space "Living" fill fill\n'), 'stair-not-open-in-any')).toEqual([
      'error 3: A stair must arrive in a space, not at a wall ("S": its bottom opens into a wall, its top opens into a wall).',
    ]);
    expect(coded(stairs('    stair "S" 4ft 12ft\n      . at 0ft 4ft\n      . up s\n    space "Living" fill fill\n', '4ft 12ft\n      . at 0ft 4ft'), 'stair-not-open-in-any')).toEqual([]);
  });

  it('a door that swings over a stair is an error', () => {
    const source = plan('stair "S" 4ft 14ft\n  . up s\nspace "Store" 6ft 6ft\n  . at 4ft 0ft\n  door w 2ft6in at 1ft swing out\nspace "Hall" fill fill\n  . kind hall');
    expect(ruleFindings(source)).toContain('door-swing-into-stair');
  });

  it('scores preferences apart from the problems', () => {
    const source = plan('space "Living" fill fill\n  door s 3ft entrance\n  furniture\n    sofa against w\n    tv against e');
    const sofaFacesTv = compile(source).preferences;
    expect(sofaFacesTv).toMatchObject({ met: 1, total: 1, missed: [] });
    const facesAway = compile(plan('space "Living" fill fill\n  door s 3ft entrance\n  furniture\n    sofa against w\n    tv against n')).preferences;
    expect(facesAway.missed.map(missed => missed.code)).toEqual(['living-have-sofa-faces-tv']);
  });

  it('a rule on upper floors does not look at the ground floor', () => {
    const source = `plot 50ft 40ft\n  floor "G" 30ft 20ft\n    space "Bed" fill fill\n      door s 3ft entrance\n      fixtures\n        tub against n\n  floor "F" 30ft 20ft\n    space "Bed up" fill fill\n      . kind bedroom\n      fixtures\n        tub against n\nrules "residential"\n  on upper\n    space kind bedroom\n      - has tub error\n`;
    expect(coded(source, 'upper-bedroom-has-tub').map(each => each.split(':')[0])).toEqual(['error 8']);
  });

  it('a rule about a space by name wins over one about its kind, and a name nothing has is a warning', () => {
    const source = plan('space "Hall" 10ft fill\n  door s 3ft entrance\nspace "Bed" 10ft fill\n  door w 3ft at 2ft\nspace "Guest" 10ft fill\n  . kind bedroom\n  door w 3ft at 2ft',
      'rules "residential"\n  space named "guest"\n    - open-in room ok\n  space named "Attic"\n    - open-in shared preferred\n');
    // The ok allows the door Bed and Guest share, so neither is a fault.
    expect(coded(source, 'bedroom-bath-closet-open-in-room')).toEqual([]);
    expect(coded(source, 'space-named-attic-open-in-shared')).toEqual(['warn 14: Nothing in the plan is named "Attic": this rule checks nothing.']);
  });

  it('a space kind is the kind the plan writes, else the one its name reads as', () => {
    const source = plan('space "Lounge" fill fill\n  door s 3ft entrance\n  furniture\n    sofa against w\n    tv against n', 'rules "x"\n  space kind living\n    - has sofa error\n');
    expect(coded(source, 'living-has-sofa').length).toBe(1);
    expect(coded(source.replace('door s 3ft entrance', '. kind office\n      door s 3ft entrance'), 'living-has-sofa')).toEqual([]);
  });

  it('an unknown set or relation is an error on its line', () => {
    const errors = compile(plan('space "A" fill fill', 'rules luxury\nrules "x"\n  space\n    - floats-over pool\n')).diagnostics.filter(each => each.severity === 'error').map(each => `${each.line + 1}: ${each.message.slice(0, 40)}`);
    expect(errors).toEqual(['4: No rule set named luxury: pick residenti', '7: "floats-over" is not a relation yet: ope']);
  });
});

describe('narrower space kinds', () => {
  // A hall, a bedroom with a door off it, and a powder room that opens into the bedroom.
  const house = (rules: string): string => plan('space "Hall" 10ft fill\n  door s 3ft entrance\nspace "Bed" 10ft fill\n  door w 3ft at 2ft\nspace "Powder" 10ft fill\n  door w 3ft at 2ft', rules);

  it('reads a narrower kind from the name, and keeps its family for the catalog', () => {
    expect(['Powder room', 'Guest WC', 'Family lounge', 'Study', 'Main foyer', 'Master bath'].map(subkindFromName)).toEqual(['toilet', 'toilet', 'lounge', 'study', 'foyer', 'bath']);
    expect(familyOf('toilet')).toBe('bath');
    for (const kind of ROOM_SUBKINDS) expect(ROOM_KINDS).toContain(familyOf(kind));
    // A bed belongs in a bedroom, so a nursery takes it and a lounge does not.
    const misplaced = (kind: string): string[] => compile(plan(`space "Snug" 12ft 12ft\n  . kind ${kind}\n  door s 3ft entrance\n  furniture\n    bed against w`)).diagnostics.filter(each => /Bed/.test(each.message)).map(each => each.message);
    expect(misplaced('nursery')).toEqual([]);
    expect(misplaced('lounge')).toEqual(['Bed usually goes in a bedroom or an office; "Snug" is a lounge. Move it, or set  kind bedroom  on the room if that is what it is.']);
  });

  it('a rule about a family covers its narrower kinds, and one about a narrower kind does not cover the family', () => {
    expect(coded(house('rules "x"\n  space kind bath\n    - open-in bedroom error\n'), 'bath-open-in-bedroom').length).toBe(1);
    expect(coded(house('rules "x"\n  space kind toilet\n    - open-in bedroom error\n'), 'toilet-open-in-bedroom').length).toBe(1);
    const bath = house('rules "x"\n  space kind toilet\n    - open-in bedroom error\n').replace('space "Powder"', 'space "Bath"');
    expect(coded(bath, 'toilet-open-in-bedroom')).toEqual([]);
  });

  it('a relation word may be a narrower kind', () => {
    expect(coded(house('rules "x"\n  space kind bedroom\n    - has-inside toilet error\n  space kind bedroom\n    - next-to toilet error\n'), 'bedroom-next-to-toilet').length).toBe(1);
  });

  it('a narrower kind wins over its family, and a name over both', () => {
    const rules = 'rules "x"\n  space kind bath\n    - open-in bedroom error\n  space kind toilet\n    - open-in bedroom ok\n';
    expect(coded(house(rules), 'bath-open-in-bedroom')).toEqual([]);
    const named = `${rules}  space named "Powder"\n    - open-in bedroom error "named"\n`;
    expect(coded(house(named), 'space-named-powder-open-in-bedroom').length).toBe(1);
  });

  it('the only kind words that are also items are known: toilet and plant', () => {
    const items = new Set(CATALOG.map(entry => entry.keyword));
    expect(ROOM_SUBKINDS.filter(kind => items.has(kind))).toEqual(['toilet', 'plant']);
  });
});

describe('finishes', () => {
  const bath = (finish: string, rules: string): string => plan(`space "Hall" 10ft fill\n  door s 3ft entrance\nspace "Bath" 10ft fill\n${finish}  door w 3ft at 2ft`, rules);
  const mine = 'rules "mine"\n  space kind bath\n    finish\n      - floor carpet wood error "No carpet or wood in a bath"\n      - walls waterproof preferred\n';

  it('a finish rule reads the floor, its flooring zones, the walls and the ceiling a space writes', () => {
    expect(coded(bath('  finish carpet\n', mine), 'bath-finish-floor-carpet-wood')).toEqual(['error 5: No carpet or wood in a bath (The finish of "Bath": floor carpet).']);
    expect(coded(bath('  finish tile\n    flooring wood 4ft 4ft\n', mine), 'bath-finish-floor-carpet-wood').length).toBe(1);
    expect(coded(bath('  finish tile\n', mine), 'bath-finish-floor-carpet-wood')).toEqual([]);
    expect(compile(bath('  finish tile\n    wall all tile\n', mine)).preferences).toMatchObject({ met: 2, total: 2 });
  });

  it('a finish not written is none: it is never a material, and misses waterproof', () => {
    expect(coded(bath('', mine), 'bath-finish-floor-carpet-wood')).toEqual([]);
    const missed = compile(bath('', mine)).preferences?.missed.filter(each => each.code.includes('finish')).map(each => each.message);
    expect(missed).toContain('The finish of "Bath" has a floor of a waterproof material: no floor finish written.');
  });

  it('says where a finish rule goes and what it takes', () => {
    const errors = (rules: string): string[] => compile(bath('', rules)).diagnostics.filter(each => each.severity === 'error').map(each => each.message);
    expect(errors('rules "x"\n  finish\n    - floor tile\n')).toEqual(['finish goes under a space: space kind bath, then finish, then its rules.']);
    expect(errors('rules "x"\n  space\n    - floor tile\n')[0]).toMatch(/^floor is about a finish: write it under {2}finish {2}in a space/);
    expect(errors('rules "x"\n  space\n    finish\n      - ceiling carpet\n')[0]).toMatch(/^ceiling: "carpet" is not a ceiling material/);
    expect(errors('rules "x"\n  space\n    finish\n      - has sofa\n')).toEqual(['a finish takes floor, walls or ceiling:  - floor tile stone preferred']);
  });
});

describe('sides', () => {
  const kitchen = (fridge: string, more = ''): string => plan(`space "Kitchen" fill fill\n  door s 3ft entrance\n  fixtures\n    ${fridge}${more}`,
    'rules "mine"\n  fixture kind fridge\n    - front faces any 2ft error\n    - back against wall preferred\n    - back not faces wall 2ft error "exposed back of fridge"\n');
  const found = (source: string): string[] => ruleFindings(source).filter(code => !code.startsWith('kitchen-'));

  it('a fridge against the wall with a clear front meets its rules', () => {
    expect(found(kitchen('fridge against n at 2ft'))).toEqual([]);
    expect(compile(kitchen('fridge against n at 2ft')).preferences).toMatchObject({ met: 1, total: 1 });
  });

  it('a chair in front of a fridge, or a fridge off the wall, is a fault', () => {
    expect(found(kitchen('fridge against n at 2ft', '\n  furniture\n    chair at 2.5ft 4ft'))).toEqual(['fridge-front-faces-any-2ft']);
    expect(found(kitchen('fridge against n at 2ft 3ft'))).toEqual(['fridge-back-not-faces-wall-2ft']);
    expect(compile(kitchen('fridge against n at 2ft 3ft')).preferences.missed.map(each => each.message)).toEqual(['"Fridge" stands against a wall, at its back: its back is 3′-0″ off the north wall.']);
  });

  const dining = (furniture: string): string => plan(`space "Dining" fill fill\n  door s 3ft entrance\n  furniture\n${furniture.split('\n').map(line => `    ${line}`).join('\n')}`,
    'rules "mine"\n  furniture kind table\n    - around any 2ft error "too close"\n  furniture kind desk\n    - back against wall preferred\n    - front faces chair preferred\n');

  it('around looks at every side; a side and no relation faces', () => {
    expect(ruleFindings(dining('table at 10ft 6ft'))).toEqual([]);
    expect(coded(dining('table at 0.5ft 6ft'), 'table-around-any-2ft')).toEqual(['error 6: too close ("Table": west side: a wall).']);
  });

  it('a desk against the wall with its chair in front meets both preferences', () => {
    expect(compile(dining('desk against n at 1ft\nchair against n at 1.5ft 3ft')).preferences).toMatchObject({ met: 2, total: 2 });
    expect(compile(dining('desk against n at 1ft')).preferences.missed.map(each => each.code)).toEqual(['desk-front-faces-chair']);
  });

  it('a door looks out from each space it joins; a window\'s front is outside', () => {
    const source = plan('space "Hall" 10ft fill\n  door s 3ft entrance\nspace "Bed" fill fill\n  door w 3ft at 2ft\n  window n 4ft\n  window w 3ft at 12ft\n  furniture\n    wardrobe against w at 0.5ft 0.5ft',
      'rules "mine"\n  space kind bedroom\n    door\n      - back faces any 2ft error "something stands inside the door"\n    window\n      - front not faces outdoors error "a window must look outside"\n  space kind hall\n    door\n      - front faces any 2ft error "something stands past the door"\n');
    expect(coded(source, 'bedroom-door-back-faces-any-2ft')).toEqual(['error 6: something stands inside the door (The door on the west wall of "Bed": "Wardrobe").']);
    expect(coded(source, 'hall-door-front-faces-any-2ft')).toEqual(['error 6: something stands past the door (The door on the west wall of "Bed": "Wardrobe").']);
    expect(coded(source, 'bedroom-window-front-not-faces-outdoors')).toEqual(['error 8: a window must look outside (The window on the west wall of "Bed").']);
  });

  it('a side that does not fit is a problem on its line', () => {
    const errors = compile(plan('space "A" fill fill', 'rules "x"\n  furniture kind table\n    - front faces any 2ft error\n  door\n    - left faces any error\n  space kind bath\n    - front open-in any error\n  fixture kind fridge\n    - against wall prefered\n'))
      .diagnostics.filter(each => each.severity === 'error').map(each => `${each.line + 1}: ${each.message}`);
    expect(errors).toEqual([
      '6: a table is alike on every side, so it has no front: write  - around faces …',
      '8: a door has a front (away from its space) and a back (into it): write front, back or around',
      '10: open-in has no sides: only faces and against take front, back, left, right, sides or around',
      '12: "prefered": did you mean preferred?',
    ]);
  });

  it('every item alike all round is in the catalog; the rest have a front', () => {
    expect([...ALIKE_ALL_ROUND].filter(keyword => !CATALOG.some(entry => entry.keyword === keyword))).toEqual([]);
    expect(['table', 'coffeetable', 'pooltable', 'rug'].every(keyword => !hasFront(keyword))).toBe(true);
    expect(['fridge', 'sofa', 'bed', 'desk', 'toilet'].every(hasFront)).toBe(true);
  });
});
