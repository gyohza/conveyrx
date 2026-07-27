import { computeEvalOrder } from '../core/eval-order';
import type { SimState } from '../core/state';
import { START_CASH } from './economy';

export const STAGE1_GRID = { width: 9, height: 5 };
export const STAGE1_SINK_POS = { x: 5, y: 2 };
export const STAGE1_SOURCES = [
  {
    position: { x: 1, y: 2 },
    yields: [{ material: 'sand' as const, weight: 5 }],
  },
  {
    position: { x: 7, y: 4 },
    yields: [
      { material: 'iron' as const, weight: 4 },
      { material: 'slag' as const, weight: 1 },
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
    flags: { everPlacedFilter: false },
    evalOrder: [],
    base: null,
    subscriber: null,
    subscribed: false,
  };
  state.evalOrder = computeEvalOrder(state);
  return state;
}
