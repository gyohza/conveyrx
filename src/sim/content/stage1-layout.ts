import { computeEvalOrder } from '../core/eval-order';
import type { WorldExpansion } from '../core/expansion';
import type { SimState } from '../core/state';
import { INTERVAL_COST, START_CASH, takeCost } from './economy';

/**
 * Deliberately just wide enough for the setup arc — one source, a straight run of pipe, and the
 * Subscriber at the end of it. Everything beyond arrives via {@link STAGE1_EXPANSIONS}.
 */
export const STAGE1_GRID = { width: 7, height: 5 };
export const STAGE1_SINK_POS = { x: 5, y: 2 };
export const STAGE1_SOURCES = [
  {
    position: { x: 1, y: 2 },
    yields: [{ material: 'sand' as const, weight: 5 }],
  },
];

export const IRON_RIDGE_EXPANSION_ID = 'iron-ridge';
export const COAL_SEAM_EXPANSION_ID = 'coal-seam';

/**
 * A playtest value, not a derived one. Iron accumulates far faster than slag did — an 80/20 yield
 * split, and slag gets filtered out — so the "twice is a pattern" count behind
 * `FILTER_UNLOCK_SLAG_SALE_COUNT` does not transfer.
 */
export const COAL_SEAM_IRON_SALE_COUNT = 12;

/**
 * The iron source is the first thing on the map that yields a byproduct, so it is what makes `filter`
 * worth unlocking — it has to arrive *after* the player has a working single-material line, or the
 * slag lesson lands before there is anything to filter it out of. Placing `take` earns the reveal;
 * the cash branch keeps a player who never places one from stalling out permanently.
 *
 * Coal Seam then makes joining worth unlocking: a second Observable is the only way to reach a
 * two-input recipe, since there are no splitters. Its gate is deliberately production rather than a
 * flag — every flag in the chain already fires an operator reveal, and reusing one would land two
 * reveals on a single trigger. Production instead decouples it from the operator ladder, so it
 * arrives on the player's own schedule: a player not yet running iron cannot trip it early, which
 * is correct, since Coal Seam is worth nothing to them yet.
 */
export const STAGE1_EXPANSIONS: readonly WorldExpansion[] = [
  {
    id: IRON_RIDGE_EXPANSION_ID,
    gate: {
      kind: 'any',
      conditions: [
        { kind: 'flag', flag: 'everPlacedTake' },
        { kind: 'cash', threshold: takeCost(1) * 1.5 },
      ],
    },
    grid: { width: 11, height: 7 },
    sources: [
      {
        position: { x: 9, y: 5 },
        yields: [
          { material: 'iron', weight: 4 },
          { material: 'slag', weight: 1 },
        ],
      },
    ],
  },
  {
    id: COAL_SEAM_EXPANSION_ID,
    gate: {
      kind: 'any',
      conditions: [
        { kind: 'production', material: 'iron', count: COAL_SEAM_IRON_SALE_COUNT },
        { kind: 'cash', threshold: INTERVAL_COST * 1.5 },
      ],
    },
    grid: { width: 13, height: 9 },
    sources: [
      {
        position: { x: 11, y: 7 },
        yields: [{ material: 'carbon', weight: 5 }],
      },
    ],
  },
];

export function createStage1State(): SimState {
  const state: SimState = {
    tick: 0,
    nextPacketId: 1,
    nextEntityId: 1,
    grid: { ...STAGE1_GRID },
    observables: {},
    sinks: {},
    machines: {},
    conveyors: {},
    packets: {},
    sources: STAGE1_SOURCES.map((source) => ({
      position: { ...source.position },
      yields: source.yields.map((y) => ({ ...y })),
    })),
    economy: {
      cash: START_CASH,
      research: 0,
      peakCash: START_CASH,
      saleCount: 0,
      materialSaleCounts: {},
    },
    flags: { everPlacedFilter: false, everPlacedTake: false, everPlacedFrom: false },
    appliedExpansions: [],
    evalOrder: [],
    base: null,
    subscriber: null,
    subscribed: false,
  };
  state.evalOrder = computeEvalOrder(state);
  return state;
}
