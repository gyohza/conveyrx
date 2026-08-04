import { describe, expect, it } from 'vitest';
import {
  SALE_SETTLE_BASE_TICKS,
  SUBSCRIBER_SERVICES,
  applySubscriberFunction,
  isMethodInstallableIn,
  quoteSale,
  sellMethodName,
} from './market';
import { TreasuryService } from './treasury';
import { MATERIALS } from './materials';
import { addPacket, addSink, emptyState } from '../testing/state-builder';

describe('sellMethodName', () => {
  it('maps a material id to its capitalized sell method name', () => {
    expect(sellMethodName('iron')).toBe('sellIron');
  });

  it('capitalizes only the first character for a camelCase material id', () => {
    expect(sellMethodName('solarPanel')).toBe('sellSolarPanel');
  });
});

describe('quoteSale', () => {
  it('prices a matching packet at its list price', () => {
    expect(quoteSale('sellIron', 'iron').amount).toBe(MATERIALS.iron.sellPrice);
  });

  it('banks nothing — pricing in a pipe is pure', () => {
    const state = emptyState();
    quoteSale('sellSteel', 'steel');
    expect(state.economy.cash).toBe(100);
  });

  it('takes longer to settle the dearer the goods are', () => {
    expect(quoteSale('sellRover', 'rover').settleTicks).toBeGreaterThan(
      quoteSale('sellSand', 'sand').settleTicks,
    );
  });

  it('never settles faster than the base delay, even at a negative price', () => {
    expect(quoteSale('sellSlag', 'slag').settleTicks).toBe(SALE_SETTLE_BASE_TICKS);
  });

  it('throws the same message the Subscriber would for a material it cannot sell', () => {
    expect(() => quoteSale('sellIron', 'sand')).toThrow('sellIron cannot sell a sand packet');
  });

  it('throws for a tuple, which is a pair of materials rather than a product', () => {
    expect(() => quoteSale('sellSteel', ['iron', 'carbon'])).toThrow(
      'sellSteel cannot sell a [iron, carbon] packet',
    );
  });

  it('throws for cash, which has already been sold once', () => {
    expect(() => quoteSale('sellIron', { cash: 4 })).toThrow('sellIron cannot sell a $4 packet');
  });
});

describe('TreasuryService.deposit', () => {
  it('adds a cash packet to the till', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    const amount = TreasuryService.deposit(state, sink, addPacket(state, { cash: 22 }));

    expect(amount).toBe(22);
    expect(state.economy.cash).toBe(122);
    expect(state.economy.saleCount).toBe(1);
  });

  it('routes to research for a research sink', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 }, { sinkType: 'research' });

    TreasuryService.deposit(state, sink, addPacket(state, { cash: 22 }));

    expect(state.economy.research).toBe(22);
    expect(state.economy.cash).toBe(100);
  });

  it('takes a loss as readily as a gain', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    TreasuryService.deposit(state, sink, addPacket(state, { cash: -2 }));

    expect(state.economy.cash).toBe(98);
  });

  it('throws for anything that is not already money', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    expect(() => TreasuryService.deposit(state, sink, addPacket(state, 'iron'))).toThrow(
      'deposit cannot accept a iron packet',
    );
  });
});

describe('applySubscriberFunction', () => {
  it('deposits proceeds through the function the player installed', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    const amount = applySubscriberFunction(state, sink, addPacket(state, { cash: 15 }), [
      'deposit',
    ]);

    expect(amount).toBe(15);
    expect(state.economy.cash).toBe(115);
  });

  it('throws for a packet no operator ever turned into proceeds', () => {
    const state = emptyState();
    const sink = addSink(state, { x: 0, y: 0 });

    expect(() =>
      applySubscriberFunction(state, sink, addPacket(state, 'iron'), ['deposit']),
    ).toThrow('deposit cannot accept a iron packet');
  });
});

describe('SUBSCRIBER_SERVICES', () => {
  it('offers the treasury on next and the audit on error, and nothing on complete', () => {
    expect(SUBSCRIBER_SERVICES.next).toEqual([{ name: 'TreasuryService', methods: ['deposit'] }]);
    expect(SUBSCRIBER_SERVICES.error).toEqual([{ name: 'AuditService', methods: ['report'] }]);
    expect(SUBSCRIBER_SERVICES.complete).toEqual([]);
  });
});

describe('isMethodInstallableIn', () => {
  it('accepts a method its own column offers', () => {
    expect(isMethodInstallableIn('next', 'deposit')).toBe(true);
    expect(isMethodInstallableIn('error', 'report')).toBe(true);
  });

  it('rejects one belonging to another column — a notification carries only its own kind', () => {
    expect(isMethodInstallableIn('error', 'deposit')).toBe(false);
    expect(isMethodInstallableIn('next', 'report')).toBe(false);
  });
});
