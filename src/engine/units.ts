export type LengthUnit = 'ft' | "'" | 'in' | '"' | 'm' | 'cm' | 'mm';
export type DocUnits = 'ft' | 'm';

/** Feet per unit; the engine works in feet. */
export const UNIT_FT: Readonly<Record<LengthUnit, number>> = {
  ft: 1, "'": 1, in: 1 / 12, '"': 1 / 12, m: 3.280839895, cm: 0.03280839895, mm: 0.003280839895,
};
const METRIC_UNITS: ReadonlySet<LengthUnit> = new Set<LengthUnit>(['m', 'cm', 'mm']);

export interface Length {
  readonly value: number;
  /** Unit of the first part, kept so a rewrite writes the number back in the author's style. */
  readonly unit: LengthUnit;
}

const LENGTH_PART = /(\d*\.?\d+)(ft|mm|cm|m|in|'|")?/y;

/** "12ft", "12'6\"", "12ft6in", "3.6m"; a bare number is in the document's units, a bare second part in inches. */
export function parseLength(text: string, docUnits: DocUnits): Length | null {
  if (!/^(\d|\.\d)/.test(text)) return null;
  let index = 0, totalFeet = 0, parts = 0;
  let firstUnit: LengthUnit = docUnits;
  while (index < text.length) {
    LENGTH_PART.lastIndex = index;
    const match = LENGTH_PART.exec(text);
    if (!match) return null;
    const unit = (match[2] as LengthUnit | undefined) ?? (parts > 0 ? 'in' : docUnits);
    if (parts === 0) firstUnit = unit;
    totalFeet += parseFloat(match[1] ?? '0') * UNIT_FT[unit];
    index = LENGTH_PART.lastIndex;
    parts++;
  }
  return { value: totalFeet, unit: firstUnit };
}

export function parseAngle(text: string): number | null {
  const match = /^(-?\d*\.?\d+)(deg|°)?$/i.exec(text);
  return match ? parseFloat(match[1] ?? '') : null;
}

export const isMetric = (unit: LengthUnit): boolean => METRIC_UNITS.has(unit);

export function formatLength(feet: number, unit: LengthUnit): string {
  if (isMetric(unit)) return `${+(feet / UNIT_FT.m).toFixed(2)}m`;
  const inches = Math.round(feet * 12), wholeFeet = Math.floor(inches / 12), restInches = inches - wholeFeet * 12;
  if (unit === "'" || unit === '"') return restInches ? `${wholeFeet}'${restInches}"` : `${wholeFeet}'`;
  if (unit === 'in') return `${inches}in`;
  if (!restInches) return `${wholeFeet}ft`;
  return wholeFeet ? `${wholeFeet}ft${restInches}in` : `${restInches}in`;
}

/** Drag/nudge granularity: 3in imperial, 5cm metric. */
export function snapFor(unit: LengthUnit): (feet: number) => number {
  return isMetric(unit)
    ? feet => Math.round(feet / UNIT_FT.m / 0.05) * 0.05 * UNIT_FT.m
    : feet => Math.round(feet * 4) / 4;
}
export const nudgeStep = (unit: LengthUnit, big: boolean): number =>
  isMetric(unit) ? (big ? 0.5 : 0.05) * UNIT_FT.m : big ? 1 : 0.25;

export function formatDimension(feet: number, docUnits: DocUnits): string {
  if (docUnits === 'm') return `${(feet / UNIT_FT.m).toFixed(2)} m`;
  const inches = Math.round(Math.abs(feet) * 12);
  return `${feet < 0 ? '−' : ''}${Math.floor(inches / 12)}′-${inches % 12}″`;
}

export function formatArea(squareFeet: number, docUnits: DocUnits): string {
  return docUnits === 'm'
    ? `${(squareFeet / (UNIT_FT.m * UNIT_FT.m)).toFixed(1)} m²`
    : `${Math.round(squareFeet).toLocaleString('en-US')} sq ft`;
}

export const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
export const nearlyEqual = (a: number, b: number): boolean => Math.abs(a - b) < 1e-4;
