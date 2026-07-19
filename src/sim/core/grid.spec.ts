import { describe, expect, it } from 'vitest';
import { findMine } from './grid';
import { emptyState } from '../testing/state-builder';

describe('findMine', () => {
  it('returns the mine at the given position', () => {
    const state = emptyState(5, 5);
    state.mines.push({ position: { x: 2, y: 3 }, sequence: ['carbon'] });

    expect(findMine(state, { x: 2, y: 3 })?.sequence).toEqual(['carbon']);
  });

  it('returns undefined when no mine is at the position', () => {
    const state = emptyState(5, 5);
    state.mines.push({ position: { x: 2, y: 3 }, sequence: ['carbon'] });

    expect(findMine(state, { x: 0, y: 0 })).toBeUndefined();
  });
});
