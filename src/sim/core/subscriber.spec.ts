import { describe, expect, it } from 'vitest';
import {
  addSubscriberFunction,
  canEditSubscription,
  createSubscription,
  danglingConveyorTarget,
  growSubscription,
  isEdgeGrowable,
  isSubscriptionEmpty,
  isSubscriberRegion,
  isSubscriberSlotFrozen,
  nextRevealableColumn,
  replaceSubscriberFunction,
  subscriberDestroyCorner,
  subscriberLayout,
  subscriberSlotAt,
  subscriberSlotInfo,
  subscriberSlotState,
} from './subscriber';
import type { SubscriberNextMethodName } from '../content/market';
import type { Direction } from './types';
import { oppositeDirection, translate } from './types';
import { addConveyor, addObservable, emptyState } from '../testing/state-builder';
import { redirectConveyor } from './editing';

describe('createSubscription', () => {
  it('starts with every column empty and only "next" revealed', () => {
    const box = createSubscription();

    expect(box.functions).toEqual({ next: [], error: [], complete: [] });
    expect(box.revealedColumns).toEqual(['next']);
  });

  it('starts with no committed growth direction', () => {
    expect(createSubscription().committedDirection).toBeNull();
  });
});

describe('subscriberSlotState', () => {
  it('reports the row directly below the last function as the clickable "+"', () => {
    const box = createSubscription();
    box.functions.next = ['deposit'];

    expect(subscriberSlotState(box, 'next', 0)).toBe('filled');
    expect(subscriberSlotState(box, 'next', 1)).toBe('next-empty');
    expect(subscriberSlotState(box, 'next', 2)).toBe('blank');
  });

  it('gives an empty column a "+" at row 0', () => {
    const box = createSubscription();

    expect(subscriberSlotState(box, 'error', 0)).toBe('next-empty');
  });
});

describe('subscriberSlotAt', () => {
  it('maps a grid cell inside the base rect to its column/row, in fixed display order', () => {
    const box = createSubscription();
    box.revealedColumns = ['next', 'error'];
    const base = { min: { x: 3, y: 2 }, max: { x: 4, y: 3 } };

    expect(subscriberSlotAt(box, base, { x: 3, y: 2 })).toEqual({ column: 'next', row: 0 });
    expect(subscriberSlotAt(box, base, { x: 4, y: 2 })).toEqual({ column: 'error', row: 0 });
    expect(subscriberSlotAt(box, base, { x: 3, y: 3 })).toEqual({ column: 'next', row: 1 });
  });

  it('returns null outside the base rect, or past the last revealed column', () => {
    const box = createSubscription();
    const base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };

    expect(subscriberSlotAt(box, base, { x: 2, y: 2 })).toBeNull();
    expect(subscriberSlotAt(box, base, { x: 4, y: 2 })).toBeNull(); // 'error' not revealed
  });

  it('mirrors columns right-to-left once committed west', () => {
    const box = createSubscription();
    box.revealedColumns = ['next', 'error'];
    box.committedDirection = 'west';
    const base = { min: { x: 3, y: 2 }, max: { x: 4, y: 2 } };

    expect(subscriberSlotAt(box, base, { x: 4, y: 2 })).toEqual({ column: 'next', row: 0 });
    expect(subscriberSlotAt(box, base, { x: 3, y: 2 })).toEqual({ column: 'error', row: 0 });
  });

  it('transposes to rows, top-to-bottom, once committed south', () => {
    const box = createSubscription();
    box.revealedColumns = ['next', 'error'];
    box.committedDirection = 'south';
    const base = { min: { x: 3, y: 2 }, max: { x: 3, y: 3 } };

    expect(subscriberSlotAt(box, base, { x: 3, y: 2 })).toEqual({ column: 'next', row: 0 });
    expect(subscriberSlotAt(box, base, { x: 3, y: 3 })).toEqual({ column: 'error', row: 0 });
  });

  it('transposes to rows, bottom-to-top, once committed north', () => {
    const box = createSubscription();
    box.revealedColumns = ['next', 'error'];
    box.committedDirection = 'north';
    const base = { min: { x: 3, y: 1 }, max: { x: 3, y: 2 } };

    expect(subscriberSlotAt(box, base, { x: 3, y: 2 })).toEqual({ column: 'next', row: 0 });
    expect(subscriberSlotAt(box, base, { x: 3, y: 1 })).toEqual({ column: 'error', row: 0 });
  });
});

