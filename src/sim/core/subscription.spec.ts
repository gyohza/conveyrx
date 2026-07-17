import { describe, expect, it } from 'vitest';
import { toggleSubscribe } from './subscription';
import { addSource, emptyState } from '../testing/state-builder';

describe('toggleSubscribe', () => {
  it('flips subscribed off then on', () => {
    const state = emptyState();
    state.subscribed = false;

    toggleSubscribe(state);
    expect(state.subscribed).toBe(true);

    toggleSubscribe(state);
    expect(state.subscribed).toBe(false);
  });

  it("resets every source's cursor and timers when transitioning to unsubscribed, so every source always replays fresh", () => {
    const state = emptyState();
    state.subscribed = true;
    const source = addSource(state, { x: 0, y: 0 });
    source.cursor = 2;
    source.ticksSinceLastSpawn = 15;

    toggleSubscribe(state);

    expect(source.cursor).toBe(0);
    expect(source.ticksSinceLastSpawn).toBe(0);
  });

  it('leaves in-progress counters untouched when transitioning to subscribed', () => {
    const state = emptyState();
    state.subscribed = false;
    const source = addSource(state, { x: 0, y: 0 });
    source.cursor = 2;

    toggleSubscribe(state);

    expect(source.cursor).toBe(2);
  });
});
