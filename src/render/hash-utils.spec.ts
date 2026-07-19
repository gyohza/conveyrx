import { describe, expect, it } from 'vitest';
import { createHash2, mulberry32 } from './hash-utils';

describe('mulberry32', () => {
  it('produces the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);

    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('produces a different sequence for a different seed', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);

    expect(a()).not.toBe(b());
  });
});

describe('createHash2', () => {
  it('is deterministic for the same seed and coordinates', () => {
    const hash = createHash2(7);

    expect(hash(3, 5)).toBe(hash(3, 5));
  });

  it('always returns a value in [0, 1)', () => {
    const hash = createHash2(7);

    const value = hash(3, 5);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(1);
  });

  it('differs between two seeds for the same coordinates', () => {
    const a = createHash2(1)(3, 5);
    const b = createHash2(2)(3, 5);

    expect(a).not.toBe(b);
  });
});
