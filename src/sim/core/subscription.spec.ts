import { describe, expect, it } from 'vitest';
import { toggleSubscribe } from './subscription';
import {
  addConveyor,
  addMachine,
  addPacket,
  addSink,
  addSource,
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

  it("resets every source's cursor and timers when transitioning to unsubscribed, so every source always replays fresh", () => {
    const state = emptyState();
    state.subscribed = true;
    const source = addSource(state, { x: 0, y: 0 });
    source.cursor = 2;
    source.ticksSinceLastSpawn = 15;

    toggleSubscribe(state);

    expect(source.cursor).toBe(0);
    expect(source.ticksSinceLastSpawn).toBe(0);
  });

  it('leaves in-progress counters untouched when transitioning to subscribed', () => {
    const state = emptyState();
    state.subscribed = false;
    const source = addSource(state, { x: 0, y: 0 });
    source.cursor = 2;

    toggleSubscribe(state);

    expect(source.cursor).toBe(2);
  });

  it('discards every in-flight packet on unsubscribe, wherever it was sitting', () => {
    const state = emptyState();
    state.subscribed = true;

    const conveyor = addConveyor(state, { x: 0, y: 0 }, 'east');
    const onConveyor = addPacket(state);
    conveyor.slot = onConveyor.id;

    const source = addSource(state, { x: 1, y: 0 });
    const queuedAtSource = addPacket(state);
    source.output.queue.push(queuedAtSource.id);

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
    expect(source.output.queue).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([]);
    expect(machine.outputs[0].queue).toEqual([]);
    expect(sink.input.queue).toEqual([]);

    const despawnedIds = events
      .filter((e) => e.type === 'packetDespawned')
      .map((e) => e.packetId)
      .sort((a, b) => a - b);
    expect(despawnedIds).toEqual(
      [onConveyor.id, queuedAtSource.id, atMachineInput.id, atMachineOutput.id, atSink.id].sort(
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
