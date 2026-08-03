import { describe, expect, it } from 'vitest';
import { observableCap, observableRateTicks, stepObservable } from './observable';
import { findSource } from './grid';
import { toggleSubscribe } from './subscription';
import type { ObservableEntity } from './entities';
import type { SimEvent } from './events';
import type { SimState } from './state';
import { addConveyor, addObservable, emptyState } from '../testing/state-builder';
import { CREATION_KINDS } from '../content/creation-kinds';
import { SUBSCRIPTION_UPKEEP_PER_TICK } from '../content/economy';
import { STAGE1_SOURCES } from '../content/stage1-layout';

describe('stepObservable', () => {
  it('produces nothing while unsubscribed, even past its rate interval', () => {
    const state = emptyState();
    state.subscribed = false;
    const observable = addObservable(state, { x: 0, y: 0 });

    for (let i = 0; i < CREATION_KINDS.from.rateTicks! + 5; i++) stepObservable(state, observable);

    expect(observable.output.queue).toEqual([]);
    expect(state.economy.cash).toBe(100);
  });

  it('does not spawn before its rate interval has elapsed', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 });

    const events = stepObservable(state, observable);

    expect(events.filter((e) => e.type === 'packetSpawned')).toEqual([]);
    expect(observable.output.queue).toEqual([]);
  });

  it('spawns a packet of its configured material once the rate interval elapses', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon'] });

    for (let i = 0; i < CREATION_KINDS.from.rateTicks!; i++) stepObservable(state, observable);

    const packetId = observable.output.queue[0];
    expect(state.packets[packetId]).toMatchObject({ material: 'carbon' });
  });

  it("stops emitting once it has produced its kind's full sequence, while remaining subscribed", () => {
    const state = emptyState(20, 4, 1000);
    // Output large enough to hold the whole sequence, so backpressure never masks completion.
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      {
        outputCapacity: CREATION_KINDS.from.sequenceLength,
      },
    );

    const totalTicks = CREATION_KINDS.from.rateTicks! * (CREATION_KINDS.from.sequenceLength! + 3);
    let spawnCount = 0;
    for (let i = 0; i < totalTicks; i++) {
      spawnCount += stepObservable(state, observable).filter(
        (e) => e.type === 'packetSpawned',
      ).length;
    }

    expect(spawnCount).toBe(CREATION_KINDS.from.sequenceLength);
    expect(state.subscribed).toBe(true); // still subscribed — completion isn't the same as off
  });

  it('charges upkeep every single tick while subscribed, whether or not it is producing', () => {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(state, { x: 0, y: 0 });
    const cashBefore = state.economy.cash;

    for (let i = 0; i < 10; i++) stepObservable(state, observable);

    expect(state.economy.cash).toBeCloseTo(cashBefore - SUBSCRIPTION_UPKEEP_PER_TICK * 10, 10);
  });

  it('keeps upkeep charges free of floating-point drift', () => {
    const state = emptyState(20, 4, 100);
    const observable = addObservable(state, { x: 0, y: 0 });

    for (let i = 0; i < 3; i++) stepObservable(state, observable);

    expect(state.economy.cash).toBe(99.97);
  });

  it('charges no upkeep at all while unsubscribed', () => {
    const state = emptyState(20, 4, 1000);
    state.subscribed = false;
    const observable = addObservable(state, { x: 0, y: 0 });
    const cashBefore = state.economy.cash;

    for (let i = 0; i < 200; i++) stepObservable(state, observable);

    expect(state.economy.cash).toBe(cashBefore);
  });

  it('holds the spawn (without losing its place) while its output is still occupied', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 });

    for (let i = 0; i < CREATION_KINDS.from.rateTicks!; i++) stepObservable(state, observable); // spawns; output full
    const events = stepObservable(state, observable);

    expect(events.filter((e) => e.type === 'packetSpawned')).toEqual([]);
    expect(observable.output.queue).toHaveLength(1);
  });

  it('drains its waiting packet onto an adjacent conveyor in its facing direction', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 });
    const conveyor = addConveyor(state, { x: 1, y: 0 }, 'east');

    for (let i = 0; i < CREATION_KINDS.from.rateTicks!; i++) stepObservable(state, observable); // spawn onto own output
    const events = stepObservable(state, observable); // drain to conveyor

    const movedEvent = events.find((e) => e.type === 'packetMoved');
    expect(conveyor.slot).not.toBeNull();
    expect(movedEvent).toEqual({
      type: 'packetMoved',
      packetId: conveyor.slot,
      position: { x: 1, y: 0 },
    });
  });

  it('an of observable with no slots bought yet emits nothing, even while subscribed', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 0 });

    for (let i = 0; i < CREATION_KINDS.of.rateTicks! * 3; i++) stepObservable(state, observable);

    expect(observable.output.queue).toEqual([]);
  });

  it('an of observable draws each bought slot from the source odds as it emits it, then stops', () => {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      {
        kind: 'of',
        slots: 2,
        yields: [
          { material: 'iron', weight: 4 },
          { material: 'slag', weight: 1 },
        ],
        outputCapacity: 2,
      },
    );
    const rolls = [0.999, 0];
    let call = 0;

    const totalTicks = CREATION_KINDS.of.rateTicks! * 5;
    const spawned: string[] = [];
    for (let i = 0; i < totalTicks; i++) {
      const events = stepObservable(state, observable, () => rolls[call++]);
      for (const event of events) {
        if (event.type === 'packetSpawned') spawned.push(event.material);
      }
    }

    expect(spawned).toEqual(['slag', 'iron']);
    expect(observable.sequence).toEqual(['slag', 'iron']);
    expect(call).toBe(2); // one roll per emission — nothing was drawn ahead of time
  });

  it('a from observable on a mixed-yield source draws each value live, per a fake random sequence', () => {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      {
        yields: [
          { material: 'iron', weight: 4 },
          { material: 'slag', weight: 1 },
        ],
        outputCapacity: CREATION_KINDS.from.sequenceLength,
      },
    );
    const rolls = [0, 0.1, 0.999, 0.2, 0.3, 0.9];
    let call = 0;
    const fakeRandom = () => rolls[call++];

    const totalTicks = CREATION_KINDS.from.rateTicks! * CREATION_KINDS.from.sequenceLength!;
    const spawned: string[] = [];
    for (let i = 0; i < totalTicks; i++) {
      const events = stepObservable(state, observable, fakeRandom);
      for (const event of events) {
        if (event.type === 'packetSpawned') spawned.push(event.material);
      }
    }

    expect(spawned).toEqual(['iron', 'iron', 'slag', 'iron', 'iron', 'slag']);
    expect(observable.sequence).toEqual(spawned);
  });

  it('a from observable emits exactly sequenceLength packets on each stage-1 source, regardless of token length', () => {
    for (const source of STAGE1_SOURCES) {
      const state = emptyState(20, 4, 1000);
      const observable = addObservable(
        state,
        { x: 0, y: 0 },
        { yields: source.yields, outputCapacity: CREATION_KINDS.from.sequenceLength },
      );

      const totalTicks = CREATION_KINDS.from.rateTicks! * (CREATION_KINDS.from.sequenceLength! + 3);
      let spawnCount = 0;
      for (let i = 0; i < totalTicks; i++) {
        spawnCount += stepObservable(state, observable).filter(
          (e) => e.type === 'packetSpawned',
        ).length;
      }

      expect(spawnCount).toBe(CREATION_KINDS.from.sequenceLength);
    }
  });

  it('an interval with no period picked yet emits nothing, however long it stays subscribed', () => {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'interval' });

    for (let i = 0; i < 500; i++) stepObservable(state, observable);

    expect(observable.output.queue).toEqual([]);
    expect(observable.cursor).toBe(0);
  });

  it('an interval keeps emitting past every finite creation kind, because it never completes', () => {
    const state = emptyState(20, 4, 1000);
    const periodTicks = 10;
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      { kind: 'interval', periodTicks, outputCapacity: 50 },
    );

    const emissions = 12;
    let spawnCount = 0;
    for (let i = 0; i < periodTicks * emissions; i++) {
      spawnCount += stepObservable(state, observable).filter(
        (e) => e.type === 'packetSpawned',
      ).length;
    }

    expect(spawnCount).toBe(emissions);
    expect(spawnCount).toBeGreaterThan(CREATION_KINDS.from.sequenceLength!);
  });

  it('an interval spawns on its own chosen period, not the shared creation-kind rate', () => {
    const state = emptyState(20, 4, 1000);
    const slow = addObservable(
      state,
      { x: 0, y: 0 },
      { kind: 'interval', periodTicks: 40, outputCapacity: 50 },
    );
    const fast = addObservable(
      state,
      { x: 2, y: 0 },
      { kind: 'interval', periodTicks: 10, outputCapacity: 50 },
    );

    for (let i = 0; i < 40; i++) {
      stepObservable(state, slow);
      stepObservable(state, fast);
    }

    expect(slow.cursor).toBe(1);
    expect(fast.cursor).toBe(4);
  });

  it('an interval draws each packet from the source odds without ever recording a sequence', () => {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      {
        kind: 'interval',
        periodTicks: 10,
        yields: [
          { material: 'iron', weight: 4 },
          { material: 'slag', weight: 1 },
        ],
        outputCapacity: 50,
      },
    );
    const rolls = [0, 0.999, 0.2];
    let call = 0;
    const fakeRandom = () => rolls[call++];

    const spawned: string[] = [];
    for (let i = 0; i < 30; i++) {
      for (const event of stepObservable(state, observable, fakeRandom)) {
        if (event.type === 'packetSpawned') spawned.push(event.material);
      }
    }

    expect(spawned).toEqual(['iron', 'slag', 'iron']);
    // An endless stream must never accumulate its own history — that would grow the save forever.
    expect(observable.sequence).toEqual([]);
  });
});

