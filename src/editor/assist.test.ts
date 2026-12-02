import { CompletionContext } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { floorscriptCompletions, signatureAt } from './assist.ts';
import { previewOf, previewSpace } from '../app/preview.ts';
import { CATALOG, SITE_FEATURES } from '../engine/catalog.ts';
import { compile } from '../engine/compile.ts';
import { keywordSpec } from '../engine/schema.ts';

const FLOOR = 'plot 40ft 30ft\n  floor "G" 30ft 20ft\n';
const ROOM = `${FLOOR}    space "A" fill fill\n`;

function labelsAt(doc: string, explicit = true): string[] {
  const state = EditorState.create({ doc });
  const result = floorscriptCompletions(new CompletionContext(state, doc.length, explicit));
  return (result?.options ?? []).map(option => option.label);
}

describe('autocomplete follows the grammar', () => {
  it('offers only the plot at the top level', () => {
    expect(labelsAt('')).toEqual(expect.arrayContaining(['plot', 'units']));
    expect(labelsAt('')).not.toContain('floor');
  });
  it('offers floors, columns and site features inside the plot', () => {
    expect(labelsAt('plot 40ft 30ft\n  ')).toEqual(expect.arrayContaining(['floor', 'columns', 'lawn', 'pool', 'porch']));
    expect(labelsAt('plot 40ft 30ft\n  ')).not.toContain('setback');
    expect(labelsAt('plot 40ft 30ft\n  . ')).toEqual(expect.arrayContaining(['setback']));
  });
  it('offers spaces inside a floor, and no rows', () => {
    const labels = labelsAt(`${FLOOR}    `);
    expect(labels).toEqual(expect.arrayContaining(['space', 'stair', 'void', 'balcony']));
    expect(labelsAt(`${FLOOR}    . `)).toEqual(expect.arrayContaining(['wall', 'inner']));
    expect(labels).not.toContain('row');
    expect(labels).not.toContain('sofa');
  });
  it('offers openings and item groups inside a space, items inside their group', () => {
    const inSpace = labelsAt(`${ROOM}      `);
    expect(inSpace).toEqual(expect.arrayContaining(['door', 'window', 'furniture', 'fixtures', 'electrical', 'finish']));
    expect(inSpace).not.toContain('at');
    expect(inSpace).not.toContain('sofa');
    expect(labelsAt(`${ROOM}      furniture\n        `)).toEqual(expect.arrayContaining(['sofa', 'bed', 'table']));
    expect(labelsAt(`${ROOM}      fixtures\n        `)).toEqual(expect.arrayContaining(['toilet', 'stove', 'fridge']));
  });
  it('offers finish parts and materials', () => {
    expect(labelsAt(`${ROOM}      finish `, false)).toEqual(expect.arrayContaining(['oak', 'marble', 'vinyl', 'carpet']));
    expect(labelsAt(`${ROOM}      finish oak\n        `)).toEqual(['flooring', 'wall', 'ceiling', 'facade']);
    expect(labelsAt(`${ROOM}      finish oak\n        wall n `, false)).toEqual(expect.arrayContaining(['paint', 'marble', 'brick', 'wallpaper']));
  });
  it('keeps a floor option apart from a keyword of the same name', () => {
    const doc = `${FLOOR}    wall `;
    expect(signatureAt(EditorState.create({ doc }), doc.length)?.parts[0]?.text).toMatch(/^wall SIDES THICKNESS HEIGHT/);
  });
  it('offers the names of an option\'s values on the lines under it', () => {
    expect(labelsAt(`${FLOOR}    . wall\n      . `)).toEqual(['sides', 'thickness', 'height']);
    expect(labelsAt(`${FLOOR}    . wall\n      . sides `)).toEqual(expect.arrayContaining(['all', 'n', 's']));
  });
  it('offers only attributes after a dot, and more of them once one has its values', () => {
    const afterDot = labelsAt(`${ROOM}      . `);
    expect(afterDot).toEqual(expect.arrayContaining(['kind', 'at', 'open', 'double']));
    expect(afterDot).not.toContain('door');
    expect(labelsAt(`${ROOM}      `)).toEqual(expect.arrayContaining(['door']));
    expect(labelsAt(`${ROOM}      `)).not.toContain('kind');
    expect(labelsAt(`${FLOOR}    space\n      . `)).toContain('name');
    expect(afterDot).not.toContain('name');
    expect(labelsAt(`${ROOM}      . kind `)).toEqual(expect.arrayContaining(['kitchen', 'bath']));
    expect(labelsAt(`${ROOM}      . kind kitchen `)).toEqual(expect.arrayContaining(['at', 'double']));
    expect(labelsAt(`${ROOM}      . kind kitchen `)).not.toContain('kind');
  });
  it('offers wall sides after door, then the door options', () => {
    const base = `${ROOM}      door `;
    expect(labelsAt(base, false)).toEqual(expect.arrayContaining(['n', 's', 'e', 'w']));
    expect(labelsAt(`${base}n 3ft `, false)).toEqual(expect.arrayContaining(['at', 'hinge', 'swing']));
    expect(labelsAt(`${base}n 3ft hinge `, false)).toEqual(['l', 'r']);
  });
  it('offers bed sizes', () => {
    expect(labelsAt(`${ROOM}      furniture\n        bed `, false)).toEqual(expect.arrayContaining(['twin', 'queen', 'king', 'against']));
  });
  it('marks the value being typed in the signature', () => {
    const doc = `${ROOM}      window n `;
    expect(signatureAt(EditorState.create({ doc }), doc.length)?.parts.find(part => part.active)?.text).toBe('[WIDTH]');
  });
});

