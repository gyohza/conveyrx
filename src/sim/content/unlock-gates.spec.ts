import { describe, expect, it } from 'vitest';
import { buildCost } from '../core/editing';
import { isGateSatisfied } from '../core/gate-condition';
import { emptyState } from '../testing/state-builder';
import {
  COMBINE_LATEST_UNLOCK_STEEL_SALE_COUNT,
  FILTER_UNLOCK_SLAG_SALE_COUNT,
  ZIP_UNLOCK_CARBON_SALE_COUNT,
  unlockGateFor,
} from './unlock-gates';
import { COPPER_FLATS_STEEL_COUNT } from './stage1-layout';
import { CREATION_KINDS } from './creation-kinds';

describe('unlockGateFor', () => {
  it("of is gated on its own (zero) placement cost, so it's unlocked from the start", () => {
    const state = emptyState();
    state.economy.peakCash = 0;

    expect(isGateSatisfied(state, unlockGateFor('of'))).toBe(true);
    expect(unlockGateFor('of')).toEqual({ kind: 'cash', threshold: CREATION_KINDS.of.cost });
  });

  it('from is gated on filter ever having been placed, not cash', () => {
    const state = emptyState();
    state.economy.peakCash = 100000;
    expect(isGateSatisfied(state, unlockGateFor('from'))).toBe(false);

    state.flags.everPlacedFilter = true;
    expect(isGateSatisfied(state, unlockGateFor('from'))).toBe(true);
  });

  it('interval is gated behind from, so the endless stream arrives after the finite one', () => {
    const state = emptyState();
    state.economy.peakCash = 100000;
    state.flags.everPlacedFilter = true;
    expect(isGateSatisfied(state, unlockGateFor('interval'))).toBe(false);

    state.flags.everPlacedFrom = true;
    expect(isGateSatisfied(state, unlockGateFor('interval'))).toBe(true);
  });

  it('map and take are gated on peakCash reaching their build cost', () => {
    const state = emptyState();
    state.economy.peakCash = buildCost({ type: 'machine', kind: 'map' });
    expect(isGateSatisfied(state, unlockGateFor('map'))).toBe(true);

    state.economy.peakCash = buildCost({ type: 'machine', kind: 'take' }) - 1;
    expect(isGateSatisfied(state, unlockGateFor('take'))).toBe(false);
  });

  it('filter is gated on slag sale count, not cash', () => {
    const state = emptyState();
    state.economy.peakCash = 100000;
    expect(isGateSatisfied(state, unlockGateFor('filter'))).toBe(false);

    state.economy.materialSaleCounts.slag = FILTER_UNLOCK_SLAG_SALE_COUNT;
    expect(isGateSatisfied(state, unlockGateFor('filter'))).toBe(true);
  });
});

describe('zip unlock', () => {
  it('opens once carbon has actually been sold, meaning both streams are live', () => {
    const state = emptyState();
    state.economy.peakCash = 0;
    const gate = unlockGateFor('zip');

    expect(isGateSatisfied(state, gate)).toBe(false);

    state.economy.materialSaleCounts.carbon = ZIP_UNLOCK_CARBON_SALE_COUNT;
    expect(isGateSatisfied(state, gate)).toBe(true);
  });

  it('also opens on cash alone, so never selling raw carbon only delays it', () => {
    const state = emptyState();
    state.economy.peakCash = buildCost({ type: 'machine', kind: 'zip' });

    expect(isGateSatisfied(state, unlockGateFor('zip'))).toBe(true);
  });
});

describe('combineLatest unlock', () => {
  it('opens on steel sold, so the contrast lands only after zip has been felt', () => {
    const state = emptyState();
    state.economy.peakCash = 0;
    const gate = unlockGateFor('combineLatest');

    expect(isGateSatisfied(state, gate)).toBe(false);

    state.economy.materialSaleCounts.steel = COMBINE_LATEST_UNLOCK_STEEL_SALE_COUNT;
    expect(isGateSatisfied(state, gate)).toBe(true);
  });

  it('lands clear of Copper Flats, so the two reveals stagger instead of arriving together', () => {
    expect(COMBINE_LATEST_UNLOCK_STEEL_SALE_COUNT).toBeGreaterThan(COPPER_FLATS_STEEL_COUNT);
  });

  it('also opens on cash alone, at the price that stops it simply replacing zip', () => {
    const state = emptyState();
    state.economy.peakCash = buildCost({ type: 'machine', kind: 'combineLatest' });

    expect(isGateSatisfied(state, unlockGateFor('combineLatest'))).toBe(true);
    expect(buildCost({ type: 'machine', kind: 'combineLatest' })).toBeGreaterThan(
      buildCost({ type: 'machine', kind: 'zip' }),
    );
  });
});
