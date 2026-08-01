import { describe, expect, it } from 'vitest';
import { applyExpansions } from './expansion';
import type { WorldExpansion } from './expansion';
import { emptyState } from '../testing/state-builder';
import { makeSource } from '../content/sources';

const IRON_RIDGE: WorldExpansion = {
  id: 'iron-ridge',
  gate: { kind: 'flag', flag: 'everPlacedTake' },
  grid: { width: 11, height: 7 },
  sources: [makeSource({ x: 9, y: 5 }, [{ material: 'iron', weight: 1 }])],
};

describe('applyExpansions', () => {
  it('leaves the map untouched while the gate is shut', () => {
    const state = emptyState();
    const before = { ...state.grid };

    expect(applyExpansions(state, [IRON_RIDGE])).toEqual([]);
    expect(state.grid).toEqual(before);
    expect(state.sources).toHaveLength(0);
  });

  it('grows the grid and adds the sources once the gate opens', () => {
    const state = emptyState();
    state.flags.everPlacedTake = true;

    expect(applyExpansions(state, [IRON_RIDGE])).toEqual(['iron-ridge']);
    expect(state.grid).toEqual({ width: 11, height: 7 });
    expect(state.sources).toHaveLength(1);
    expect(state.sources[0].position).toEqual({ x: 9, y: 5 });
  });

  it('applies only once, so a second pass cannot duplicate the source', () => {
    const state = emptyState();
    state.flags.everPlacedTake = true;
    applyExpansions(state, [IRON_RIDGE]);

    expect(applyExpansions(state, [IRON_RIDGE])).toEqual([]);
    expect(state.sources).toHaveLength(1);
  });

  it('copies source data rather than sharing it with the content definition', () => {
    const state = emptyState();
    state.flags.everPlacedTake = true;
    applyExpansions(state, [IRON_RIDGE]);

    state.sources[0].position.x = 0;
    expect(IRON_RIDGE.sources[0].position.x).toBe(9);
  });

  it('never shrinks a grid that is already larger than the expansion', () => {
    const state = emptyState();
    state.grid = { width: 20, height: 20 };
    state.flags.everPlacedTake = true;

    applyExpansions(state, [IRON_RIDGE]);

    expect(state.grid).toEqual({ width: 20, height: 20 });
  });

  it('opens a gate that any one of its branches satisfies', () => {
    const either: WorldExpansion = {
      ...IRON_RIDGE,
      gate: {
        kind: 'any',
        conditions: [
          { kind: 'flag', flag: 'everPlacedTake' },
          { kind: 'cash', threshold: 100 },
        ],
      },
    };
    const state = emptyState();
    state.economy.peakCash = 100;

    expect(applyExpansions(state, [either])).toEqual(['iron-ridge']);
  });
});
