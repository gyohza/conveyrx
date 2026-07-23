import { describe, expect, it } from 'vitest';
import { computeEvalOrder } from './eval-order';
import { addConveyor, addSink, emptyState } from '../testing/state-builder';

describe('computeEvalOrder', () => {
  it('orders a sink before the conveyor feeding it', () => {
    const state = emptyState();
    const conveyor = addConveyor(state, { x: 0, y: 0 }, 'east');
    const sink = addSink(state, { x: 1, y: 0 });

    const order = computeEvalOrder(state);

    expect(order).toEqual([
      { kind: 'sink', id: sink.id },
      { kind: 'conveyor', id: conveyor.id },
    ]);
  });

  it('includes every entity in a cycle, breaking only the revisit rather than dropping a member', () => {
    const state = emptyState();
    const a = addConveyor(state, { x: 0, y: 0 }, 'east');
    const b = addConveyor(state, { x: 1, y: 0 }, 'west');

    const order = computeEvalOrder(state);

    expect(new Set(order.map((step) => step.id))).toEqual(new Set([a.id, b.id]));
    expect(order).toHaveLength(2);
  });
});
