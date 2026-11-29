import { describe, expect, it } from 'vitest';
import { scrubValue } from './scrub.ts';

const at = (line: string, word: string): number => line.indexOf(word) + 1;

describe('number scrubbing', () => {
  it('steps feet and keeps compound feet-inches', () => {
    const line = 'space "Bed" 12ft 10ft6in';
    expect(scrubValue(line, at(line, '12ft'), 1, 'normal', 'ft')?.text).toBe('13ft');
    expect(scrubValue(line, at(line, '10ft6in'), -1, 'fine', 'ft')?.text).toBe('10ft5in');
    expect(scrubValue(line, at(line, '12ft'), 1, 'big', 'ft')?.text).toBe('17ft');
  });
  it('keeps the author unit: inches, metres, centimetres, percent, degrees, counts', () => {
    expect(scrubValue('wall 9in', 6, 1, 'normal', 'ft')?.text).toBe('10in');
    expect(scrubValue('space "A" 3.6m 3m', 11, 1, 'normal', 'm')?.text).toBe('3.7m');
    expect(scrubValue('door s 90cm', 8, -1, 'normal', 'm')?.text).toBe('85cm');
    expect(scrubValue('flooring oak 50% fill', 14, 1, 'normal', 'ft')?.text).toBe('55%');
    expect(scrubValue('plot 40ft 30ft / 92deg', 18, 1, 'normal', 'ft')?.text).toBe('93deg');
    expect(scrubValue('steps 16', 7, -1, 'normal', 'ft')?.text).toBe('15');
    expect(scrubValue("space \"A\" 12'6\" 10'", 11, 1, 'normal', 'ft')?.text).toBe("13'6\"");
  });
  it('never goes below zero and ignores words that are not numbers', () => {
    expect(scrubValue('wall 0in', 6, -1, 'normal', 'ft')?.text).toBe('0in');
    expect(scrubValue('door s 3ft', 6, 1, 'normal', 'ft')).toBeNull();
    expect(scrubValue('space "Bed" 12ft', 8, 1, 'normal', 'ft')).toBeNull();
  });
});
