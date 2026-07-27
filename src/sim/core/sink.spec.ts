import { describe, expect, it } from 'vitest';
import { stepSink } from './sink';
import { addPacket, addSink, emptyState } from '../testing/state-builder';
import { MATERIALS } from '../content/materials';

describe('stepSink', () => {
  it("converts every queued packet into cash at its material's sell price and removes it from the world", () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const carbon = addPacket(state, 'carbon');
    const iron = addPacket(state, 'iron');
    sink.input.queue.push(carbon.id, iron.id);

    const events = stepSink(state, sink);

    expect(state.economy.cash).toBe(100 + MATERIALS.carbon.sellPrice + MATERIALS.iron.sellPrice);
    expect(state.packets[carbon.id]).toBeUndefined();
    expect(sink.input.queue).toEqual([]);
    expect(events).toEqual([
      { type: 'packetSold', packetId: carbon.id, material: 'carbon' },
      { type: 'packetDespawned', packetId: carbon.id },
      { type: 'packetSold', packetId: iron.id, material: 'iron' },
      { type: 'packetDespawned', packetId: iron.id },
    ]);
    expect(state.economy.saleCount).toBe(2);
    expect(state.economy.materialSaleCounts).toEqual({ carbon: 1, iron: 1 });
  });

  it('routes packets to research instead of cash for a research sink, without counting it as a sale', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 }, { sinkType: 'research' });
    sink.input.queue.push(addPacket(state, 'iron').id);

    stepSink(state, sink);

    expect(state.economy.research).toBe(MATERIALS.iron.sellPrice);
    expect(state.economy.cash).toBe(100);
    expect(state.economy.saleCount).toBe(0);
  });

  it('still counts a research-sink sale in materialSaleCounts — a gate cares that it sold, not where', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 }, { sinkType: 'research' });
    sink.input.queue.push(addPacket(state, 'iron').id);

    stepSink(state, sink);

    expect(state.economy.materialSaleCounts).toEqual({ iron: 1 });
  });

  it('accumulates repeat sales of the same material across calls', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    sink.input.queue.push(addPacket(state, 'slag').id);
    stepSink(state, sink);
    sink.input.queue.push(addPacket(state, 'slag').id);

    stepSink(state, sink);

    expect(state.economy.materialSaleCounts.slag).toBe(2);
  });

  it('does nothing when the input port is empty', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    expect(stepSink(state, sink)).toEqual([]);
  });

  it('skips a queued id whose packet was already deleted, without throwing', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const packet = addPacket(state, 'carbon');
    sink.input.queue.push(packet.id);
    delete state.packets[packet.id];

    expect(() => stepSink(state, sink)).not.toThrow();
    expect(sink.input.queue).toEqual([]);
    expect(state.economy.cash).toBe(100);
  });

  it('leaves a packet queued at the port when its material has no matching sell method installed', () => {
    const state = emptyState();
    state.subscriber!.functions.next = ['sellIron'];
    const sink = addSink(state, { x: 0, y: 0 });
    const carbon = addPacket(state, 'carbon');
    sink.input.queue.push(carbon.id);

    const events = stepSink(state, sink);

    expect(events).toEqual([]);
    expect(sink.input.queue).toEqual([carbon.id]);
    expect(state.economy.cash).toBe(100);
  });

  it("sells only the packets whose material's method is installed, blocking behind the first unsellable one", () => {
    const state = emptyState();
    state.subscriber!.functions.next = ['sellIron'];
    const sink = addSink(state, { x: 0, y: 0 });
    const iron = addPacket(state, 'iron');
    const carbon = addPacket(state, 'carbon');
    sink.input.queue.push(iron.id, carbon.id);

    const events = stepSink(state, sink);

    expect(events).toEqual([
      { type: 'packetSold', packetId: iron.id, material: 'iron' },
      { type: 'packetDespawned', packetId: iron.id },
    ]);
    expect(sink.input.queue).toEqual([carbon.id]);
    expect(state.economy.cash).toBe(100 + MATERIALS.iron.sellPrice);
  });
});
