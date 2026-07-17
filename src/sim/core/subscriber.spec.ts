import { describe, expect, it } from 'vitest';
import {
  addSubscriberFunction,
  createSubscriberBox,
  danglingConveyorTarget,
  isSubscriberRegion,
  nextRevealableColumn,
  revealSubscriberColumn,
  subscriberSlotAt,
  subscriberSlotInfo,
  subscriberSlotState,
} from './subscriber';
import { addConveyor, emptyState } from '../testing/state-builder';

describe('createSubscriberBox', () => {
  it('starts with every column empty and only "next" revealed', () => {
    const box = createSubscriberBox();

    expect(box.functions).toEqual({ next: [], error: [], complete: [] });
    expect(box.revealedColumns).toEqual(['next']);
  });
});

describe('subscriberSlotState', () => {
  it('reports the row directly below the last function as the clickable "+"', () => {
    const box = createSubscriberBox();
    box.functions.next = ['sell'];

    expect(subscriberSlotState(box, 'next', 0)).toBe('filled');
    expect(subscriberSlotState(box, 'next', 1)).toBe('next-empty');
    expect(subscriberSlotState(box, 'next', 2)).toBe('blank');
  });

  it('gives an empty column a "+" at row 0', () => {
    const box = createSubscriberBox();

    expect(subscriberSlotState(box, 'error', 0)).toBe('next-empty');
  });
});

describe('subscriberSlotAt', () => {
  it('maps a grid cell inside the base rect to its column/row, in fixed display order', () => {
    const box = createSubscriberBox();
    box.revealedColumns = ['next', 'error'];
    const base = { min: { x: 3, y: 2 }, max: { x: 4, y: 3 } };

    expect(subscriberSlotAt(box, base, { x: 3, y: 2 })).toEqual({ column: 'next', row: 0 });
    expect(subscriberSlotAt(box, base, { x: 4, y: 2 })).toEqual({ column: 'error', row: 0 });
    expect(subscriberSlotAt(box, base, { x: 3, y: 3 })).toEqual({ column: 'next', row: 1 });
  });

  it('returns null outside the base rect, or past the last revealed column', () => {
    const box = createSubscriberBox();
    const base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };

    expect(subscriberSlotAt(box, base, { x: 2, y: 2 })).toBeNull();
    expect(subscriberSlotAt(box, base, { x: 4, y: 2 })).toBeNull(); // 'error' not revealed
  });
});

describe('revealSubscriberColumn', () => {
  function stateWithBaseAt(width: number, min: [number, number]) {
    const state = emptyState(width, 4);
    state.base = { min: { x: min[0], y: min[1] }, max: { x: min[0], y: min[1] } };
    state.subscriber = createSubscriberBox();
    return state;
  }

  it("reveals 'error' and grows the base rect one cell east", () => {
    const state = stateWithBaseAt(8, [2, 2]);

    const revealed = revealSubscriberColumn(state, 'error');

    expect(revealed).toBe(true);
    expect(state.subscriber?.revealedColumns).toEqual(['next', 'error']);
    expect(state.base).toEqual({ min: { x: 2, y: 2 }, max: { x: 3, y: 2 } });
  });

  it("refuses to reveal 'complete' before 'error'", () => {
    const state = stateWithBaseAt(8, [2, 2]);

    const revealed = revealSubscriberColumn(state, 'complete');

    expect(revealed).toBe(false);
    expect(state.subscriber?.revealedColumns).toEqual(['next']);
  });

  it('refuses to reveal an already-revealed column', () => {
    const state = stateWithBaseAt(8, [2, 2]);
    revealSubscriberColumn(state, 'error');

    const revealedAgain = revealSubscriberColumn(state, 'error');

    expect(revealedAgain).toBe(false);
    expect(state.subscriber?.revealedColumns).toEqual(['next', 'error']);
  });

  it('refuses to grow past the grid boundary', () => {
    const state = stateWithBaseAt(3, [2, 2]); // base already at the east edge of a 3-wide grid

    const revealed = revealSubscriberColumn(state, 'error');

    expect(revealed).toBe(false);
  });
});

describe('addSubscriberFunction', () => {
  function stateWithBaseAt(height: number, min: [number, number]) {
    const state = emptyState(8, height);
    state.base = { min: { x: min[0], y: min[1] }, max: { x: min[0], y: min[1] } };
    state.subscriber = createSubscriberBox();
    return state;
  }

  it('appends to an empty column without growing the base rect', () => {
    const state = stateWithBaseAt(4, [2, 2]);

    const added = addSubscriberFunction(state, 'next', 'sell');

    expect(added).toBe(true);
    expect(state.subscriber?.functions.next).toEqual(['sell']);
    expect(state.base).toEqual({ min: { x: 2, y: 2 }, max: { x: 2, y: 2 } });
  });

  it('refuses to add past the current box height — height only grows by dragging a wall', () => {
    const state = stateWithBaseAt(1, [2, 2]); // 1-tall base: room for exactly one function
    addSubscriberFunction(state, 'next', 'sell'); // fills the only row

    const added = addSubscriberFunction(state, 'next', 'sell'); // no room left

    expect(added).toBe(false);
    expect(state.subscriber?.functions.next).toEqual(['sell']);
    expect(state.base).toEqual({ min: { x: 2, y: 2 }, max: { x: 2, y: 2 } });
  });

  it('fits a second function once the box has already been dragged taller', () => {
    const state = stateWithBaseAt(4, [2, 2]);
    state.base = { min: { x: 2, y: 2 }, max: { x: 2, y: 3 } }; // pre-grown to 2 rows tall
    addSubscriberFunction(state, 'next', 'sell');

    const added = addSubscriberFunction(state, 'next', 'sell');

    expect(added).toBe(true);
    expect(state.subscriber?.functions.next).toEqual(['sell', 'sell']);
    expect(state.base).toEqual({ min: { x: 2, y: 2 }, max: { x: 2, y: 3 } });
  });

  it('refuses to add to a column that is not revealed', () => {
    const state = stateWithBaseAt(4, [2, 2]);

    const added = addSubscriberFunction(state, 'error', 'sell');

    expect(added).toBe(false);
  });
});