describe('source ceiling', () => {
  function intervalOnSource(capacity: number) {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      { kind: 'interval', periodTicks: 10, outputCapacity: 20 },
    );
    findSource(state, { x: 0, y: 0 })!.capacity = capacity;
    return { state, observable };
  }

  function runTicks(state: SimState, observable: ObservableEntity, ticks: number): number {
    let spawned = 0;
    for (let i = 0; i < ticks; i++) {
      spawned += stepObservable(state, observable).filter((e) => e.type === 'packetSpawned').length;
    }
    return spawned;
  }

  it('cuts an endless interval off once its source has given all it has this subscription', () => {
    const { state, observable } = intervalOnSource(3);

    const spawned = runTicks(state, observable, 10 * 12);

    expect(spawned).toBe(3);
    expect(findSource(state, { x: 0, y: 0 })!.extracted).toBe(3);
  });

  it('refills the source on unsubscribe, so the next subscription draws a fresh batch', () => {
    const { state, observable } = intervalOnSource(3);
    runTicks(state, observable, 10 * 12);

    toggleSubscribe(state); // unsubscribe
    toggleSubscribe(state); // and back on
    const spawned = runTicks(state, observable, 10 * 12);

    expect(spawned).toBe(3);
  });

  it('leaves the source alone while unsubscribed', () => {
    const { state, observable } = intervalOnSource(3);
    state.subscribed = false;

    runTicks(state, observable, 10 * 12);

    expect(findSource(state, { x: 0, y: 0 })!.extracted).toBe(0);
  });
});

