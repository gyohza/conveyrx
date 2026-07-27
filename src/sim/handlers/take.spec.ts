import { describe, expect, it } from 'vitest';
import { takeHandler } from './take';
import {
  addConveyor,
  addMachine,
  addPacket,
  addObservable,
  emptyState,
} from '../testing/state-builder';

describe('takeHandler', () => {
  it('passes a packet through unchanged while under the count', () => {
    const state = emptyState();
    const machine = addMachine(state, 'take', { x: 1, y: 0 }, 3);
    const packet = addPacket(state, 'carbon');
    machine.inputs[0].queue.push(packet.id);

    const events = takeHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([]);
    expect(machine.outputs[0].queue).toEqual([packet.id]);
    expect(state.packets[packet.id].material).toBe('carbon');
    if (machine.kind === 'take') expect(machine.internal.passed).toBe(1);
  });

  it('drains a passed packet onto the conveyor it faces', () => {
    const state = emptyState();
    const machine = addMachine(state, 'take', { x: 1, y: 0 }, 3);
    const conveyor = addConveyor(state, { x: 2, y: 0 }, 'east');
    const packet = addPacket(state, 'carbon');
    machine.outputs[0].queue.push(packet.id);

    const events = takeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([]);
    expect(conveyor.slot).toBe(packet.id);
    expect(events).toEqual([
      { type: 'packetMoved', packetId: packet.id, position: { x: 2, y: 0 } },
    ]);
  });

  it('holds a packet at the input while the output port is full', () => {
    const state = emptyState();
    const machine = addMachine(state, 'take', { x: 1, y: 0 }, 3);
    machine.outputs[0].queue.push(addPacket(state, 'carbon').id);
    const waiting = addPacket(state, 'carbon');
    machine.inputs[0].queue.push(waiting.id);

    takeHandler.step({ state, machine });

    expect(machine.inputs[0].queue).toEqual([waiting.id]);
  });

  it('does nothing when idle', () => {
    const state = emptyState();
    const machine = addMachine(state, 'take', { x: 1, y: 0 }, 3);

    expect(takeHandler.step({ state, machine })).toEqual([]);
  });

  it('unsubscribes the upstream observable and reports it, exactly on the packet that reaches the count', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    const machine = addMachine(state, 'take', { x: 2, y: 0 }, 1);
    const packet = addPacket(state, 'carbon');
    machine.inputs[0].queue.push(packet.id);

    const events = takeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([packet.id]);
    expect(state.subscribed).toBe(false);
    expect(events).toEqual([
      { type: 'observableUnsubscribed', observableId: observable.id, packetId: packet.id },
    ]);
  });

  it('resets the observable cursor when take completes and auto-unsubscribes it', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 });
    observable.cursor = 2;
    addConveyor(state, { x: 1, y: 0 }, 'east');
    const machine = addMachine(state, 'take', { x: 2, y: 0 }, 1);
    const packet = addPacket(state, 'carbon');
    machine.inputs[0].queue.push(packet.id);

    takeHandler.step({ state, machine });

    expect(observable.cursor).toBe(0);
  });

  it('blocks further packets once the count has already been reached', () => {
    const state = emptyState();
    const machine = addMachine(state, 'take', { x: 1, y: 0 }, 1);
    if (machine.kind === 'take') machine.internal.passed = 1;
    const packet = addPacket(state, 'carbon');
    machine.inputs[0].queue.push(packet.id);

    const events = takeHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([packet.id]);
    expect(machine.outputs[0].queue).toEqual([]);
  });

  it('resets its counter when the upstream observable starts a fresh subscription', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    const machine = addMachine(state, 'take', { x: 2, y: 0 }, 5);
    if (machine.kind === 'take') {
      machine.internal.passed = 5;
      machine.internal.observableWasSubscribed = false;
    }

    takeHandler.step({ state, machine });

    if (machine.kind === 'take') {
      expect(machine.internal.passed).toBe(0);
      expect(machine.internal.observableWasSubscribed).toBe(true);
    }
  });

  it('does not reset the counter while the observable stays subscribed across ticks', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    const machine = addMachine(state, 'take', { x: 2, y: 0 }, 5);
    if (machine.kind === 'take') {
      machine.internal.passed = 2;
      machine.internal.observableWasSubscribed = true;
    }

    takeHandler.step({ state, machine });

    if (machine.kind === 'take') expect(machine.internal.passed).toBe(2);
  });

  it('still enforces the count when no upstream observable can be found, without emitting an event', () => {
    const state = emptyState();
    const machine = addMachine(state, 'take', { x: 1, y: 0 }, 1);
    const packet = addPacket(state, 'carbon');
    machine.inputs[0].queue.push(packet.id);

    const events = takeHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(machine.outputs[0].queue).toEqual([packet.id]);
    if (machine.kind === 'take') expect(machine.internal.passed).toBe(1);
  });

  it('blocks an unconfigured machine from consuming any input', () => {
    const state = emptyState();
    const machine = addMachine(state, 'take', { x: 1, y: 0 }, null);
    const packet = addPacket(state, 'carbon');
    machine.inputs[0].queue.push(packet.id);

    const events = takeHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([packet.id]);
    expect(machine.outputs[0].queue).toEqual([]);
  });

  it('does not re-emit observableUnsubscribed when the observable is already unsubscribed', () => {
    const state = emptyState();
    state.subscribed = false;
    addObservable(state, { x: 0, y: 0 });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    const machine = addMachine(state, 'take', { x: 2, y: 0 }, 1);
    if (machine.kind === 'take') machine.internal.observableWasSubscribed = false;
    const packet = addPacket(state, 'carbon');
    machine.inputs[0].queue.push(packet.id);

    const events = takeHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(state.subscribed).toBe(false);
  });
});
