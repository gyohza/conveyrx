import { describe, expect, it } from 'vitest';
import { Market, sellMethodName } from './market';
import { MATERIALS } from './materials';
import { addSink, emptyState } from '../testing/state-builder';

describe('sellMethodName', () => {
  it('maps a material id to its capitalized sell method name', () => {
    expect(sellMethodName('iron')).toBe('sellIron');
  });

  it('capitalizes only the first character for a camelCase material id', () => {
    expect(sellMethodName('solarPanel')).toBe('sellSolarPanel');
  });
});

describe('Market', () => {
  it('has one sell method per material', () => {
    for (const id of Object.keys(MATERIALS)) {
      expect(Market[sellMethodName(id as keyof typeof MATERIALS)]).toBeTypeOf('function');
    }
  });

  it('adds the sell price to cash and bumps saleCount for a cash sink', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    const amount = Market.sellIron(state, sink);

    expect(amount).toBe(MATERIALS.iron.sellPrice);
    expect(state.economy.cash).toBe(100 + MATERIALS.iron.sellPrice);
    expect(state.economy.saleCount).toBe(1);
  });

  it('routes the sell price to research instead of cash for a research sink', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 }, { sinkType: 'research' });

    Market.sellIron(state, sink);

    expect(state.economy.research).toBe(MATERIALS.iron.sellPrice);
    expect(state.economy.cash).toBe(100);
    expect(state.economy.saleCount).toBe(0);
  });

  it('bumps materialSaleCounts for the sold material regardless of sink type', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 }, { sinkType: 'research' });

    Market.sellSlag(state, sink);

    expect(state.economy.materialSaleCounts).toEqual({ slag: 1 });
  });

  it('accumulates repeat sales of the same material across calls', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    Market.sellSand(state, sink);
    Market.sellSand(state, sink);

    expect(state.economy.materialSaleCounts.sand).toBe(2);
    expect(state.economy.cash).toBe(100 + MATERIALS.sand.sellPrice * 2);
  });

  it('subtracts from cash for a negative-value material like slag', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    Market.sellSlag(state, sink);

    expect(state.economy.cash).toBe(100 + MATERIALS.slag.sellPrice);
  });
});
