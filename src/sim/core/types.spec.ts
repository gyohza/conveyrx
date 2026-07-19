import { describe, expect, it } from 'vitest';
import { oppositeDirection } from './types';

describe('oppositeDirection', () => {
  it('flips north and south', () => {
    expect(oppositeDirection('north')).toBe('south');
    expect(oppositeDirection('south')).toBe('north');
  });

  it('flips east and west', () => {
    expect(oppositeDirection('east')).toBe('west');
    expect(oppositeDirection('west')).toBe('east');
  });
});
