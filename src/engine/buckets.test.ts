import { describe, expect, it } from 'vitest';
import { Buckets, nearestPoint, pointsWithin } from './buckets.ts';
import type { Point } from './model.ts';

/** A seeded generator, so a failure repeats. */
function random(seed: number): () => number {
  let state = seed;
  return () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
}

describe('nearestPoint', () => {
  it('finds what a scan in order finds, ties to the lowest index included', () => {
    const next = random(7);
    // A 30ft grid with duplicates and a few strays, as building columns are.
    const points: Point[] = [];
    for (let x = 0; x <= 300; x += 30) for (let y = 0; y <= 180; y += 30) points.push([x, y]);
    points.push([60, 60], [12.5, 140.25], [299, 1]);
    const nearest = nearestPoint(points, 16);
    for (let n = 0; n < 2000; n++) {
      const x = next() * 360 - 30, y = next() * 240 - 30;
      let index = -1, squared = Infinity;
      points.forEach(([px, py], i) => { const d = (px - x) ** 2 + (py - y) ** 2; if (d < squared) { squared = d; index = i; } });
      expect(nearest(x, y)).toEqual({ index, squared });
    }
  });

  it('answers -1 with no points', () => {
    expect(nearestPoint([], 10)(5, 5)).toEqual({ index: -1, squared: Infinity });
  });
});

describe('pointsWithin and Buckets', () => {
  it('agree with a scan of every point', () => {
    const next = random(11);
    const points: Point[] = Array.from({ length: 200 }, () => [next() * 100, next() * 100]);
    const near = pointsWithin(points, 2);
    for (let n = 0; n < 2000; n++) {
      const x = next() * 104 - 2, y = next() * 104 - 2;
      expect(near(x, y)).toBe(points.some(([px, py]) => Math.hypot(px - x, py - y) < 2));
    }
  });

  it('return every box that holds the point, negative coordinates included', () => {
    const buckets = new Buckets<string>(8);
    buckets.add('a', -10, -10, -1, -1);
    buckets.add('b', 0, 0, 20, 2);
    expect(buckets.at(-5, -5)).toEqual(['a']);
    expect(buckets.at(19, 1)).toEqual(['b']);
    expect(() => new Buckets(0)).toThrow(/positive cell size/);
  });
});
