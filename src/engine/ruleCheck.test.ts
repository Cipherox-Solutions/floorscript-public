import { describe, expect, it } from 'vitest';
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
  room
    - open-in room error "No bedroom through a bedroom"
    - next-to bath or has tub preferred
    - have fridge error
  bed
    - against wall and not against window preferred
  on upper
    bath
      - open-in kitchen error
`);
    expect(problems).toEqual([]);
    const rules = sets[0]?.rules ?? [];
    expect(rules.map(rule => `${rule.id} ${rule.level}`)).toEqual([
      'room-open-in-room error', 'room-next-to-bath-or-has-tub preferred', 'room-have-fridge error',
      'bed-against-wall-and-not-against-window preferred', 'upper-bath-open-in-kitchen error',
    ]);
    expect(rules[0]?.message).toBe('No bedroom through a bedroom');
    expect(rules[1]?.alternatives.map(group => group.map(condition => condition.relation))).toEqual([['next-to'], ['has']]);
    expect(rules[2]?.subject).toMatchObject({ type: 'item', itemKeyword: 'fridge', inside: { word: 'room' } });
    expect(rules[3]?.alternatives[0]?.map(condition => `${condition.negated ? 'not ' : ''}${condition.relation} ${condition.words.join(' ')}`)).toEqual(['against wall', 'not against window']);
    expect(rules[4]?.scope).toEqual({ kind: 'upper' });
  });

  it('a rule with no level is a warning; bed is the item, not the bedroom', () => {
    const rule = read('rules "x"\n  bed\n    - against wall\n').sets[0]?.rules[0];
    expect(rule?.level).toBe('warn');
    expect(rule?.subject).toMatchObject({ type: 'item', itemKeyword: 'bed' });
  });

  it('says what is wrong with a rule, on its line', () => {
    const { problems } = read('rules "x"\n  sofaa\n    - against wall\n  room\n    - error\n  bath\n    - have dragon error\n');
    expect(problems.map(problem => problem.line + 1)).toEqual([2, 5, 7]);
    expect(problems[0]?.message).toContain('"sofaa" is not a rule subject');
  });

  it('every built-in set parses', () => {
    expect(BUILT_IN_RULES.map(set => set.name)).toEqual(Object.keys(RULE_SET_TEXT));
  });

  it('a plan picks sets, overrides a built-in rule by writing it again, and turns one off', () => {
    const written = read('rules feng-shui\nrules "residential"\n  room\n    - open-in room warn\n  bedroom\n    - next-to bath off\n');
    const { rules, unknown } = effectiveRules(BUILT_IN_RULES, written, ['residential']);
    expect(unknown).toEqual([]);
    const ids = rules.map(rule => rule.id);
    expect(ids).toContain('stair-not-open-in-any');
    expect(ids).toContain('bed-not-faces-door');
    expect(ids).not.toContain('bedroom-next-to-bath');
    expect(ids).not.toContain('kitchen-open-in-room');
    expect(rules.find(rule => rule.id === 'room-open-in-room')?.level).toBe('warn');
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
    expect(coded(rooms('door w 3ft at 2ft'), 'room-open-in-room')).toEqual([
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
      'rules "mine"\n  bedroom\n    - open-in bath error "No en-suites"\n');
    expect(coded(source, 'bedroom-open-in-bath')).toEqual(['error 5: No en-suites ("Bed": "Ensuite").']);
  });

  it('a kitchen opening into a bedroom is an error; commercial plans are not checked for it', () => {
    const source = plan('space "Kitchen" 15ft fill\n  door s 3ft entrance\nspace "Bed" fill fill\n  door w 3ft at 2ft');
    expect(ruleFindings(source)).toEqual(['kitchen-open-in-room']);
    expect(ruleFindings(`${source}rules commercial\n`)).toEqual([]);
  });

  it('a fridge in a bedroom is an error; in a kitchen it is not', () => {
    expect(ruleFindings(plan('space "Bed" fill fill\n  door s 3ft entrance\n  fixtures\n    fridge against n'))).toEqual(['room-have-fridge']);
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
    const source = `plot 50ft 40ft\n  floor "G" 30ft 20ft\n    space "Bed" fill fill\n      door s 3ft entrance\n      fixtures\n        tub against n\n  floor "F" 30ft 20ft\n    space "Bed up" fill fill\n      . kind bedroom\n      fixtures\n        tub against n\nrules "residential"\n  on upper\n    bedroom\n      - has tub error\n`;
    expect(coded(source, 'upper-bedroom-has-tub').map(each => each.split(':')[0])).toEqual(['error 8']);
  });

  it('an unknown set or relation is an error on its line', () => {
    const errors = compile(plan('space "A" fill fill', 'rules luxury\nrules "x"\n  room\n    - floats-over pool\n')).diagnostics.filter(each => each.severity === 'error').map(each => `${each.line + 1}: ${each.message.slice(0, 40)}`);
    expect(errors).toEqual(['4: No rule set named luxury: pick residenti', '7: "floats-over" is not a relation yet: ope']);
  });
});
