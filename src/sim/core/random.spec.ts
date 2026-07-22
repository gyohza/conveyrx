import { describe, expect, it } from 'vitest';
import { pickWeighted } from './random';

describe('pickWeighted', () => {
  it('returns the only material in a single-entry table, regardless of the roll', () => {
    const yields = [{ material: 'sand', weight: 1 }] as const;

    expect(pickWeighted([...yields], () => 0)).toBe('sand');
    expect(pickWeighted([...yields], () => 0.999)).toBe('sand');
  });

  it('picks the first entry when the roll lands within its weight share', () => {
    const yields = [
      { material: 'iron', weight: 4 },
      { material: 'slag', weight: 1 },
    ] as const;

    // total weight 5; roll * 5 < 4 stays within the first entry's share.
    expect(pickWeighted([...yields], () => 0)).toBe('iron');
    expect(pickWeighted([...yields], () => 0.79)).toBe('iron');
  });

  it('picks the second entry once the roll passes the first entry’s share', () => {
    const yields = [
      { material: 'iron', weight: 4 },
      { material: 'slag', weight: 1 },
    ] as const;

    expect(pickWeighted([...yields], () => 0.8)).toBe('slag');
    expect(pickWeighted([...yields], () => 0.999)).toBe('slag');
  });

  it('defaults to Math.random when no random function is supplied', () => {
    const yields = [{ material: 'carbon', weight: 1 }] as const;

    expect(pickWeighted([...yields])).toBe('carbon');
  });
});