describe('subscriberLayout', () => {
  it('defaults to east-style layout (x reveal axis, min-anchored) while uncommitted', () => {
    const box = createSubscription();
    const base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };

    expect(subscriberLayout(box, base)).toEqual({
      revealAxis: 'x',
      anchor: 3,
      sign: 1,
      capacityAxis: 'y',
    });
  });

  it.each([
    ['east', 'x', 1] as const,
    ['west', 'x', -1] as const,
    ['south', 'y', 1] as const,
    ['north', 'y', -1] as const,
  ])('resolves the correct axis and sign for a %s commitment', (direction, axis, sign) => {
    const box = createSubscription();
    box.committedDirection = direction;
    const base = { min: { x: 3, y: 2 }, max: { x: 5, y: 4 } };

    const layout = subscriberLayout(box, base);

    expect(layout.revealAxis).toBe(axis);
    expect(layout.sign).toBe(sign);
    expect(layout.capacityAxis).toBe(axis === 'x' ? 'y' : 'x');
  });
});

describe('growSubscription / isEdgeGrowable', () => {
  /**
   * A 1x1 base at `basePos`, with an entry conveyor placed just outside it so the pipe flows in
   * `entryDirection` — e.g. `entryDirection: 'east'` sits the conveyor one cell *west* of the box,
   * pointing east into it, matching every existing fixture's default layout. Pass `entryDirection:
   * null` for a base with no entry conveyor at all (nothing is ever blocked).
   */
  function stateWithBox(
    basePos: { x: number; y: number },
    entryDirection: Direction | null = 'east',
    size: { width: number; height: number } = { width: 10, height: 10 },
  ) {
    const state = emptyState(size.width, size.height);
    state.base = { min: { ...basePos }, max: { ...basePos } };
    state.subscriber = createSubscription();
    state.subscribed = false;
    if (entryDirection) {
      addConveyor(state, translate(basePos, oppositeDirection(entryDirection)), entryDirection);
    }
    return state;
  }

  it("reveals 'error' and grows the base rect one cell east — matches today's behavior", () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);

    const grown = growSubscription(state, 'east', 1);

    expect(grown).toBe(true);
    expect(state.subscriber?.revealedColumns).toEqual(['next', 'error']);
    expect(state.base).toEqual({ min: { x: 5, y: 5 }, max: { x: 6, y: 5 } });
  });

  it('commits the box to whichever of the 4 directions grows it first', () => {
    for (const edge of ['east', 'west', 'north', 'south'] as const) {
      const state = stateWithBox({ x: 5, y: 5 }, null);

      const grown = growSubscription(state, edge, edge === 'east' || edge === 'south' ? 1 : -1);

      expect(grown).toBe(true);
      expect(state.subscriber?.committedDirection).toBe(edge);
    }
  });

  it('refuses growth in a direction other than the one already committed, without mutating state', () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);
    growSubscription(state, 'east', 1); // commits east

    const grown = growSubscription(state, 'north', -1);

    expect(grown).toBe(false);
    expect(state.subscriber?.revealedColumns).toEqual(['next', 'error']);
    expect(state.base).toEqual({ min: { x: 5, y: 5 }, max: { x: 6, y: 5 } });
  });

  it('north and south are mutually exclusive with each other, not just with east/west', () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);
    growSubscription(state, 'south', 1); // commits south

    const grown = growSubscription(state, 'north', -1);

    expect(grown).toBe(false);
    expect(state.subscriber?.committedDirection).toBe('south');
  });

  it('refuses growth toward the entry edge unconditionally, for entry pointing each of the 4 directions', () => {
    for (const entryDirection of ['east', 'west', 'north', 'south'] as const) {
      const state = stateWithBox({ x: 5, y: 5 }, entryDirection);
      const blockedEdge = oppositeDirection(entryDirection);
      const direction = blockedEdge === 'east' || blockedEdge === 'south' ? 1 : -1;

      expect(isEdgeGrowable(state, blockedEdge)).toBe(false);
      expect(growSubscription(state, blockedEdge, direction)).toBe(false);
      expect(state.subscriber?.committedDirection).toBeNull();
    }
  });

  it('growth stops once all 3 columns are revealed', () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);
    growSubscription(state, 'east', 1); // reveals 'error'
    growSubscription(state, 'east', 1); // reveals 'complete'

    const grown = growSubscription(state, 'east', 1);

    expect(grown).toBe(false);
    expect(state.subscriber?.revealedColumns).toEqual(['next', 'error', 'complete']);
  });

  it('collapses the outermost revealed column when dragged inward, LIFO', () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);
    growSubscription(state, 'east', 1); // reveals 'error'
    growSubscription(state, 'east', 1); // reveals 'complete'

    const collapsed = growSubscription(state, 'east', -1);

    expect(collapsed).toBe(true);
    expect(state.subscriber?.revealedColumns).toEqual(['next', 'error']);
    expect(state.base).toEqual({ min: { x: 5, y: 5 }, max: { x: 6, y: 5 } });
    expect(state.subscriber?.committedDirection).toBe('east'); // still 2 columns revealed
  });

  it('refuses to collapse an occupied outermost column', () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);
    growSubscription(state, 'east', 1); // reveals 'error'
    addSubscriberFunction(state, 'error', 'report');

    const collapsed = growSubscription(state, 'east', -1);

    expect(collapsed).toBe(false);
    expect(state.subscriber?.revealedColumns).toEqual(['next', 'error']);
  });

  it('refuses to collapse an edge that is not the committed one', () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);
    growSubscription(state, 'east', 1); // commits east

    const collapsed = growSubscription(state, 'north', 1); // 'north' direction 1 is a collapse gesture

    expect(collapsed).toBe(false);
    expect(state.subscriber?.revealedColumns).toEqual(['next', 'error']);
  });

  it('clears the committed direction once collapsed all the way back to the baseline', () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);
    growSubscription(state, 'east', 1); // commits east, reveals 'error'

    const collapsed = growSubscription(state, 'east', -1);

    expect(collapsed).toBe(true);
    expect(state.subscriber?.revealedColumns).toEqual(['next']);
    expect(state.subscriber?.committedDirection).toBeNull();
    expect(state.base).toEqual({ min: { x: 5, y: 5 }, max: { x: 5, y: 5 } });
  });

  it('allows growing a new direction once fully collapsed back to the baseline', () => {
    const state = stateWithBox({ x: 5, y: 5 }, null);
    growSubscription(state, 'east', 1);
    growSubscription(state, 'east', -1); // back to baseline, committedDirection cleared

    const grown = growSubscription(state, 'west', -1);

    expect(grown).toBe(true);
    expect(state.subscriber?.committedDirection).toBe('west');
  });

  it('isEdgeGrowable is false for every edge when no Subscriber has been placed yet', () => {
    const state = emptyState(10, 10);
    state.base = null;
    state.subscriber = null;

    expect(isEdgeGrowable(state, 'east')).toBe(false);
  });

  describe('while the subscription is live', () => {
    it('freezes every wall, so no column can be revealed that its functions could not then fill', () => {
      const state = stateWithBox({ x: 5, y: 5 }, null);
      state.subscribed = true;

      for (const edge of ['east', 'west', 'north', 'south'] as const) {
        expect(isEdgeGrowable(state, edge)).toBe(false);
      }
    });

    it('refuses growth without mutating the box', () => {
      const state = stateWithBox({ x: 5, y: 5 }, null);
      state.subscribed = true;

      const grown = growSubscription(state, 'east', 1);

      expect(grown).toBe(false);
      expect(state.subscriber?.revealedColumns).toEqual(['next']);
      expect(state.base).toEqual({ min: { x: 5, y: 5 }, max: { x: 5, y: 5 } });
    });

    it('refuses collapse too, so a live subscription cannot be resized in either direction', () => {
      const state = stateWithBox({ x: 5, y: 5 }, null);
      growSubscription(state, 'east', 1);
      state.subscribed = true;

      const collapsed = growSubscription(state, 'east', -1);

      expect(collapsed).toBe(false);
      expect(state.subscriber?.revealedColumns).toEqual(['next', 'error']);
      expect(state.base).toEqual({ min: { x: 5, y: 5 }, max: { x: 6, y: 5 } });
    });
  });
});

