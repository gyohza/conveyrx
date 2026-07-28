import { describe, expect, it } from 'vitest';
import { intervalPeriodCost, ofSlotCost } from './economy';
import { CREATION_KINDS } from './creation-kinds';

describe('ofSlotCost', () => {
  it('doubles per slot already filled, starting at $2', () => {
    expect(ofSlotCost(0)).toBe(2);
    expect(ofSlotCost(1)).toBe(4);
    expect(ofSlotCost(2)).toBe(8);
    expect(ofSlotCost(3)).toBe(16);
    expect(ofSlotCost(4)).toBe(32);
  });
});

describe('intervalPeriodCost', () => {
  it('charges more the shorter the period, so a faster stream is never simply better', () => {
    const periods = [...CREATION_KINDS.interval.availablePeriodTicks!].sort((a, b) => a - b);
    const costs = periods.map(intervalPeriodCost);

    expect(costs).toEqual([...costs].sort((a, b) => b - a));
    expect(new Set(costs).size).toBe(costs.length);
  });

  it('scales inversely with the period, so twice the rate costs twice as much', () => {
    expect(intervalPeriodCost(10)).toBe(intervalPeriodCost(20) * 2);
  });
});