describe('subscriberSlotInfo', () => {
  it("combines the slot's column/row with its filled/next-empty/blank state", () => {
    const box = createSubscriberBox();
    box.functions.next = ['sell'];
    const base = { min: { x: 2, y: 2 }, max: { x: 2, y: 3 } };

    expect(subscriberSlotInfo(box, base, { x: 2, y: 2 })).toEqual({
      column: 'next',
      row: 0,
      state: 'filled',
    });
    expect(subscriberSlotInfo(box, base, { x: 2, y: 3 })).toEqual({
      column: 'next',
      row: 1,
      state: 'next-empty',
    });
    expect(subscriberSlotInfo(box, base, { x: 9, y: 9 })).toBeNull();
  });
});

describe('nextRevealableColumn', () => {
  it('returns columns in fixed order, then null once all three are revealed', () => {
    const box = createSubscriberBox();
    expect(nextRevealableColumn(box)).toBe('error');

    box.revealedColumns.push('error');
    expect(nextRevealableColumn(box)).toBe('complete');

    box.revealedColumns.push('complete');
    expect(nextRevealableColumn(box)).toBeNull();
  });
});

describe('isSubscriberRegion', () => {
  function stateWithBox(width: number, base: { min: [number, number]; max: [number, number] }) {
    const state = emptyState(width, 4);
    state.base = {
      min: { x: base.min[0], y: base.min[1] },
      max: { x: base.max[0], y: base.max[1] },
    };
    state.subscriber = createSubscriberBox();
    return state;
  }

  it('reports true for any cell inside the base rect itself', () => {
    const state = stateWithBox(8, { min: [2, 2], max: [2, 3] });

    expect(isSubscriberRegion(state, { x: 2, y: 2 })).toBe(true);
    expect(isSubscriberRegion(state, { x: 0, y: 0 })).toBe(false);
  });

  it('no longer claims the cell east of the box — that wall is a drag gesture now, not a click', () => {
    const state = stateWithBox(8, { min: [2, 2], max: [2, 3] });

    expect(isSubscriberRegion(state, { x: 3, y: 2 })).toBe(false);
  });
});

describe('danglingConveyorTarget', () => {
  it('finds the empty cell a lone conveyor points into', () => {
    const state = emptyState(8, 4);
    state.base = null;
    addConveyor(state, { x: 2, y: 2 }, 'east');

    expect(danglingConveyorTarget(state)).toEqual({ x: 3, y: 2 });
  });

  it('returns null once the Subscriber has already been placed', () => {
    const state = emptyState(8, 4);
    addConveyor(state, { x: 2, y: 2 }, 'east');
    state.base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };

    expect(danglingConveyorTarget(state)).toBeNull();
  });

  it('returns null when every conveyor already feeds into something', () => {
    const state = emptyState(8, 4);
    state.base = null;
    addConveyor(state, { x: 2, y: 2 }, 'east'); // feeds into (3,2)
    addConveyor(state, { x: 3, y: 2 }, 'west'); // feeds into (2,2) — both targets occupied

    expect(danglingConveyorTarget(state)).toBeNull();
  });

  it('returns null off the edge of the grid', () => {
    const state = emptyState(4, 4);
    state.base = null;
    addConveyor(state, { x: 3, y: 2 }, 'east');

    expect(danglingConveyorTarget(state)).toBeNull();
  });
});

describe('isSubscriberRegion — the two subscription CTAs', () => {
  it('claims the pre-placement CTA cell a dangling pipe points into', () => {
    const state = emptyState(8, 4);
    state.base = null;
    addConveyor(state, { x: 2, y: 2 }, 'east');

    expect(isSubscriberRegion(state, { x: 3, y: 2 })).toBe(true);
    expect(isSubscriberRegion(state, { x: 0, y: 0 })).toBe(false);
  });

  it('claims the post-placement plug-in/pull-plug CTA cell — the base entry conveyor', () => {
    const state = emptyState(8, 4);
    state.base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };
    state.subscriber = createSubscriberBox();
    addConveyor(state, { x: 2, y: 2 }, 'east');

    expect(isSubscriberRegion(state, { x: 2, y: 2 })).toBe(true);
    expect(isSubscriberRegion(state, { x: 0, y: 0 })).toBe(false);
  });
});
