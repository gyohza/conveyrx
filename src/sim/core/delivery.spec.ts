import { describe, expect, it } from 'vitest';
import { tryDeliverTo } from './delivery';
import type { SimEvent } from './events';
import { addConveyor, addMachine, addPacket, addSink, emptyState } from '../testing/state-builder';

describe('tryDeliverTo', () => {
  it('delivers directly to the sink when the target cell is inside the base, even if empty', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 5, y: 5 });
    state.base = { min: { x: 4, y: 4 }, max: { x: 6, y: 6 } };
    const entry = addConveyor(state, { x: 3, y: 4 }, 'east');
    const packet = addPacket(state);
    const events: SimEvent[] = [];

    const delivered = tryDeliverTo(state, { x: 4, y: 4 }, packet.id, events, entry.position);

    expect(delivered).toBe(true);
    expect(sink.input.queue).toContain(packet.id);
    expect(events).toEqual([{ type: 'packetMoved', packetId: packet.id, position: sink.position }]);
  });

  it('respects sink backpressure even via base auto-delivery', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 5, y: 5 }, { capacity: 1 });
    state.base = { min: { x: 4, y: 4 }, max: { x: 6, y: 6 } };
    const entry = addConveyor(state, { x: 3, y: 4 }, 'east');
    sink.input.queue.push(999);
    const packet = addPacket(state);

    const delivered = tryDeliverTo(state, { x: 4, y: 4 }, packet.id, [], entry.position);

    expect(delivered).toBe(false);
  });

  it('rejects delivery into the base from a non-entry conveyor', () => {
    const state = emptyState();
    addSink(state, { x: 5, y: 5 });
    state.base = { min: { x: 4, y: 4 }, max: { x: 6, y: 6 } };
    addConveyor(state, { x: 3, y: 4 }, 'east');
    const rogue = addConveyor(state, { x: 0, y: 0 }, 'east');
    const packet = addPacket(state);

    const delivered = tryDeliverTo(state, { x: 4, y: 4 }, packet.id, [], rogue.position);

    expect(delivered).toBe(false);
  });

  it('falls back to normal cell lookup outside the base', () => {
    const state = emptyState();
    addSink(state, { x: 5, y: 5 });
    state.base = { min: { x: 4, y: 4 }, max: { x: 6, y: 6 } };

    const delivered = tryDeliverTo(state, { x: 0, y: 0 }, 1, []);

    expect(delivered).toBe(false);
  });
});

describe('tryDeliverTo, multi-input machines', () => {
  function zipWithTwoFeeders() {
    const state = emptyState();
    const machine = addMachine(state, 'zip', { x: 3, y: 2 }, undefined, 'east');
    addConveyor(state, { x: 3, y: 1 }, 'south');
    addConveyor(state, { x: 2, y: 2 }, 'east');
    return { state, machine };
  }

  it('keeps two converging streams in separate input ports', () => {
    const { state, machine } = zipWithTwoFeeders();
    const fromNorth = addPacket(state, 'iron');
    const fromWest = addPacket(state, 'carbon');

    expect(tryDeliverTo(state, machine.position, fromNorth.id, [], { x: 3, y: 1 })).toBe(true);
    expect(tryDeliverTo(state, machine.position, fromWest.id, [], { x: 2, y: 2 })).toBe(true);

    expect(machine.inputs[0].queue).toEqual([fromNorth.id]);
    expect(machine.inputs[1].queue).toEqual([fromWest.id]);
  });

  it('backs a stream up on its own port rather than spilling into its partner’s', () => {
    const { state, machine } = zipWithTwoFeeders();
    const first = addPacket(state, 'iron');
    const second = addPacket(state, 'iron');
    tryDeliverTo(state, machine.position, first.id, [], { x: 3, y: 1 });

    expect(tryDeliverTo(state, machine.position, second.id, [], { x: 3, y: 1 })).toBe(false);
    expect(machine.inputs[1].queue).toEqual([]);
  });

  it('refuses a packet arriving from a side that feeds no port', () => {
    const { state, machine } = zipWithTwoFeeders();
    const packet = addPacket(state, 'iron');

    expect(tryDeliverTo(state, machine.position, packet.id, [], { x: 4, y: 2 })).toBe(false);
  });
});
