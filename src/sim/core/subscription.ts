import type { SimState } from './state';

export function resetSequence(source: { cursor: number; ticksSinceLastSpawn: number }): void {
  source.cursor = 0;
  source.ticksSinceLastSpawn = 0;
}

/** Every source replays from scratch on its next subscription, matching RxJS's per-subscription semantics. */
export function unsubscribeAll(state: SimState): void {
  state.subscribed = false;
  Object.values(state.sources).forEach(resetSequence);
}

/** One shared switch stands in for a single downstream `.subscribe()` call across every source. */
export function toggleSubscribe(state: SimState): void {
  if (state.subscribed) unsubscribeAll(state);
  else state.subscribed = true;
}
