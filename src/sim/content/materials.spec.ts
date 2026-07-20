import { describe, expect, it } from 'vitest';
import { countMaterials } from './materials';

describe('countMaterials', () => {
  it('counts occurrences of each material, preserving first-seen order', () => {
    const counts = countMaterials(['sand', 'slag', 'sand', 'slag', 'sand']);

    expect([...counts.entries()]).toEqual([
      ['sand', 3],
      ['slag', 2],
    ]);
  });

  it('returns an empty map for an empty sequence', () => {
    expect(countMaterials([]).size).toBe(0);
  });
});
