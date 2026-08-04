import { describe, expect, it } from 'vitest';
import { computeEvalOrder } from './eval-order';
import { stepN } from './tick';
import { MATERIALS } from '../content/materials';
import {
  addConveyor,
  addMachine,
  addObservable,
  addSink,
  emptyState,
} from '../testing/state-builder';
import type { SimState } from './state';

/**
 * Two streams converging on a join, with the whole point of the change under test behind it: the
 * join packs a pair, and only the `map` after it makes a product the market will quote.
 */
function steelLine(withMap: boolean): SimState {
  const state = emptyState(12, 5);
  addObservable(state, { x: 0, y: 2 }, { kind: 'from', sequence: ['iron', 'iron'] });
  addConveyor(state, { x: 1, y: 2 }, 'east');
  addObservable(state, { x: 2, y: 0 }, { kind: 'from', sequence: ['carbon', 'carbon'] });
  addConveyor(state, { x: 2, y: 1 }, 'south');
  addMachine(state, 'zip', { x: 2, y: 2 }, undefined, 'east');
  addConveyor(state, { x: 3, y: 2 }, 'east');
  if (withMap) addMachine(state, 'map', { x: 4, y: 2 }, 'makeSteel', 'east');
  else addConveyor(state, { x: 4, y: 2 }, 'east');
  addConveyor(state, { x: 5, y: 2 }, 'east');
  addMachine(state, 'switchMap', { x: 6, y: 2 }, 'sellSteel', 'east');
  addConveyor(state, { x: 7, y: 2 }, 'east');
  addSink(state, { x: 8, y: 2 });
  state.subscriber!.functions.next = ['deposit'];
  state.evalOrder = computeEvalOrder(state);
  return state;
}

describe('a join feeding a map', () => {
  it('sells steel: the join packs the pair and the map behind it makes the product', () => {
    const state = steelLine(true);
    const cashBefore = state.economy.cash;

    stepN(state, 120, { collectEvents: false });

    expect(state.economy.cash).toBeGreaterThan(cashBefore + MATERIALS.steel.sellPrice);
    expect(state.economy.materialSaleCounts.steel).toBeGreaterThan(0);
    expect(state.subscribed).toBe(true);
  });

  it('errors the subscription when the pair reaches the selling operator unmapped', () => {
    const state = steelLine(false);

    const { events } = stepN(state, 120);

    const errored = events.find((event) => event.type === 'subscriptionErrored');
    expect(state.subscribed).toBe(false);
    expect(errored?.material).toEqual(expect.arrayContaining(['iron', 'carbon']));
    expect(errored?.message).toMatch(/sellSteel cannot sell a \[.+\] packet/);
  });
});