describe('suggestions inside a stair', () => {
  const STAIR = 'plot 40ft 30ft\n  floor "G" 30ft 20ft\n    stair "S" 5ft 14ft up n\n      ';
  it('offers what a stair takes, not room things, and skips what is written', () => {
    const labels = [...labelsAt(STAIR), ...labelsAt(`${STAIR}. `)];
    expect(labels).toEqual(expect.arrayContaining(['type', 'curve', 'winders', 'rail', 'under', 'door']));
    for (const never of ['roof', 'ledge', 'double', 'kind', 'floor', 'up', 'width', 'height']) expect(labels).not.toContain(never);
  });
});

describe('pictures of suggestions', () => {
  it('has a plan that compiles for every item, outdoor thing, look and opening', () => {
    const previews = [
      ...CATALOG.flatMap(entry => [previewOf(entry.keyword), ...Object.keys(entry.styles ?? {}).map(value => previewOf(entry.keyword, { name: 'style', value }))]),
      ...SITE_FEATURES.map(feature => previewOf(feature.keyword)),
      ...['door', 'window', 'glass', 'halfwall', 'stair'].map(keyword => previewOf(keyword)),
      previewOf('door', { name: 'style', value: 'garage' }), previewOf('stair', { name: 'type', value: 'spiral' }), previewSpace('balcony', 'Balcony', 10, 5),
    ];
    for (const preview of previews) {
      expect(preview).not.toBeNull();
      const compiled = compile(preview!.plan);
      // A preview pictures one thing alone, so design rules (coded) do not apply: a lone stair opens into nothing.
      expect(compiled.diagnostics.filter(d => d.severity === 'error' && !d.code).map(d => `${preview!.title}: ${d.message}`)).toEqual([]);
      if (preview!.shown === 'item') expect(compiled.floors[0]?.items.length, preview!.title).toBe(1);
      if (preview!.shown === 'site') expect(compiled.site.length, preview!.title).toBe(1);
    }
  });
  it('pictures nothing for settings that change no look', () => {
    expect(previewOf('sofa', { name: 'against', value: 'n' })).toBeNull();
    expect(previewOf('floor')).toBeNull();
  });
});

describe('suggested lines', () => {
  it('write a size word the item really has', () => {
    for (const entry of CATALOG.filter(each => each.presets)) {
      const word = /#\{([^}]+)\}/.exec(keywordSpec(entry.keyword)?.snippet ?? '')?.[1] ?? '';
      expect(Object.keys(entry.presets ?? {}), entry.keyword).toContain(word);
    }
  });
});

describe('suggestions follow the room kind', () => {
  const inside = (kind: string, layer: string) => labelsAt(`${FLOOR}    space "R" fill fill${kind}
      ${layer}
        `);
  it('offers a bathroom its own fixtures, and no car or kitchen things', () => {
    const labels = inside(' kind bath', 'fixtures');
    expect(labels).toEqual(expect.arrayContaining(['toilet', 'basin', 'shower', 'tub']));
    for (const other of ['car', 'stove', 'island', 'fridge', 'barcounter']) expect(labels).not.toContain(other);
  });
  it('reads the kind from a line under the room, or its name', () => {
    expect(labelsAt(`${FLOOR}    space "R" fill fill
      kind bedroom
      furniture
        `)).not.toContain('stove');
    expect(labelsAt(`${FLOOR}    space "Kitchen" fill fill
      furniture
        `)).not.toContain('crib');
  });
  it('offers all but a car where the room has no known kind', () => {
    const labels = inside('', 'fixtures');
    expect(labels).toEqual(expect.arrayContaining(['toilet', 'stove']));
    expect(labels).not.toContain('car');
  });
});
