import { describe, expect, it } from 'vitest';
import { MarketService, sellMethodName, sellThroughSubscriber } from './market';
import { MATERIALS } from './materials';
import type { Packet } from '../core/packet';
import { addPacket, addSink, emptyState } from '../testing/state-builder';

describe('sellMethodName', () => {
  it('maps a material id to its capitalized sell method name', () => {
    expect(sellMethodName('iron')).toBe('sellIron');
  });

  it('capitalizes only the first character for a camelCase material id', () => {
    expect(sellMethodName('solarPanel')).toBe('sellSolarPanel');
  });
});

describe('MarketService', () => {
  it('has one static sell method per material', () => {
    for (const id of Object.keys(MATERIALS)) {
      expect(MarketService[sellMethodName(id as keyof typeof MATERIALS)]).toBeTypeOf('function');
    }
  });

  it('adds the sell price to cash and bumps saleCount for a cash sink', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const packet = addPacket(state, 'iron');

    const amount = MarketService.sellIron(state, sink, packet);

    expect(amount).toBe(MATERIALS.iron.sellPrice);
    expect(state.economy.cash).toBe(100 + MATERIALS.iron.sellPrice);
    expect(state.economy.saleCount).toBe(1);
  });

  it('routes the sell price to research instead of cash for a research sink', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 }, { sinkType: 'research' });
    const packet = addPacket(state, 'iron');

    MarketService.sellIron(state, sink, packet);

    expect(state.economy.research).toBe(MATERIALS.iron.sellPrice);
    expect(state.economy.cash).toBe(100);
    expect(state.economy.saleCount).toBe(0);
  });

  it('bumps materialSaleCounts for the sold material regardless of sink type', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 }, { sinkType: 'research' });
    const packet = addPacket(state, 'slag');

    MarketService.sellSlag(state, sink, packet);

    expect(state.economy.materialSaleCounts).toEqual({ slag: 1 });
  });

  it('accumulates repeat sales of the same material across calls', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    MarketService.sellSand(state, sink, addPacket(state, 'sand'));
    MarketService.sellSand(state, sink, addPacket(state, 'sand'));

    expect(state.economy.materialSaleCounts.sand).toBe(2);
    expect(state.economy.cash).toBe(100 + MATERIALS.sand.sellPrice * 2);
  });

  it('subtracts from cash for a negative-value material like slag', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const packet = addPacket(state, 'slag');

    MarketService.sellSlag(state, sink, packet);

    expect(state.economy.cash).toBe(100 + MATERIALS.slag.sellPrice);
  });

  it('throws when a sell method receives a packet of the wrong material', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const packet = addPacket(state, 'sand');
    const mismatched = packet as unknown as Packet & { material: 'carbon' };

    expect(() => MarketService.sellCarbon(state, sink, mismatched)).toThrow(/sellCarbon/);
    expect(state.economy.cash).toBe(100);
  });
});

describe('sellThroughSubscriber', () => {
  it('dispatches to whichever installed method matches the packet material', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const packet = addPacket(state, 'iron');

    const amount = sellThroughSubscriber(state, sink, packet, ['sellSand', 'sellIron']);

    expect(amount).toBe(MATERIALS.iron.sellPrice);
    expect(state.economy.cash).toBe(100 + MATERIALS.iron.sellPrice);
  });

  it('throws when no installed method can sell the packet', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const packet = addPacket(state, 'sand');

    expect(() => sellThroughSubscriber(state, sink, packet, ['sellIron'])).toThrow(/sellIron/);
    expect(state.economy.cash).toBe(100);
  });

  it('leaves the balance untouched when the throw happens', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });
    const packet = addPacket(state, 'slag');

    expect(() => sellThroughSubscriber(state, sink, packet, ['sellGlass'])).toThrow();

    expect(state.economy.cash).toBe(100);
    expect(state.economy.saleCount).toBe(0);
    expect(state.economy.materialSaleCounts).toEqual({});
  });
});
