import type { FloorLayout } from './layout.ts';
import type { Diagnostic } from './model.ts';

const TOLERANCE = 0.1;

/** A lift's shaft runs straight up: the same-named lift on the next floor of its building must stand on the same spot. */
export function checkLiftShafts(floors: readonly FloorLayout[], diagnostics: Diagnostic[]): void {
  for (const upper of floors) {
    const lower = floors.find(other => other.floor.building === upper.floor.building && other.floor.level === upper.floor.level - 1);
    if (!lower) continue;
    for (const lift of upper.spaces.filter(placed => placed.space.roomKind === 'lift')) {
      const below = lower.spaces.find(placed => placed.space.roomKind === 'lift' && placed.space.label === lift.space.label);
      if (!below) continue;
      const x = lift.x + upper.floor.at.x, y = lift.y + upper.floor.at.y, bx = below.x + lower.floor.at.x, by = below.y + lower.floor.at.y;
      const aligned = Math.abs(x - bx) < TOLERANCE && Math.abs(y - by) < TOLERANCE && Math.abs(lift.width - below.width) < TOLERANCE && Math.abs(lift.height - below.height) < TOLERANCE;
      if (!aligned) diagnostics.push({ severity: 'warn', line: lift.space.line, message: `"${lift.space.label}" on "${upper.floor.label}" is not over the same lift on "${lower.floor.label}": a shaft runs straight up. Give both the same size and pin them with at.` });
    }
  }
}
