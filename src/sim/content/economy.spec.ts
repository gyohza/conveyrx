import { describe, expect, it } from 'vitest';
import { ofSlotCost } from './economy';

describe('ofSlotCost', () => {
  it('doubles per slot already filled, starting at $2', () => {
    expect(ofSlotCost(0)).toBe(2);
    expect(ofSlotCost(1)).toBe(4);
    expect(ofSlotCost(2)).toBe(8);
    expect(ofSlotCost(3)).toBe(16);
    expect(ofSlotCost(4)).toBe(32);
  });
});
