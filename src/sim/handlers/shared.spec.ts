import { describe, expect, it } from 'vitest';
import { drainOutput } from './shared';
import type { SimEvent } from '../core/events';
import { addConveyor, addMachine, addPacket, emptyState } from '../testing/state-builder';

describe('drainOutput', () => {
  it('hands a finished output packet to the conveyor the machine faces', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'crystallize');
    const conveyor = addConveyor(state, { x: 2, y: 0 }, 'east');
    const packet = addPacket(state, 'diamond');
    machine.outputs[0].queue.push(packet.id);

    const events: SimEvent[] = [];
    drainOutput(state, machine, events);

    expect(machine.outputs[0].queue).toEqual([]);
    expect(conveyor.slot).toBe(packet.id);
    expect(events).toEqual([
      { type: 'packetMoved', packetId: packet.id, position: { x: 2, y: 0 } },
    ]);
  });

  it('holds the packet when nothing downstream can accept it', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'crystallize');
    const packet = addPacket(state, 'diamond');
    machine.outputs[0].queue.push(packet.id);

    const events: SimEvent[] = [];
    drainOutput(state, machine, events);

    expect(machine.outputs[0].queue).toEqual([packet.id]);
    expect(events).toEqual([]);
  });

  it('is a no-op when the output port is empty', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'crystallize');

    const events: SimEvent[] = [];
    drainOutput(state, machine, events);

    expect(events).toEqual([]);
  });
});
