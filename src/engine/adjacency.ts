/**
 * Which rooms open off which: a door or an open wall joins its room to whatever lies across that wall, a room,
 * open floor or the outdoors. The rules come from `ADJACENCY_NEVER` (`rules.ts`).
 */
import { KIND_NAME, type RoomKind } from './catalog.ts';
import { sideName, type PlacedOpening, type PlacedSpace } from './layout.ts';
import type { Diagnostic, Side } from './model.ts';
import { ADJACENCY_FINE, ADJACENCY_NEVER, type AdjacencyRule } from './rules.ts';

const FACING: Readonly<Record<Side, Side>> = { n: 's', s: 'n', e: 'w', w: 'e' };
/** Two wall lines closer than this are one wall. */
const SAME_LINE = 0.05;

const lineOf = (rect: PlacedSpace, side: Side): number =>
  side === 'n' ? rect.y : side === 's' ? rect.y + rect.height : side === 'w' ? rect.x : rect.x + rect.width;

/** The space across an opening's wall, or null when at least half of it leads outdoors or onto open floor. */
export function spaceAcross(opening: PlacedOpening, spaces: readonly PlacedSpace[]): number | null {
  const { band } = opening, facing = FACING[band.side];
  let best: number | null = null, bestShare = 0;
  for (const [index, other] of spaces.entries()) {
    if (index === opening.spaceIndex || other.space.kind === 'void' || Math.abs(lineOf(other, facing) - band.line) > SAME_LINE) continue;
    const from = band.horizontal ? other.x : other.y, to = from + (band.horizontal ? other.width : other.height);
    const share = Math.min(to, opening.end) - Math.max(from, opening.start);
    if (share > bestShare) { best = index; bestShare = share; }
  }
  return bestShare >= (opening.end - opening.start) / 2 ? best : null;
}

interface Passage { readonly opening: PlacedOpening; readonly from: number; readonly to: number | null }

/**
 * Warns for every room that opens only onto rooms it should not be reached through (or onto rooms reached
 * only through those), and for every door that joins two rooms that should not open onto each other. A way out
 * is the outdoors (a porch or balcony too), open floor, a stair, the void a stair rises into, or a room it may be
 * reached through (`ADJACENCY_FINE`).
 */
export function checkAdjacency(spaces: readonly PlacedSpace[], openings: readonly PlacedOpening[], diagnostics: Diagnostic[]): void {
  const passages: Passage[] = openings
    .filter(placed => placed.opening.type === 'door' || placed.opening.type === 'open')
    .map(placed => ({ opening: placed, from: placed.spaceIndex, to: spaceAcross(placed, spaces) }));
  const linked = new Map<number, (number | null)[]>();
  const link = (from: number, to: number | null): void => { linked.set(from, [...(linked.get(from) ?? []), to]); };
  for (const passage of passages) { link(passage.from, passage.to); if (passage.to !== null) link(passage.to, passage.from); }
  const kindOf = (index: number | null): RoomKind | null => (index === null ? null : spaces[index]?.space.roomKind ?? null);
  const named = (index: number | null): string => (index === null ? '' : `"${spaces[index]?.space.label ?? ''}"`);
  const isHost = (rule: AdjacencyRule, index: number | null): boolean => {
    const host = kindOf(index);
    return index !== null && spaces[index]?.space.kind === 'room' && host !== null && rule.hosts.includes(host);
  };
  const isWayOut = (index: number): boolean => spaces[index]?.space.kind === 'stair' || spaces[index]?.space.kind === 'balcony' || spaces[index]?.space.roomKind === 'lift';
  /** Whether `start` reaches a way out without entering a room `blocked` refuses; the rooms it passes, and the refused ones it meets. */
  const wayOut = (start: number, blocked: (index: number) => boolean): { out: boolean; seen: Set<number>; refused: Set<number> } => {
    const room = kindOf(start), seen = new Set([start]), refused = new Set<number>(), queue = [start];
    const fine = (other: number): boolean => ADJACENCY_FINE.some(rule => room !== null && rule.rooms.includes(room) && isHost(rule, other));
    let out = false;
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      for (const other of linked.get(next) ?? []) {
        if (other === null || isWayOut(other) || fine(other)) out = true;
        else if (blocked(other)) refused.add(other);
        else if (!seen.has(other)) { seen.add(other); queue.push(other); }
      }
    }
    return { out, seen, refused };
  };
  const opensOnto = (index: number, other: number): boolean => (linked.get(index) ?? []).includes(other);
  spaces.forEach((placed, index) => {
    if (placed.space.kind !== 'room') return;
    const room = placed.space.roomKind, label = placed.space.label;
    // Of rooms the same rule traps together (a shower room behind a WC), only the one at the host's door is told.
    const toldInstead = (rule: AdjacencyRule, trapped: { seen: Set<number>; refused: Set<number> }): boolean =>
      [...trapped.seen].some(other => other !== index && rule.rooms.includes(kindOf(other) ?? 'other') && [...trapped.refused].some(host => opensOnto(other, host)))
      && ![...trapped.refused].some(host => opensOnto(index, host));
    const inside = ADJACENCY_NEVER.filter(rule => rule.relation === 'inside' && rule.rooms.includes(room))
      .map(rule => ({ rule, trapped: wayOut(index, other => isHost(rule, other)) }))
      .find(({ rule, trapped }) => !trapped.out && trapped.refused.size && !toldInstead(rule, trapped) && wayOut(index, () => false).out)?.trapped;
    if (inside) {
      const hosts = [...inside.refused].map(named).join(' and ');
      diagnostics.push({ severity: 'warn', code: 'adjacency-inside', line: placed.space.line, message: `"${label}" (${KIND_NAME[placed.space.subkind]}) is reached only through ${hosts}: give it a door from a hall, the entry or another room.` });
      return;
    }
    for (const passage of passages.filter(each => each.from === index || each.to === index)) {
      const other = passage.from === index ? passage.to : passage.from;
      if (!ADJACENCY_NEVER.some(rule => rule.relation === 'opens-onto' && rule.rooms.includes(room) && isHost(rule, other))) continue;
      const door = passage.opening.opening.type === 'open' ? 'opening' : 'door', side = sideName(passage.opening.band.side);
      const through = passage.from === index ? `the ${door} on its ${side} wall` : `the ${door} on the ${side} wall of ${named(other)}`;
      diagnostics.push({ severity: 'warn', code: 'adjacency-opens-onto', line: passage.opening.opening.line, message: `"${label}" (${KIND_NAME[placed.space.subkind]}) opens straight onto ${named(other)} (${KIND_NAME[(other === null ? null : spaces[other]?.space.subkind) ?? 'other']}) through ${through}: open it onto a hall or lobby instead.` });
    }
  });
}