describe('completion', () => {
  function runTicks(state: SimState, observable: ObservableEntity, ticks: number): SimEvent[] {
    const events: SimEvent[] = [];
    for (let i = 0; i < ticks; i++) events.push(...stepObservable(state, observable));
    return events;
  }

  it('announces completion exactly once when a from has emitted its whole sequence', () => {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      { outputCapacity: CREATION_KINDS.from.sequenceLength },
    );

    const events = runTicks(
      state,
      observable,
      CREATION_KINDS.from.rateTicks! * (CREATION_KINDS.from.sequenceLength! + 5),
    );

    expect(events.filter((e) => e.type === 'observableCompleted')).toEqual([
      { type: 'observableCompleted', observableId: observable.id },
    ]);
    expect(observable.completed).toBe(true);
  });

  it('announces completion when the source runs dry, even for an endless interval', () => {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      { kind: 'interval', periodTicks: 10, outputCapacity: 20 },
    );
    findSource(state, { x: 0, y: 0 })!.capacity = 2;

    const events = runTicks(state, observable, 10 * 6);

    expect(events.filter((e) => e.type === 'observableCompleted')).toHaveLength(1);
  });

  it('never completes an interval whose source still has ground to give', () => {
    const state = emptyState(20, 4, 1000);
    const observable = addObservable(
      state,
      { x: 0, y: 0 },
      { kind: 'interval', periodTicks: 10, outputCapacity: 50 },
    );

    const events = runTicks(state, observable, 10 * 12);

    expect(events.filter((e) => e.type === 'observableCompleted')).toEqual([]);
    expect(observable.completed).toBe(false);
  });

  it('completes an of with no slots bought on its first subscribed tick, like of() with no args', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 0 });

    const events = runTicks(state, observable, 1);

    expect(events).toEqual([{ type: 'observableCompleted', observableId: observable.id }]);
  });

  it('never completes while unsubscribed, however long it sits there', () => {
    const state = emptyState();
    state.subscribed = false;
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 0 });

    const events = runTicks(state, observable, 50);

    expect(events).toEqual([]);
    expect(observable.completed).toBe(false);
  });

  it('clears completion on resubscribe, so the stream can announce it again', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 0 });
    runTicks(state, observable, 1);

    toggleSubscribe(state); // unsubscribe
    expect(observable.completed).toBe(false);

    toggleSubscribe(state); // and back on
    const events = runTicks(state, observable, 1);

    expect(events).toEqual([{ type: 'observableCompleted', observableId: observable.id }]);
  });
});

describe('observableCap', () => {
  it('is unbounded for interval, so the cursor can never reach it', () => {
    expect(observableCap({ kind: 'interval', slotCosts: [] })).toBe(Infinity);
  });

  it('is however many slots have been bought for of, not how many it has drawn', () => {
    expect(observableCap({ kind: 'of', slotCosts: [2, 4, 8] })).toBe(3);
  });
});

describe('observableRateTicks', () => {
  it('reads the shared kind rate for of and from, and the instance period for interval', () => {
    expect(observableRateTicks({ kind: 'of', periodTicks: null })).toBe(
      CREATION_KINDS.of.rateTicks,
    );
    expect(observableRateTicks({ kind: 'from', periodTicks: null })).toBe(
      CREATION_KINDS.from.rateTicks,
    );
    expect(observableRateTicks({ kind: 'interval', periodTicks: 40 })).toBe(40);
  });

  it('is null for an interval with no period picked yet, marking it a no-op', () => {
    expect(observableRateTicks({ kind: 'interval', periodTicks: null })).toBeNull();
  });
});
