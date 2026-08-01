import { describe, expect, it } from 'vitest';
import { toggleSubscribe } from './subscription';
import {
  addConveyor,
  addMachine,
  addPacket,
  addSink,
  addObservable,
  emptyState,
} from '../testing/state-builder';

describe('toggleSubscribe', () => {
  it('flips subscribed off then on', () => {
    const state = emptyState();
    state.subscribed = false;

    toggleSubscribe(state);
    expect(state.subscribed).toBe(true);

    toggleSubscribe(state);
    expect(state.subscribed).toBe(false);
  });

  it("resets every observable's cursor and timers when transitioning to unsubscribed, so every observable always replays fresh", () => {
    const state = emptyState();
    state.subscribed = true;
    const observable = addObservable(state, { x: 0, y: 0 });
    observable.cursor = 2;
    observable.ticksSinceLastSpawn = 15;

    toggleSubscribe(state);

    expect(observable.cursor).toBe(0);
    expect(observable.ticksSinceLastSpawn).toBe(0);
  });

  it('clears what each observable drew, so the next subscription re-rolls its slots', () => {
    const state = emptyState();
    state.subscribed = true;
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 2 });
    observable.sequence.push('iron', 'slag');
    observable.cursor = 2;

    toggleSubscribe(state);

    expect(observable.sequence).toEqual([]);
    expect(observable.slotCosts.length).toBe(2); // the slots are still bought and paid for
  });

  it('leaves in-progress counters untouched when transitioning to subscribed', () => {
    const state = emptyState();
    state.subscribed = false;
    const observable = addObservable(state, { x: 0, y: 0 });
    observable.cursor = 2;

    toggleSubscribe(state);

    expect(observable.cursor).toBe(2);
  });

  it('discards every in-flight packet on unsubscribe, wherever it was sitting', () => {
    const state = emptyState();
    state.subscribed = true;

    const conveyor = addConveyor(state, { x: 0, y: 0 }, 'east');
    const onConveyor = addPacket(state);
    conveyor.slot = onConveyor.id;

    const observable = addObservable(state, { x: 1, y: 0 });
    const queuedAtObservable = addPacket(state);
    observable.output.queue.push(queuedAtObservable.id);

    const machine = addMachine(state, 'map', { x: 2, y: 0 });
    const atMachineInput = addPacket(state);
    machine.inputs[0].queue.push(atMachineInput.id);
    const atMachineOutput = addPacket(state);
    machine.outputs[0].queue.push(atMachineOutput.id);

    const sink = addSink(state, { x: 3, y: 0 });
    const atSink = addPacket(state);
    sink.input.queue.push(atSink.id);

    const events = toggleSubscribe(state);

    expect(state.packets).toEqual({});
    expect(conveyor.slot).toBeNull();
    expect(observable.output.queue).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([]);
    expect(machine.outputs[0].queue).toEqual([]);
    expect(sink.input.queue).toEqual([]);

    const despawnedIds = events
      .filter((e) => e.type === 'packetDespawned')
      .map((e) => e.packetId)
      .sort((a, b) => a - b);
    expect(despawnedIds).toEqual(
      [onConveyor.id, queuedAtObservable.id, atMachineInput.id, atMachineOutput.id, atSink.id].sort(
        (a, b) => a - b,
      ),
    );
  });

  it('leaves the pipe untouched when subscribing — only unsubscribing clears it', () => {
    const state = emptyState();
    state.subscribed = false;
    const conveyor = addConveyor(state, { x: 0, y: 0 }, 'east');
    const packet = addPacket(state);
    conveyor.slot = packet.id;

    const events = toggleSubscribe(state);

    expect(state.subscribed).toBe(true);
    expect(conveyor.slot).toBe(packet.id);
    expect(state.packets[packet.id]).toBe(packet);
    expect(events).toEqual([]);
  });
});
