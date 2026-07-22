import { describe, expect, it } from 'vitest';
import { stepSource } from './source';
import { addConveyor, addSource, emptyState } from '../testing/state-builder';
import { SOURCE_KINDS } from '../content/source-kinds';
import { SUBSCRIPTION_UPKEEP_PER_TICK } from '../content/economy';
import { STAGE1_MINES } from '../content/stage1-layout';

describe('stepSource', () => {
  it('produces nothing while unsubscribed, even past its rate interval', () => {
    const state = emptyState();
    state.subscribed = false;
    const source = addSource(state, { x: 0, y: 0 });

    for (let i = 0; i < SOURCE_KINDS.from.rateTicks + 5; i++) stepSource(state, source);

    expect(source.output.queue).toEqual([]);
    expect(state.economy.cash).toBe(100);
  });

  it('does not spawn before its rate interval has elapsed', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 });

    const events = stepSource(state, source);

    expect(events.filter((e) => e.type === 'packetSpawned')).toEqual([]);
    expect(source.output.queue).toEqual([]);
  });

  it('spawns a packet of its configured material once the rate interval elapses', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { sequence: ['carbon'] });

    for (let i = 0; i < SOURCE_KINDS.from.rateTicks; i++) stepSource(state, source);

    const packetId = source.output.queue[0];
    expect(state.packets[packetId]).toMatchObject({ material: 'carbon' });
  });

  it("stops emitting once it has produced its kind's full sequence, while remaining subscribed", () => {
    const state = emptyState(20, 4, 1000);
    // Output large enough to hold the whole sequence, so backpressure never masks completion.
    const source = addSource(
      state,
      { x: 0, y: 0 },
      {
        outputCapacity: SOURCE_KINDS.from.sequenceLength,
      },
    );

    const totalTicks = SOURCE_KINDS.from.rateTicks * (SOURCE_KINDS.from.sequenceLength! + 3);
    let spawnCount = 0;
    for (let i = 0; i < totalTicks; i++) {
      spawnCount += stepSource(state, source).filter((e) => e.type === 'packetSpawned').length;
    }

    expect(spawnCount).toBe(SOURCE_KINDS.from.sequenceLength);
    expect(state.subscribed).toBe(true); // still subscribed — completion isn't the same as off
  });

  it('charges upkeep every single tick while subscribed, whether or not it is producing', () => {
    const state = emptyState(20, 4, 1000);
    const source = addSource(state, { x: 0, y: 0 });
    const cashBefore = state.economy.cash;

    for (let i = 0; i < 10; i++) stepSource(state, source);

    expect(state.economy.cash).toBeCloseTo(cashBefore - SUBSCRIPTION_UPKEEP_PER_TICK * 10, 10);
  });

  it('keeps upkeep charges free of floating-point drift', () => {
    const state = emptyState(20, 4, 100);
    const source = addSource(state, { x: 0, y: 0 });

    for (let i = 0; i < 3; i++) stepSource(state, source);

    expect(state.economy.cash).toBe(99.97);
  });

  it('charges no upkeep at all while unsubscribed', () => {
    const state = emptyState(20, 4, 1000);
    state.subscribed = false;
    const source = addSource(state, { x: 0, y: 0 });
    const cashBefore = state.economy.cash;

    for (let i = 0; i < 200; i++) stepSource(state, source);

    expect(state.economy.cash).toBe(cashBefore);
  });

  it('holds the spawn (without losing its place) while its output is still occupied', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 });

    for (let i = 0; i < SOURCE_KINDS.from.rateTicks; i++) stepSource(state, source); // spawns; output full
    const events = stepSource(state, source);

    expect(events.filter((e) => e.type === 'packetSpawned')).toEqual([]);
    expect(source.output.queue).toHaveLength(1);
  });

  it('drains its waiting packet onto an adjacent conveyor in its facing direction', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 });
    const conveyor = addConveyor(state, { x: 1, y: 0 }, 'east');

    for (let i = 0; i < SOURCE_KINDS.from.rateTicks; i++) stepSource(state, source); // spawn onto own output
    const events = stepSource(state, source); // drain to conveyor

    const movedEvent = events.find((e) => e.type === 'packetMoved');
    expect(conveyor.slot).not.toBeNull();
    expect(movedEvent).toEqual({
      type: 'packetMoved',
      packetId: conveyor.slot,
      position: { x: 1, y: 0 },
    });
  });

  it('an of source with no arguments yet emits nothing, even while subscribed', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { kind: 'of', sequence: [] });

    for (let i = 0; i < SOURCE_KINDS.of.rateTicks * 3; i++) stepSource(state, source);

    expect(source.output.queue).toEqual([]);
  });

  it('an of source emits exactly the hand-picked arguments, in order, then stops', () => {
    const state = emptyState(20, 4, 1000);
    const source = addSource(
      state,
      { x: 0, y: 0 },
      { kind: 'of', sequence: ['iron', 'carbon'], outputCapacity: 2 },
    );

    const totalTicks = SOURCE_KINDS.of.rateTicks * 5;
    const spawned: string[] = [];
    for (let i = 0; i < totalTicks; i++) {
      const events = stepSource(state, source);
      for (const event of events) {
        if (event.type === 'packetSpawned') spawned.push(event.material);
      }
    }

    expect(spawned).toEqual(['iron', 'carbon']);
  });

  it('a from source on a mixed-yield mine draws each value live, per a fake random sequence', () => {
    const state = emptyState(20, 4, 1000);
    const source = addSource(
      state,
      { x: 0, y: 0 },
      {
        yields: [
          { material: 'iron', weight: 4 },
          { material: 'slag', weight: 1 },
        ],
        outputCapacity: SOURCE_KINDS.from.sequenceLength,
      },
    );
    const rolls = [0, 0.1, 0.999, 0.2, 0.3, 0.9];
    let call = 0;
    const fakeRandom = () => rolls[call++];

    const totalTicks = SOURCE_KINDS.from.rateTicks * SOURCE_KINDS.from.sequenceLength!;
    const spawned: string[] = [];
    for (let i = 0; i < totalTicks; i++) {
      const events = stepSource(state, source, fakeRandom);
      for (const event of events) {
        if (event.type === 'packetSpawned') spawned.push(event.material);
      }
    }

    expect(spawned).toEqual(['iron', 'iron', 'slag', 'iron', 'iron', 'slag']);
    expect(source.sequence).toEqual(spawned);
  });

  it('a from source emits exactly sequenceLength packets on each stage-1 mine, regardless of token length', () => {
    for (const mine of STAGE1_MINES) {
      const state = emptyState(20, 4, 1000);
      const source = addSource(
        state,
        { x: 0, y: 0 },
        { yields: mine.yields, outputCapacity: SOURCE_KINDS.from.sequenceLength },
      );

      const totalTicks = SOURCE_KINDS.from.rateTicks * (SOURCE_KINDS.from.sequenceLength! + 3);
      let spawnCount = 0;
      for (let i = 0; i < totalTicks; i++) {
        spawnCount += stepSource(state, source).filter((e) => e.type === 'packetSpawned').length;
      }

      expect(spawnCount).toBe(SOURCE_KINDS.from.sequenceLength);
    }
  });
});
