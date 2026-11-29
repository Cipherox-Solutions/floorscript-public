/**
 * Where a thing ends up when moved, by what holds it: a sink set into a counter slides along that counter, a
 * microwave stays on a worktop, a painting stays on a wall. Drags, arrows and the 3D preview all ask here.
 */
import { wallBehind } from './cuts.ts';
import { nearestWall, SITS_ON_TOP, TOPS, type FloorLayout, type PlacedItem, type PlacedSpace, type Rect } from './layout.ts';
import { hangsOnWall, type Rotation, type Side } from './model.ts';
import type { Statement } from './parse.ts';

export type Bond =
  | { readonly kind: 'host'; readonly host: PlacedItem }
  | { readonly kind: 'top' }
  | { readonly kind: 'wall' }
  | { readonly kind: 'free' };

/** A rect's top-left in floor coordinates, the wall it has its back to (null out in the room), and what holds it. */
export interface Spot { readonly rect: Rect; readonly side: Side | null; readonly bond: Bond }

export const ROTATION_OF: Readonly<Record<Side, Rotation>> = { n: 0, e: 90, s: 180, w: 270 };

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(Math.max(low, high), value));
const holds = (outer: Statement, inner: Statement): boolean => outer.children.some(child => child === inner || holds(child, inner));
const overlap = (a: Rect, b: Rect): number => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The rect kept inside `area`; one wider than the area sits in its middle. */
function within(rect: Rect, area: Rect): Rect {
  const axis = (at: number, size: number, from: number, room: number): number => (size >= room ? from + (room - size) / 2 : clamp(at, from, from + room - size));
  return { ...rect, x: axis(rect.x, rect.width, area.x, area.width), y: axis(rect.y, rect.height, area.y, area.height) };
}

/** A rect of the item's size with its back to `side`, its start `start` along that wall. */
function onWall(placed: PlacedItem, clear: Rect, side: Side, centreX: number, centreY: number): Rect {
  const across = side === 'n' || side === 's';
  const length = placed.width, deep = placed.depth;
  const width = across ? length : deep, height = across ? deep : length;
  const x = across ? clamp(centreX - width / 2, clear.x, clear.x + clear.width - width) : side === 'w' ? clear.x : clear.x + clear.width - width;
  const y = !across ? clamp(centreY - height / 2, clear.y, clear.y + clear.height - height) : side === 'n' ? clear.y : clear.y + clear.height - height;
  return { x, y, width, height };
}

function sideOf(placed: PlacedItem): Side {
  return (Object.keys(ROTATION_OF) as Side[]).find(side => ROTATION_OF[side] === placed.rotation) ?? 'n';
}

/**
 * The spot for an item moved so its rect starts at (left, top). With `keepWall` (arrows, Shift) something
 * against a wall slides along that wall and never leaves it.
 */
export function spotFor(layout: FloorLayout, placed: PlacedItem, room: PlacedSpace, left: number, top: number, keepWall: boolean): Spot {
  const wanted: Rect = { ...placed.rect, x: left, y: top };
  const centreX = left + placed.rect.width / 2, centreY = top + placed.rect.height / 2;
  const others = layout.items.filter(other => other.item !== placed.item && other.spaceIndex === placed.spaceIndex);
  // A host or a worktop is in the item's own room, whatever room the pointer is over.
  const own = layout.spaces[placed.spaceIndex] ?? room;

  const host = placed.item.setIn ? others.find(other => holds(other.item.statement, placed.item.statement)) : undefined;
  if (host) return { rect: within(wanted, host.rect), side: wallBehind(host, own), bond: { kind: 'host', host } };

  if (SITS_ON_TOP.has(placed.item.entry.keyword)) {
    const tops = others.filter(other => TOPS.has(other.item.entry.keyword));
    const nearest = (): PlacedItem | undefined => {
      const gap = (top_: PlacedItem): number => Math.hypot(centreX - clamp(centreX, top_.rect.x, top_.rect.x + top_.rect.width), centreY - clamp(centreY, top_.rect.y, top_.rect.y + top_.rect.height));
      return [...tops].sort((a, b) => gap(a) - gap(b))[0];
    };
    // On a worktop it stays on worktops; off one, it lands on a worktop it is dragged over.
    const under = placed.stands !== null ? nearest() : tops.find(other => overlap(wanted, other.rect) > wanted.width * wanted.height * 0.5);
    if (under) {
      const side = wallBehind(under, own);
      const turned = side ? onWall(placed, own.clear, side, centreX, centreY) : wanted;
      return { rect: within(turned, under.rect), side, bond: { kind: 'top' } };
    }
  }

  const hangs = hangsOnWall(placed.item) || SITS_ON_TOP.has(placed.item.entry.keyword);
  const behind = hangs ? sideOf(placed) : wallBehind(placed, room);
  const side = keepWall && behind ? behind : hangs ? nearestWall(room.clear, centreX, centreY).side : null;
  if (side) return { rect: onWall(placed, room.clear, side, centreX, centreY), side, bond: { kind: 'wall' } };
  return { rect: wanted, side: null, bond: { kind: 'free' } };
}
