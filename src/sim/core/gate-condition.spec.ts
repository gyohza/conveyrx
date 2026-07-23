import { describe, expect, it } from 'vitest';
import { isGateSatisfied } from './gate-condition';
import { emptyState } from '../testing/state-builder';

describe('isGateSatisfied', () => {
  it('cash gate compares against peakCash, not live cash', () => {
    const state = emptyState();
    state.economy.cash = 0;
    state.economy.peakCash = 50;

    expect(isGateSatisfied(state, { kind: 'cash', threshold: 50 })).toBe(true);
    expect(isGateSatisfied(state, { kind: 'cash', threshold: 51 })).toBe(false);
  });

  it('production gate compares a material sale count against a threshold', () => {
    const state = emptyState();
    state.economy.materialSaleCounts.slag = 2;

    expect(isGateSatisfied(state, { kind: 'production', material: 'slag', count: 2 })).toBe(true);
    expect(isGateSatisfied(state, { kind: 'production', material: 'slag', count: 3 })).toBe(false);
  });

  it('production gate treats an absent material as zero sales', () => {
    const state = emptyState();

    expect(isGateSatisfied(state, { kind: 'production', material: 'slag', count: 1 })).toBe(false);
  });

  it('flag gate reads the named boolean straight off state.flags', () => {
    const state = emptyState();
    state.flags.everPlacedFilter = true;

    expect(isGateSatisfied(state, { kind: 'flag', flag: 'everPlacedFilter' })).toBe(true);
  });
});
