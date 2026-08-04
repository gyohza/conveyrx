import { describe, expect, it } from 'vitest';
import { stepSink } from './sink';
import { addConveyor, addPacket, addSink, emptyState } from '../testing/state-builder';

describe('stepSink', () => {
  it('deposits every queued proceeds packet and removes it from the world', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const first = addPacket(state, { cash: 4 });
    const second = addPacket(state, { cash: 22 });
    sink.input.queue.push(first.id, second.id);

    const events = stepSink(state, sink);

    expect(state.economy.cash).toBe(126);
    expect(state.packets[first.id]).toBeUndefined();
    expect(sink.input.queue).toEqual([]);
    expect(events).toEqual([
      { type: 'packetSold', packetId: first.id, material: { cash: 4 } },
      { type: 'packetDespawned', packetId: first.id },
      { type: 'packetSold', packetId: second.id, material: { cash: 22 } },
      { type: 'packetDespawned', packetId: second.id },
    ]);
    expect(state.economy.saleCount).toBe(2);
  });

  it('routes proceeds to research instead of cash for a research sink, without counting a sale', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 }, { sinkType: 'research' });
    sink.input.queue.push(addPacket(state, { cash: 4 }).id);

    stepSink(state, sink);

    expect(state.economy.research).toBe(4);
    expect(state.economy.cash).toBe(100);
    expect(state.economy.saleCount).toBe(0);
  });

  it('records no material against a deposit — proceeds have forgotten what they were', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    sink.input.queue.push(addPacket(state, { cash: 4 }).id);

    stepSink(state, sink);

    expect(state.economy.materialSaleCounts).toEqual({});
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

  it('leaves every packet queued at the port while the Subscriber has no next function at all', () => {
    const state = emptyState();
    state.subscriber!.functions.next = [];
    const sink = addSink(state, { x: 0, y: 0 });
    const carbon = addPacket(state, 'carbon');
    sink.input.queue.push(carbon.id);

    const events = stepSink(state, sink);

    expect(events).toEqual([]);
    expect(sink.input.queue).toEqual([carbon.id]);
    expect(state.economy.cash).toBe(100);
  });

  it('errors the subscription when a packet that is not proceeds reaches it', () => {
    const state = emptyState();
    state.subscriber!.functions.next = ['deposit'];
    const sink = addSink(state, { x: 0, y: 0 });
    const carbon = addPacket(state, 'carbon');
    sink.input.queue.push(carbon.id);

    const events = stepSink(state, sink);

    expect(events).toContainEqual({
      type: 'subscriptionErrored',
      packetId: carbon.id,
      material: 'carbon',
      message: 'deposit cannot accept a carbon packet',
      report: null,
    });
    expect(state.subscribed).toBe(false);
    expect(state.packets[carbon.id]).toBeUndefined();
    expect(sink.input.queue).toEqual([]);
    expect(state.economy.cash).toBe(100);
  });

  it('errors on a tuple that reached it with no map behind the join to turn it into a product', () => {
    const state = emptyState();
    state.subscriber!.functions.next = ['deposit'];
    const sink = addSink(state, { x: 0, y: 0 });
    const pair = addPacket(state, ['iron', 'carbon']);
    sink.input.queue.push(pair.id);

    const events = stepSink(state, sink);

    expect(events).toContainEqual({
      type: 'subscriptionErrored',
      packetId: pair.id,
      material: ['iron', 'carbon'],
      message: 'deposit cannot accept a [iron, carbon] packet',
      report: null,
    });
    expect(state.subscribed).toBe(false);
    expect(state.economy.cash).toBe(100);
  });

  it('deposits what it can before the unusable packet, then errors on that one', () => {
    const state = emptyState();
    state.subscriber!.functions.next = ['deposit'];
    const sink = addSink(state, { x: 0, y: 0 });
    const proceeds = addPacket(state, { cash: 4 });
    const carbon = addPacket(state, 'carbon');
    sink.input.queue.push(proceeds.id, carbon.id);

    const events = stepSink(state, sink);

    expect(events.slice(0, 2)).toEqual([
      { type: 'packetSold', packetId: proceeds.id, material: { cash: 4 } },
      { type: 'packetDespawned', packetId: proceeds.id },
    ]);
    expect(events.some((e) => e.type === 'subscriptionErrored')).toBe(true);
    expect(state.economy.cash).toBe(104);
    expect(state.subscribed).toBe(false);
  });

  it('stops depositing once the subscription has errored, even with packets still queued', () => {
    const state = emptyState();
    state.subscriber!.functions.next = ['deposit'];
    const sink = addSink(state, { x: 0, y: 0 });
    sink.input.queue.push(addPacket(state, 'carbon').id, addPacket(state, 'iron').id);

    stepSink(state, sink);

    expect(state.economy.cash).toBe(100);
    expect(state.packets).toEqual({});
  });

  it('tears down packets still in flight elsewhere, the same way unsubscribing does', () => {
    const state = emptyState();
    state.subscriber!.functions.next = ['deposit'];
    const sink = addSink(state, { x: 0, y: 0 });
    const conveyor = addConveyor(state, { x: 2, y: 0 }, 'east');
    const inFlight = addPacket(state, 'sand');
    conveyor.slot = inFlight.id;
    sink.input.queue.push(addPacket(state, 'carbon').id);

    stepSink(state, sink);

    expect(conveyor.slot).toBeNull();
    expect(state.packets[inFlight.id]).toBeUndefined();
  });
});
