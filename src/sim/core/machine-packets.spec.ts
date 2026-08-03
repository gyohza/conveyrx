import { describe, expect, it } from 'vitest';
import { erase } from './editing';
import { releaseMachinePackets } from './machine-packets';
import { tryPushToPort } from './port';
import { toggleSubscribe } from './subscription';
import type { DebounceTimeMachineEntity } from './entities';
import { addConveyor, addMachine, addPacket, emptyState } from '../testing/state-builder';

function debounceHolding(material = 'iron' as const) {
  const state = emptyState();
  const machine = addMachine(
    state,
    'debounceTime',
    { x: 2, y: 1 },
    4,
    'east',
  ) as DebounceTimeMachineEntity;
  addConveyor(state, { x: 3, y: 1 }, 'east');
  machine.internal.pending = addPacket(state, material).id;
  return { state, machine };
}

describe('releaseMachinePackets', () => {
  it('empties every port the machine owns', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 2, y: 1 }, 'makeGlass');
    const waiting = addPacket(state, 'sand').id;
    const finished = addPacket(state, 'glass').id;
    tryPushToPort(machine.inputs[0], waiting);
    tryPushToPort(machine.outputs[0], finished);

    expect(releaseMachinePackets(machine)).toEqual([waiting, finished]);
    expect(machine.inputs[0].queue).toEqual([]);
    expect(machine.outputs[0].queue).toEqual([]);
  });

  it('lets go of a packet parked outside the ports, not just the ones queued in them', () => {
    const { machine } = debounceHolding();
    const held = machine.internal.pending;

    expect(releaseMachinePackets(machine)).toEqual([held]);
    expect(machine.internal.pending).toBeNull();
  });
});

describe('a packet held outside a port', () => {
  it('is discarded when the subscription is torn down, like everything else in flight', () => {
    const { state, machine } = debounceHolding();
    const held = machine.internal.pending!;

    toggleSubscribe(state);

    expect(state.packets[held]).toBeUndefined();
    expect(machine.internal.pending).toBeNull();
  });

  it('is discarded when the tile holding it is erased', () => {
    const { state, machine } = debounceHolding();
    const held = machine.internal.pending!;

    const result = erase(state, machine.position);

    expect(result.ok).toBe(true);
    expect(state.packets[held]).toBeUndefined();
  });
});
