import { describe, expect, it } from 'vitest';
import { compile } from './compile.ts';
import { readFileSync } from 'node:fs';
import { insertChild, setLabel, setOption, setPositional } from './edits.ts';
import { beautify, markAttributes } from './format.ts';
import { parseSource, type Statement } from './parse.ts';

const ROOM = 'plot 40ft 30ft\n  floor "G" 30ft 20ft\n    space "A" fill fill\n';
const roomWith = (lines: string): string => `${ROOM}${lines}\n`;
const messages = (source: string): string[] => compile(source).diagnostics.filter(d => !d.message.startsWith('Structure:')).map(d => `${d.severity} ${d.message}`);
const roomStatement = (source: string): Statement => {
  const room = parseSource(source).statements[0]?.children[0]?.children[0];
  if (!room) throw new Error('no room');
  return room;
};
const wardrobe = (lines: string): string => roomWith(`      furniture\n        wardrobe against s at 0ft\n${lines}`);
const itemOf = (source: string) => compile(source).floors[0]?.items[0];

describe('attribute lines start with a dot', () => {
  it('read an attribute line, one attribute or several, as the line above\'s attributes', () => {
    const apart = wardrobe('          . width 14ft\n          . loft 2ft'), shared = wardrobe('          . width 14ft loft 2ft');
    expect(messages(apart)).toEqual([]);
    expect(messages(shared)).toEqual([]);
    expect(itemOf(shared)?.width).toBe(14);
    expect(itemOf(shared)?.width).toBe(itemOf(apart)?.width);
  });
  it('keep lines without a dot as things of their own', () => {
    const source = roomWith('      . kind kitchen\n      fixtures\n        counter against n\n          stove at 4ft');
    expect(messages(source)).toEqual([]);
    expect(compile(source).floors[0]?.items.map(item => item.item.entry.keyword)).toEqual(['counter', 'stove']);
  });
  it('tell an opening from an attribute of the same name', () => {
    const source = 'plot 40ft 30ft\n  floor "G" 30ft 20ft\n    space "Court" 10ft fill\n      . open top\n      open e\n    space "B" fill fill\n';
    expect(messages(source)).toEqual([]);
    const court = compile(source).document.floors[0]?.spaces?.[0];
    expect(court && 'openTop' in court ? court.openTop : null).toBe(true);
    expect(court && 'openings' in court ? court.openings.map(opening => opening.type) : null).toEqual(['open']);
  });
  it('warn on an attribute line without its dot, and refuse a dot on a thing', () => {
    expect(messages(roomWith('      kind kitchen'))).toEqual(['warn An attribute line starts with ".":  . kind …  (Beautify adds it).']);
    expect(messages(roomWith('      . door s'))).toEqual(['error "door" is not an attribute of a space. It is a thing of its own here: drop the ".".']);
    expect(messages(roomWith('      . colour red')).join()).toContain('Its attributes:');
    expect(messages(roomWith('      .'))).toEqual(['error A "." starts an attribute line: write the attribute after it (. width 14ft).']);
  });
  it('are written by Beautify and by markAttributes, and nothing else changes', () => {
    const old = wardrobe('          width 14ft\n          loft 2ft');
    const marked = markAttributes(old);
    expect(marked.split('\n').slice(-3, -1)).toEqual(['          . width 14ft', '          . loft 2ft']);
    expect(beautify(old)).toBe(marked);
    expect(beautify(wardrobe('          .width 14ft'))).toBe(wardrobe('          . width 14ft'));
    expect(markAttributes(marked)).toBe(marked);
  });
});

describe('the playground writes the dot', () => {
  const source = wardrobe('          . width 14ft loft 2ft');
  const item = (text: string): Statement => {
    const found = roomStatement(text).children[0]?.children[0];
    if (!found) throw new Error('no wardrobe');
    return found;
  };
  const tail = (text: string): string[] => text.split('\n').slice(5, -1);
  it('changes one attribute of a shared line in place', () => {
    expect(tail(setOption(source, item(source), 'loft', '3ft', 'ft').source)).toEqual(['          . width 14ft loft 3ft']);
    expect(tail(setPositional(source, item(source), 0, '12ft', 'ft').source)).toEqual(['          . width 12ft loft 2ft']);
  });
  it('removes one, and the line once it is empty', () => {
    const once = setOption(source, item(source), 'width', null, 'ft').source;
    expect(tail(once)).toEqual(['          . loft 2ft']);
    expect(tail(setOption(once, item(once), 'loft', null, 'ft').source)).toEqual([]);
  });
  it('gives an unmarked attribute line its dot when it changes it', () => {
    const old = wardrobe('          loft 2ft');
    expect(tail(setOption(old, item(old), 'loft', '3ft', 'ft').source)).toEqual(['          . loft 3ft']);
  });
  it('writes a new thing without the dot of the attribute lines above it', () => {
    const marked = roomWith('      . kind kitchen');
    expect(insertChild(marked, roomStatement(marked), 'door s').source.split('\n').slice(3, -1)).toEqual(['      . kind kitchen', '      door s']);
  });
});

describe('names and quotes', () => {
  const floorWith = (lines: string): string => `plot 40ft 30ft\n  floor "G" 30ft 20ft\n${lines}\n`;
  it('take a name as an attribute line, but only once', () => {
    const source = floorWith('    space\n      . name "Bath"\n      . kind bath');
    expect(messages(source)).toEqual([]);
    expect(compile(source).floors[0]?.spaces[0]?.space.label).toBe('Bath');
    expect(messages(floorWith('    space "Bath"\n      . name "Wash"')).join()).toContain('give it once');
    expect(messages(floorWith('    space\n      . name Bath')).join()).toContain('one name in quotes');
  });
  it('rename on the name line', () => {
    const source = floorWith('    space\n      . name "Bath"');
    const room = parseSource(source).statements[0]?.children[0]?.children[0];
    if (!room) throw new Error('no room');
    expect(setLabel(source, room, 'Wash').source).toBe(floorWith('    space\n      . name "Wash"'));
  });
  it('keep quotes for names', () => {
    expect(messages(floorWith('    space "A" fill fill\n      . kind "bath"'))).toEqual(['error Quotes are only for names: write  kind bath']);
  });
});

describe('examples/00-attribute-lines.pac', () => {
  it('compiles with nothing to fix', () => {
    const source = readFileSync(new URL('../../examples/00-attribute-lines.pac', import.meta.url), 'utf8');
    expect(messages(source)).toEqual([]);
  });
});