describe('addSubscriberFunction', () => {
  function stateWithBaseAt(height: number, min: [number, number]) {
    const state = emptyState(8, height);
    state.base = { min: { x: min[0], y: min[1] }, max: { x: min[0], y: min[1] } };
    state.subscriber = createSubscription();
    state.subscribed = false;
    return state;
  }

  it('appends to an empty column without growing the base rect', () => {
    const state = stateWithBaseAt(4, [2, 2]);

    const added = addSubscriberFunction(state, 'next', 'deposit');

    expect(added).toBe(true);
    expect(state.subscriber?.functions.next).toEqual(['deposit']);
    expect(state.base).toEqual({ min: { x: 2, y: 2 }, max: { x: 2, y: 2 } });
  });

  it('refuses to add past the current box height — height only grows by dragging a wall', () => {
    const state = stateWithBaseAt(1, [2, 2]); // 1-tall base: room for exactly one function
    addSubscriberFunction(state, 'next', 'deposit'); // fills the only row

    const added = addSubscriberFunction(state, 'next', 'deposit'); // no room left

    expect(added).toBe(false);
    expect(state.subscriber?.functions.next).toEqual(['deposit']);
    expect(state.base).toEqual({ min: { x: 2, y: 2 }, max: { x: 2, y: 2 } });
  });

  it('fits a second function once the box has already been dragged taller', () => {
    const state = stateWithBaseAt(4, [2, 2]);
    state.base = { min: { x: 2, y: 2 }, max: { x: 2, y: 3 } }; // pre-grown to 2 rows tall
    addSubscriberFunction(state, 'next', 'deposit');

    const added = addSubscriberFunction(state, 'next', 'deposit');

    expect(added).toBe(true);
    expect(state.subscriber?.functions.next).toEqual(['deposit', 'deposit']);
    expect(state.base).toEqual({ min: { x: 2, y: 2 }, max: { x: 2, y: 3 } });
  });

  it('refuses to add to a column that is not revealed', () => {
    const state = stateWithBaseAt(4, [2, 2]);

    const added = addSubscriberFunction(state, 'error', 'report');

    expect(added).toBe(false);
  });

  it('installs an error function once the error column has been revealed', () => {
    const state = stateWithBaseAt(4, [2, 2]);
    state.subscriber!.revealedColumns = ['next', 'error'];

    const added = addSubscriberFunction(state, 'error', 'report');

    expect(added).toBe(true);
    expect(state.subscriber?.functions.error).toEqual(['report']);
  });

  it('refuses a method the column cannot take — an error is not a value to bank', () => {
    const state = stateWithBaseAt(4, [2, 2]);
    state.subscriber!.revealedColumns = ['next', 'error'];

    expect(addSubscriberFunction(state, 'error', 'deposit')).toBe(false);
    expect(addSubscriberFunction(state, 'next', 'report')).toBe(false);
    expect(state.subscriber?.functions).toEqual({ next: [], error: [], complete: [] });
  });

  it('keys capacity off the x-extent, not the y-extent, once committed vertically', () => {
    const state = stateWithBaseAt(8, [2, 2]);
    state.base = { min: { x: 2, y: 2 }, max: { x: 4, y: 2 } }; // 3 cells wide, 1 tall
    state.subscriber!.committedDirection = 'south'; // vertical commitment -> capacity axis is x

    expect(addSubscriberFunction(state, 'next', 'deposit')).toBe(true);
    expect(addSubscriberFunction(state, 'next', 'deposit')).toBe(true);
    expect(addSubscriberFunction(state, 'next', 'deposit')).toBe(true);
    expect(state.subscriber?.functions.next).toEqual(['deposit', 'deposit', 'deposit']);

    expect(addSubscriberFunction(state, 'next', 'deposit')).toBe(false);
  });
});

