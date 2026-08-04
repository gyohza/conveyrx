import { describe, expect, it } from 'vitest';
import { erase } from './editing';
import { releaseMachinePackets } from './machine-packets';
import { tryPushToPort } from './port';
import { toggleSubscribe } from './subscription';
import { addConveyor, addMachine, addPacket, emptyState } from '../testing/state-builder';

function mapHolding(material = 'iron' as const) {
  const state = emptyState();
  const machine = addMachine(state, 'map', { x: 2, y: 1 }, 'makeGlass', 'east');
  addConveyor(state, { x: 3, y: 1 }, 'east');
  const held = addPacket(state, material).id;
  tryPushToPort(machine.inputs[0], held);
  return { state, machine, held };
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
});

describe('a packet a machine is holding', () => {
  it('is discarded when the subscription is torn down, like everything else in flight', () => {
    const { state, held } = mapHolding();

    toggleSubscribe(state);

    expect(state.packets[held]).toBeUndefined();
  });

  it('is discarded when the tile holding it is erased', () => {
    const { state, machine, held } = mapHolding();

    const result = erase(state, machine.position);

    expect(result.ok).toBe(true);
    expect(state.packets[held]).toBeUndefined();
  });
});

describe('releaseMachinePackets with a sale in flight', () => {
  it('releases the packet a switchMap is holding outside its ports', () => {
    const state = emptyState();
    const machine = addMachine(state, 'switchMap', { x: 2, y: 0 }, 'sellIron');
    const packet = addPacket(state, 'iron');
    if (machine.kind === 'switchMap') {
      machine.internal.pending = {
        packetId: packet.id,
        material: 'iron',
        amount: 4,
        ticksRemaining: 3,
      };
    }

    expect(releaseMachinePackets(machine)).toContain(packet.id);
    expect(machine.kind === 'switchMap' && machine.internal.pending).toBeNull();
  });
});
