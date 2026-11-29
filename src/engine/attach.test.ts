import { describe, expect, it } from 'vitest';
import { spotFor } from './attach.ts';
import { compile } from './compile.ts';
import type { FloorLayout, PlacedItem } from './layout.ts';

const layoutOf = (body: string): FloorLayout => {
  const source = `plot 40ft 30ft\n  floor "G" 30ft 20ft\n    space "K" 14ft 12ft\n${body.split('\n').map(line => `      ${line}`).join('\n')}\n`;
  return compile(source).floors[0]!;
};
const moved = (layout: FloorLayout, keyword: string, dx: number, dy: number, keepWall = false) => {
  const placed = layout.items.find(each => each.item.entry.keyword === keyword) as PlacedItem;
  const room = layout.spaces[placed.spaceIndex]!;
  const spot = spotFor(layout, placed, room, placed.rect.x + dx, placed.rect.y + dy, keepWall);
  return { x: spot.rect.x - room.clear.x, y: spot.rect.y - room.clear.y, side: spot.side, bond: spot.bond.kind };
};

describe('what holds a thing while it moves', () => {
  it('keeps a painting on a wall, the nearest one', () => {
    const layout = layoutOf('furniture\n  painting against w at 4ft');
    const along = moved(layout, 'painting', 3, 1);
    expect(along).toMatchObject({ side: 'w', bond: 'wall', x: 0 });
    expect(along.y).toBeCloseTo(5);
    expect(moved(layout, 'painting', 6, -4).side).toBe('n');
    expect(moved(layout, 'painting', 6, -4, true).side).toBe('w');
  });

  it('slides a sink set into a counter along that counter only', () => {
    const layout = layoutOf('fixtures\n  counter 8ft against n at 2ft\n    sink at 3ft');
    const spot = moved(layout, 'sink', 20, 5);
    expect(spot).toMatchObject({ bond: 'host', side: 'n', y: 0 });
    expect(spot.x).toBeCloseTo(10 - 2.5);
  });

  it('keeps a microwave on the worktop it stands on', () => {
    const layout = layoutOf('fixtures\n  counter 8ft against w at 1ft\n  microwave against w at 2ft');
    const spot = moved(layout, 'microwave', 6, 20);
    expect(spot).toMatchObject({ bond: 'top', side: 'w', x: 0 });
    expect(spot.y).toBeCloseTo(9 - 2);
  });

  it('lets furniture move freely, or along its wall with keepWall', () => {
    const layout = layoutOf('furniture\n  sofa against s at 2ft');
    expect(moved(layout, 'sofa', 1, -3).bond).toBe('free');
    expect(moved(layout, 'sofa', 1, -3, true)).toMatchObject({ bond: 'wall', side: 's', x: 3 });
  });
});
