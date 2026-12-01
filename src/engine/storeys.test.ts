import { describe, expect, it } from 'vitest';
import { compile } from './compile.ts';

const tower = (floors: string): string => `plot 120ft 120ft
  . setback 10ft
  building "Tower"
    floor "L1" 60ft 40ft
      . height 12ft
      . cladding glass
      space "Office" 40ft fill
        . kind office
      space "Meeting" fill 20ft
      stair "Stair" fill fill
${floors}`;

const summary = (source: string) => {
  const compiled = compile(source);
  return {
    floors: compiled.floors.map(layout => ({
      label: layout.floor.label, level: layout.floor.level, width: layout.floor.width, height: layout.floor.storeyHeight,
      rooms: layout.spaces.map(placed => `${placed.space.label}:${placed.space.roomKind}:${placed.width}x${placed.height}`),
    })),
    problems: compiled.diagnostics.filter(each => each.severity !== 'info').map(each => `${each.line} ${each.severity} ${each.message}`),
  };
};

describe('a floor that uses another', () => {
  it('takes its size, settings and rooms', () => {
    const { floors } = summary(tower('    floor "L2"\n      . use "L1"\n'));
    expect(floors[1]).toEqual({ ...floors[0], label: 'L2', level: 1 });
  });

  it('stacks copies with repeat, named on from its number', () => {
    const { floors } = summary(tower('    floor "L2"\n      . use "L1"\n      . repeat 3\n'));
    expect(floors.map(floor => `${floor.label}@${floor.level}`)).toEqual(['L1@0', 'L2@1', 'L3@2', 'L4@3']);
    expect(new Set(floors.map(floor => floor.rooms.join()))).toHaveProperty('size', 1);
  });

  it('names copies of an unnumbered floor Office, Office 2…', () => {
    const { floors } = summary(tower('    floor "Office"\n      . use "L1"\n      . repeat 2\n'));
    expect(floors.map(floor => floor.label)).toEqual(['L1', 'Office', 'Office 2']);
  });

  it('lets its own settings and a same-named room win, without a "set twice" warning', () => {
    const { floors, problems } = summary(tower('    floor "Shop floor"\n      . use "L1"\n      . height 16ft\n      space "Office"\n        . kind store\n'));
    expect(floors[1]?.height).toBe(16);
    expect(floors[1]?.rooms[0]).toBe('Office:store:40x40');
    expect(problems.filter(problem => problem.includes('twice'))).toEqual([]);
  });

  it('replaces a same-named room written with a size, and leaves out a removed one', () => {
    const { floors } = summary(tower('    floor "L2"\n      . use "L1"\n      space "Office" 30ft fill\n      remove "Stair"\n'));
    expect(floors[1]?.rooms.map(room => room.split(':')[0])).toEqual(['Office', 'Meeting']);
    expect(floors[1]?.rooms[0]).toBe('Office:office:30x40');
  });

  it('reports what it cannot do, with the fix', () => {
    expect(summary(tower('    floor "L2"\n      . use "L9"\n')).problems.join('\n')).toContain('No floor "L9" in this building to use. Floors: "L1", "L2".');
    expect(summary(tower('    floor "L2" 60ft 40ft\n      remove "Office"\n')).problems.join('\n')).toContain('remove works in a floor that uses another');
    expect(summary(tower('    floor "L2"\n      . use "L1"\n      remove "Lobby"\n')).problems.join('\n')).toContain('Nothing named "Lobby" to remove here. Named: "Office", "Meeting", "Stair".');
    expect(summary(tower('    floor "L2"\n      . use "L1"\n      . repeat 0\n')).problems.join('\n')).toContain('repeat needs a whole number of storeys from 1 to 200 (got "0")');
    const loop = summary(tower('    floor "A" 60ft 40ft\n      . use "B"\n    floor "B" 60ft 40ft\n      . use "A"\n')).problems.join('\n');
    expect(loop).toContain('use each other in a loop');
  });
});
