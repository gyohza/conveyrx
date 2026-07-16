import { SOURCE_KINDS } from '../content/source-kinds';
import type { SourceKind } from '../content/source-kinds';
import type { SimState } from './state';
import type { EntityId } from './types';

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

export type SetSourceKindResult =
  | { ok: true }
  | { ok: false; reason: 'not-found' | 'subscribed' | 'insufficient-cash' | 'unchanged' };

export function setSourceKind(
  state: SimState,
  sourceId: EntityId,
  kind: SourceKind,
): SetSourceKindResult {
  const source = state.sources[sourceId];
  if (!source) return { ok: false, reason: 'not-found' };
  if (state.subscribed) return { ok: false, reason: 'subscribed' };
  if (source.kind === kind) return { ok: false, reason: 'unchanged' };

  const cost = SOURCE_KINDS[kind].upgradeCost;
  if (state.economy.cash < cost) return { ok: false, reason: 'insufficient-cash' };

  state.economy.cash -= cost;
  source.kind = kind;
  resetSequence(source);
  return { ok: true };
}
