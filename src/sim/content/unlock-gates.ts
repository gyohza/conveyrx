import { buildCost } from '../core/editing';
import type { GateCondition } from '../core/gate-condition';
import { CREATION_KINDS } from './creation-kinds';

/** Chosen so the "slag costs money" lesson (`slag-reaches-subscriber`) lands more than once before
 * `filter` arrives to fix it — one bad sale could be a fluke, two is a pattern. */
export const FILTER_UNLOCK_SLAG_SALE_COUNT = 2;

export type UnlockableToolKind = 'of' | 'from' | 'map' | 'filter' | 'take';

/**
 * The single source of truth for what unlocks each build-tool button — consumed by both the
 * toolbar (which button to show) and the milestone that nudges the player toward it, so the two
 * can never drift apart the way duplicated `everAffordable(peakCash, …)` checks used to.
 */
export function unlockGateFor(toolKind: UnlockableToolKind): GateCondition {
  switch (toolKind) {
    case 'of':
      return { kind: 'cash', threshold: CREATION_KINDS.of.cost };
    case 'from':
      return { kind: 'flag', flag: 'everPlacedFilter' };
    case 'map':
      return { kind: 'cash', threshold: buildCost({ type: 'machine', kind: 'map' }) };
    case 'take':
      return { kind: 'cash', threshold: buildCost({ type: 'machine', kind: 'take' }) };
    case 'filter':
      return { kind: 'production', material: 'slag', count: FILTER_UNLOCK_SLAG_SALE_COUNT };
  }
}
