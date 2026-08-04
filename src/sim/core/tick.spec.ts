import { describe, expect, it } from 'vitest';
import { stepN, tick } from './tick';
import { place, reconfigureMachine } from './editing';
import { addSubscriberFunction } from './subscriber';
import { toggleSubscribe } from './subscription';
import {
  CASH_FLOOR,
  CASH_FLOOR_REGROWTH_PER_TICK,
  SUBSCRIPTION_UPKEEP_PER_TICK,
} from '../content/economy';
import { MATERIALS } from '../content/materials';
import { CREATION_KINDS } from '../content/creation-kinds';
import { STAGE1_SOURCES, STAGE1_SINK_POS, createStage1State } from '../content/stage1-layout';
import type { SimState } from './state';

// Wires the stage 1 anchors together: an observable built on the first source → conveyors → map
// machine → a placed Subscriber, then subscribes (nothing runs until that happens).
function buildWorkingLine(): SimState {
  const state = createStage1State();
  state.economy.cash = 1000;
  const sourcePos = STAGE1_SOURCES[0].position;
  place(state, { type: 'observable', kind: 'from' }, sourcePos);
  const y = sourcePos.y;
  const endX = STAGE1_SINK_POS.x;
  const machineX = sourcePos.x + 1;
  const sellX = sourcePos.x + 2;
  for (let x = sourcePos.x + 1; x < endX; x++) {
    place(state, { type: 'conveyor', direction: 'east' }, { x, y });
    if (x === machineX) {
      place(state, { type: 'machine', kind: 'map' }, { x, y });
      reconfigureMachine(state, { x, y }, { kind: 'map', recipeId: 'makeGlass' });
    }
    if (x === sellX) {
      place(state, { type: 'machine', kind: 'switchMap' }, { x, y });
      reconfigureMachine(state, { x, y }, { kind: 'switchMap', method: 'sellGlass' });
    }
  }
  place(state, { type: 'subscriber' }, { x: endX, y });
  addSubscriberFunction(state, 'next', 'deposit');
  toggleSubscribe(state);
  return state;
}

describe('tick / stepN — full player-built pipeline', () => {
  it('does nothing at all while the observable is unsubscribed', () => {
    const state = createStage1State(); // starts unsubscribed
    const cashBefore = state.economy.cash;

    stepN(state, CREATION_KINDS.from.rateTicks! * 2, { collectEvents: false });

    expect(state.economy.cash).toBe(cashBefore);
    expect(Object.keys(state.packets)).toHaveLength(0);
  });

  it('carries packets from observable through the map machine to the sink, converting sand to glass', () => {
    const state = buildWorkingLine();
    const cashBefore = state.economy.cash;

    // The from observable's full emission count plus enough ticks for the last one to transit.
    stepN(state, CREATION_KINDS.from.rateTicks! * CREATION_KINDS.from.sequenceLength! + 120, {
      collectEvents: false,
    });
    // Each sale is worth the glass price; the tiny upkeep drain is far smaller than the
    // income from even one sale, so cash must have grown substantially.
    expect(state.economy.cash).toBeGreaterThan(cashBefore + MATERIALS.glass.sellPrice * 2);
    expect(Object.keys(state.packets)).toHaveLength(0);
    expect(Object.values(state.conveyors).every((c) => c.slot === null)).toBe(true);
  });

  it('emits a packetSpawned event exactly when the observable produces its first packet', () => {
    const state = buildWorkingLine();

    const { events } = stepN(state, CREATION_KINDS.from.rateTicks!);

    expect(events.filter((e) => e.type === 'packetSpawned')).toHaveLength(1);
  });

  it('stalls all the way back to the observable when the line is disconnected mid-way, and still leaks upkeep', () => {
    const state = createStage1State();
    state.economy.cash = 1000;
    const sourcePos = STAGE1_SOURCES[0].position;
    place(state, { type: 'observable', kind: 'from' }, sourcePos);
    // A dead-end conveyor: observable drains onto it, then everything jams.
    place(state, { type: 'conveyor', direction: 'east' }, { x: sourcePos.x + 1, y: sourcePos.y });
    toggleSubscribe(state);
    const cashAfterBuilding = state.economy.cash;

    // Past the second spawn (which jams in the observable's own output, since the dead-end
    // conveyor is already occupied by the first), well before a third would be attempted.
    const ticks = CREATION_KINDS.from.rateTicks! * 2 + 5;
    stepN(state, ticks, { collectEvents: false });

    // One packet stuck on the belt, one waiting in the observable output — no more spawns fit.
    expect(Object.keys(state.packets)).toHaveLength(2);
    // A disconnected line earns nothing, so the only change is `ticks` worth of upkeep.
    expect(state.economy.cash).toBeCloseTo(
      cashAfterBuilding - SUBSCRIPTION_UPKEEP_PER_TICK * ticks,
      10,
    );
  });

  it('regrows cash below the floor by exactly one regrowth tick per tick, and never past it', () => {
    const state = createStage1State();
    state.economy.cash = CASH_FLOOR - 1;

    const { state: after } = tick(state);

    expect(after.economy.cash).toBeCloseTo(CASH_FLOOR - 1 + CASH_FLOOR_REGROWTH_PER_TICK, 10);

    for (let i = 0; i < 1000; i++) tick(state);

    expect(state.economy.cash).toBe(CASH_FLOOR);
  });

  it('leaves cash untouched once at or above the floor', () => {
    const state = createStage1State();
    state.economy.cash = CASH_FLOOR;

    tick(state);

    expect(state.economy.cash).toBe(CASH_FLOOR);
  });

  it('produces identical results stepped one tick at a time or via a single stepN call (determinism)', () => {
    const singleStepped = buildWorkingLine();
    for (let i = 0; i < 100; i++) tick(singleStepped);

    const batched = buildWorkingLine();
    stepN(batched, 100, { collectEvents: false });

    expect(batched).toEqual(singleStepped);
  });
});
