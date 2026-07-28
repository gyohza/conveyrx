import { computeEvalOrder } from '../core/eval-order';
import type { WorldExpansion } from '../core/expansion';
import type { SimState } from '../core/state';
import { START_CASH, takeCost } from './economy';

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

/**
 * The iron source is the first thing on the map that yields a byproduct, so it is what makes `filter`
 * worth unlocking — it has to arrive *after* the player has a working single-material line, or the
 * slag lesson lands before there is anything to filter it out of. Placing `take` earns the reveal;
 * the cash branch keeps a player who never places one from stalling out permanently.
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
