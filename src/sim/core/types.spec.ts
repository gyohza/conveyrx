import { describe, expect, it } from 'vitest';
import { oppositeDirection, samePos } from './types';

describe('samePos', () => {
  it('is true when both coordinates match', () => {
    expect(samePos({ x: 3, y: 5 }, { x: 3, y: 5 })).toBe(true);
  });

  it('is false when either coordinate differs', () => {
    expect(samePos({ x: 3, y: 5 }, { x: 4, y: 5 })).toBe(false);
    expect(samePos({ x: 3, y: 5 }, { x: 3, y: 6 })).toBe(false);
  });
});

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
