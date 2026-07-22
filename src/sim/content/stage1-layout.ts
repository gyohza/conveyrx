import { computeEvalOrder } from '../core/eval-order';
import type { SimState } from '../core/state';
import { START_CASH } from './economy';
import { parseStageMap } from './map-format';

const STAGE1_MAP = `
  .  .        .  .  .  .  .  .  .
  .  .        .  .  .  .  .  .  .
  .  MSSSSS   .  .  .  S  .  .  .
  .  .        .  .  .  .  .  .  .
  .  .        .  .  .  .  .  .  .
  .  .  MIIIIX  .  .  .  .  .  .
  .  .  MCCCCC  .  .  MUUUUX  .  .  .
  .  .        .  .  .  .  .  .  .
`;

const parsed = parseStageMap(STAGE1_MAP);

export const STAGE1_GRID = parsed.grid;
export const STAGE1_SINK_POS = parsed.sinkPos;
export const STAGE1_MINES = parsed.mines;

export function createStage1State(): SimState {
  const state: SimState = {
    tick: 0,
    nextPacketId: 1,
    nextEntityId: 1,
    grid: { ...STAGE1_GRID },
    sources: {},
    sinks: {},
    machines: {},
    conveyors: {},
    packets: {},
    mines: STAGE1_MINES.map((mine) => ({
      position: { ...mine.position },
      yields: mine.yields.map((y) => ({ ...y })),
    })),
    economy: { cash: START_CASH, research: 0, peakCash: START_CASH, saleCount: 0 },
    evalOrder: [],
    base: null,
    subscriber: null,
    subscribed: false,
  };
  state.evalOrder = computeEvalOrder(state);
  return state;
}
