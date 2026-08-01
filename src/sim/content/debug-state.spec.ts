import { describe, expect, it } from 'vitest';
import { isGateSatisfied } from '../core/gate-condition';
import { unlockGateFor } from './unlock-gates';
import type { UnlockableToolKind } from './unlock-gates';
import { COAL_SEAM_EXPANSION_ID, FINAL_GRID, IRON_RIDGE_EXPANSION_ID } from './stage1-layout';
import { PLACED_SOURCES } from './sources';
import { DEBUG_CASH, createDebugState } from './debug-state';

const ALL_TOOL_KINDS: UnlockableToolKind[] = [
  'of',
  'from',
  'interval',
  'map',
  'filter',
  'take',
  'zip',
];

describe('createDebugState', () => {
  it('starts with the debug cash balance', () => {
    const state = createDebugState();

    expect(state.economy.cash).toBe(DEBUG_CASH);
  });

  it.each(ALL_TOOL_KINDS)('satisfies the unlock gate for %s', (kind) => {
    const state = createDebugState();

    expect(isGateSatisfied(state, unlockGateFor(kind))).toBe(true);
  });

  it('lands every world expansion, so the whole map is available', () => {
    const state = createDebugState();

    expect(state.appliedExpansions).toContain(IRON_RIDGE_EXPANSION_ID);
    expect(state.appliedExpansions).toContain(COAL_SEAM_EXPANSION_ID);
  });

  it('grows the grid and sources to match the landed expansions', () => {
    const state = createDebugState();

    expect(state.grid).toEqual(FINAL_GRID);
    expect(state.sources).toHaveLength(PLACED_SOURCES.length);
  });

  it('leaves the map itself empty, so operators can be validated from a clean slate', () => {
    const state = createDebugState();

    expect(Object.keys(state.observables)).toHaveLength(0);
    expect(Object.keys(state.machines)).toHaveLength(0);
    expect(Object.keys(state.conveyors)).toHaveLength(0);
    expect(state.base).toBeNull();
  });

  it('hands back an independent state each call', () => {
    const first = createDebugState();
    first.economy.cash = 0;

    expect(createDebugState().economy.cash).toBe(DEBUG_CASH);
  });
});
