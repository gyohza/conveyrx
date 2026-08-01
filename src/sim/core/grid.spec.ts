import { describe, expect, it } from 'vitest';
import { findSource } from './grid';
import { emptyState } from '../testing/state-builder';
import { makeSource } from '../content/sources';

describe('findSource', () => {
  it('returns the source at the given position', () => {
    const state = emptyState(5, 5);
    state.sources.push(makeSource({ x: 2, y: 3 }, [{ material: 'carbon', weight: 1 }]));

    expect(findSource(state, { x: 2, y: 3 })?.yields).toEqual([{ material: 'carbon', weight: 1 }]);
  });

  it('returns undefined when no source is at the position', () => {
    const state = emptyState(5, 5);
    state.sources.push(makeSource({ x: 2, y: 3 }, [{ material: 'carbon', weight: 1 }]));

    expect(findSource(state, { x: 0, y: 0 })).toBeUndefined();
  });
});