describe('subscriberSlotInfo', () => {
  it("combines the slot's column/row with its filled/next-empty/blank state", () => {
    const box = createSubscription();
    box.functions.next = ['deposit'];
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
    const box = createSubscription();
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
    state.subscriber = createSubscription();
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

  it('prefers the conveyor reachable from an observable over an orphaned stub left by a redraw', () => {
    const state = emptyState(8, 4);
    state.base = null;
    addObservable(state, { x: 0, y: 0 });
    addConveyor(state, { x: 1, y: 0 }, 'south'); // B, will be redirected
    addConveyor(state, { x: 1, y: 1 }, 'south'); // C, becomes the orphaned stub at (1,2)
    redirectConveyor(state, { x: 1, y: 0 }, 'east');
    addConveyor(state, { x: 2, y: 0 }, 'east'); // D, the real new terminal at (3,0)

    expect(danglingConveyorTarget(state)).toEqual({ x: 3, y: 0 });
  });
});

describe('isSubscriptionEmpty', () => {
  it('is true for a freshly created box', () => {
    expect(isSubscriptionEmpty(createSubscription())).toBe(true);
  });

  it('is false once any column holds a function', () => {
    const box = createSubscription();
    box.functions.error = ['report'];

    expect(isSubscriptionEmpty(box)).toBe(false);
  });
});

describe('subscriberDestroyCorner', () => {
  function stateWithEntry(entryDirection: Direction) {
    const state = emptyState(10, 10);
    const basePos = { x: 5, y: 5 };
    state.base = { min: { ...basePos }, max: { ...basePos } };
    state.subscriber = createSubscription();
    addConveyor(state, translate(basePos, oppositeDirection(entryDirection)), entryDirection);
    return state;
  }

  it('returns null when no base is placed', () => {
    const state = emptyState(10, 10);
    state.base = null;

    expect(subscriberDestroyCorner(state)).toBeNull();
  });

  it.each(['east', 'west', 'south', 'north'] as const)(
    'resolves a stable corner for a 1x1 box regardless of entry direction (%s)',
    (entryDirection) => {
      const state = stateWithEntry(entryDirection);

      expect(subscriberDestroyCorner(state)?.pos).toEqual({ x: 5, y: 5 });
    },
  );

  it('picks the far-east corner, min-y tie-break, when the pipe enters from the west', () => {
    const state = stateWithEntry('east');
    state.base = { min: { x: 5, y: 5 }, max: { x: 6, y: 7 } };

    expect(subscriberDestroyCorner(state)).toEqual({
      pos: { x: 6, y: 5 },
      xSide: 'max',
      ySide: 'min',
    });
  });

  it('picks the far-west corner, min-y tie-break, when the pipe enters from the east', () => {
    const state = stateWithEntry('west');
    state.base = { min: { x: 4, y: 5 }, max: { x: 5, y: 7 } };

    expect(subscriberDestroyCorner(state)).toEqual({
      pos: { x: 4, y: 5 },
      xSide: 'min',
      ySide: 'min',
    });
  });

  it('picks the far-south corner, min-x tie-break, when the pipe enters from the north', () => {
    const state = stateWithEntry('south');
    state.base = { min: { x: 5, y: 5 }, max: { x: 7, y: 6 } };

    expect(subscriberDestroyCorner(state)).toEqual({
      pos: { x: 5, y: 6 },
      xSide: 'min',
      ySide: 'max',
    });
  });

  it('picks the far-north corner, min-x tie-break, when the pipe enters from the south', () => {
    const state = stateWithEntry('north');
    state.base = { min: { x: 5, y: 4 }, max: { x: 7, y: 5 } };

    expect(subscriberDestroyCorner(state)).toEqual({
      pos: { x: 5, y: 4 },
      xSide: 'min',
      ySide: 'min',
    });
  });

  it('falls back to an east-style corner if the entry conveyor was erased out from under the base', () => {
    const state = emptyState(10, 10);
    state.base = { min: { x: 5, y: 5 }, max: { x: 6, y: 7 } };
    state.subscriber = createSubscription();

    expect(subscriberDestroyCorner(state)).toEqual({
      pos: { x: 6, y: 5 },
      xSide: 'max',
      ySide: 'min',
    });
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
    state.subscriber = createSubscription();
    addConveyor(state, { x: 2, y: 2 }, 'east');

    expect(isSubscriberRegion(state, { x: 2, y: 2 })).toBe(true);
    expect(isSubscriberRegion(state, { x: 0, y: 0 })).toBe(false);
  });
});

describe('replaceSubscriberFunction', () => {
  function stateWithInstalled(...installed: SubscriberNextMethodName[]) {
    const state = emptyState(8, installed.length || 1);
    state.base = { min: { x: 2, y: 0 }, max: { x: 2, y: Math.max(installed.length - 1, 0) } };
    state.subscriber = createSubscription();
    state.subscribed = false;
    state.subscriber.functions.next = [...installed];
    return state;
  }

  it('swaps the method installed at a row, leaving the column length alone', () => {
    const state = stateWithInstalled('deposit');

    const replaced = replaceSubscriberFunction(state, 'next', 0, 'deposit');

    expect(replaced).toBe(true);
    expect(state.subscriber?.functions.next).toEqual(['deposit']);
  });

  it('swaps only the row it was given', () => {
    const state = stateWithInstalled('deposit', 'deposit');

    replaceSubscriberFunction(state, 'next', 1, 'deposit');

    expect(state.subscriber?.functions.next).toEqual(['deposit', 'deposit']);
  });

  it('refuses an empty row, since there is nothing installed there to replace', () => {
    const state = stateWithInstalled('deposit');

    const replaced = replaceSubscriberFunction(state, 'next', 1, 'deposit');

    expect(replaced).toBe(false);
    expect(state.subscriber?.functions.next).toEqual(['deposit']);
  });

  it('refuses a column that has never been revealed', () => {
    const state = stateWithInstalled('deposit');

    expect(replaceSubscriberFunction(state, 'error', 0, 'report')).toBe(false);
  });

  it('refuses to swap in a method the column cannot take', () => {
    const state = stateWithInstalled('deposit');

    expect(replaceSubscriberFunction(state, 'next', 0, 'report')).toBe(false);
    expect(state.subscriber?.functions.next).toEqual(['deposit']);
  });
});

describe('editing a live subscription', () => {
  function liveState() {
    const state = emptyState(8, 2);
    state.base = { min: { x: 2, y: 0 }, max: { x: 2, y: 1 } };
    state.subscriber = createSubscription();
    state.subscriber.functions.next = ['deposit'];
    state.subscribed = true;
    return state;
  }

  it('reports the subscription as uneditable while it is subscribed', () => {
    const state = liveState();

    expect(canEditSubscription(state)).toBe(false);

    state.subscribed = false;
    expect(canEditSubscription(state)).toBe(true);
  });

  it('refuses to install a new function until the subscription is torn down', () => {
    const state = liveState();

    expect(addSubscriberFunction(state, 'next', 'deposit')).toBe(false);
    expect(state.subscriber?.functions.next).toEqual(['deposit']);

    state.subscribed = false;
    expect(addSubscriberFunction(state, 'next', 'deposit')).toBe(true);
  });

  it('refuses to replace an installed function until the subscription is torn down', () => {
    const state = liveState();

    expect(replaceSubscriberFunction(state, 'next', 0, 'deposit')).toBe(false);
    expect(state.subscriber?.functions.next).toEqual(['deposit']);

    state.subscribed = false;
    expect(replaceSubscriberFunction(state, 'next', 0, 'deposit')).toBe(true);
  });

  describe('isSubscriberSlotFrozen', () => {
    it('marks a slot the player would be refused, so the refusal can be explained instead of silent', () => {
      const state = liveState();

      expect(isSubscriberSlotFrozen(state, { x: 2, y: 0 })).toBe(true);
    });

    it('is false once the subscription is torn down and the slot is editable again', () => {
      const state = liveState();
      state.subscribed = false;

      expect(isSubscriberSlotFrozen(state, { x: 2, y: 0 })).toBe(false);
    });

    it('is false off the subscription, so plain ground never claims a refusal', () => {
      const state = liveState();

      expect(isSubscriberSlotFrozen(state, { x: 6, y: 0 })).toBe(false);
    });

    it('is false with no subscription placed at all', () => {
      const state = emptyState(8, 2);

      expect(isSubscriberSlotFrozen(state, { x: 2, y: 0 })).toBe(false);
    });
  });
});
