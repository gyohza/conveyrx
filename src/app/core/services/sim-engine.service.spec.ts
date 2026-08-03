import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SimEngineService } from './sim-engine.service';
import { SAVE_KEY } from './game-save';
import { CONVEYOR_COST, SLOT_REFUND_RATE, START_CASH, ofSlotCost } from '@sim/content/economy';
import { RECIPES } from '@sim/content/recipes';
import {
  IRON_RIDGE_EXPANSION_ID,
  STAGE1_GRID,
  STAGE1_SINK_POS,
  STAGE1_SOURCES,
  createStage1State,
} from '@sim/content/stage1-layout';
import type { GridPos } from '@sim/core/types';

const CONVEYOR_EAST = { type: 'conveyor', direction: 'east' } as const;
const MAP = { type: 'machine', kind: 'map' } as const;

/** Lays a pipe pointing into `pos` and drops the Subscriber there, giving the subscription functions/columns to work with. */
function placeSubscriberAt(engine: SimEngineService, pos: GridPos): void {
  engine.place({ type: 'conveyor', direction: 'east' }, { x: pos.x - 1, y: pos.y });
  engine.place({ type: 'subscriber' }, pos);
}

describe('SimEngineService', () => {
  // A fresh SimEngineService loads any autosaved game from localStorage — clear it first so
  // every test actually starts from the stage 1 default, not a previous test's leftover save.
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts from the stage 1 layout with the starting cash and no player buildings', () => {
    const engine = TestBed.inject(SimEngineService);

    expect(engine.state().economy.cash).toBe(START_CASH);
    expect(Object.keys(engine.state().conveyors)).toHaveLength(0);
  });

  it('advances the simulation by one tick and publishes a fresh state reference', () => {
    const engine = TestBed.inject(SimEngineService);
    const stateBeforeTick = engine.state();
    const tickCountBefore = stateBeforeTick.tick;

    engine.tick();

    // tick() mutates entities in place, so the tick count must be captured as a primitive
    // above — the stateBeforeTick object reference itself is now stale.
    expect(engine.state().tick).toBe(tickCountBefore + 1);
    expect(engine.state()).not.toBe(stateBeforeTick);
  });

  it('emits on the events stream only when the tick actually produced events', () => {
    const engine = TestBed.inject(SimEngineService);
    const emitted: unknown[] = [];
    engine.events.subscribe((events) => emitted.push(events));

    engine.tick(); // stage 1's observable has a long spawn interval, so tick 1 is silent

    expect(emitted).toEqual([]);
  });

  describe('grid editing', () => {
    it('places a building, charges for it, and announces the layout change', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const result = engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      expect(result.ok).toBe(true);
      expect(engine.state().economy.cash).toBe(START_CASH - CONVEYOR_COST);
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('does not announce a layout change for a rejected placement', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const result = engine.place(CONVEYOR_EAST, { x: -1, y: 0 });

      expect(result.ok).toBe(false);
      expect(layoutSpy).not.toHaveBeenCalled();
    });

    it('erases a building, refunds it, and announces the layout change', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      const result = engine.erase({ x: 3, y: 1 });

      expect(result.ok).toBe(true);
      expect(engine.state().economy.cash).toBe(START_CASH);
    });

    it('reports erasability: player buildings yes, the sink anchor and empty cells no', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      placeSubscriberAt(engine, { x: 5, y: 2 });
      const sinkPos = Object.values(engine.state().sinks)[0].position;

      expect(engine.canErase({ x: 3, y: 1 })).toBe(true);
      expect(engine.canErase(sinkPos)).toBe(false);
      expect(engine.canErase({ x: 4, y: 1 })).toBe(false);
    });

    it('treats an entity on the active subscribed path as not erasable', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
      engine.place(CONVEYOR_EAST, { x: 2, y: 2 });
      engine.place(CONVEYOR_EAST, { x: 3, y: 2 });
      placeSubscriberAt(engine, { x: 5, y: 2 });

      expect(engine.canErase({ x: 3, y: 2 })).toBe(true);

      engine.toggleSubscribe();

      expect(engine.canErase({ x: 3, y: 2 })).toBe(false);
    });

    it('reports placement validity without mutating', () => {
      const engine = TestBed.inject(SimEngineService);

      expect(engine.canPlace(CONVEYOR_EAST, { x: 3, y: 1 })).toBe(true);
      expect(engine.state().economy.cash).toBe(START_CASH);
    });

    it('redirects an existing conveyor at no cost and announces the layout change', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      engine.layoutChanged.subscribe(layoutSpy);
      const cashBefore = engine.state().economy.cash;

      const changed = engine.redirectConveyor({ x: 3, y: 1 }, 'south');

      expect(changed).toBe(true);
      expect(Object.values(engine.state().conveyors)[0].direction).toBe('south');
      expect(engine.state().economy.cash).toBe(cashBefore);
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('does not announce a layout change when there is nothing to redirect', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      expect(engine.redirectConveyor({ x: 3, y: 1 }, 'south')).toBe(false);
      expect(layoutSpy).not.toHaveBeenCalled();
    });

    it('clears every conveyor and machine, refunds them, and announces the layout change', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      const cashAfterBuilding = engine.state().economy.cash;
      engine.layoutChanged.subscribe(layoutSpy);

      const refund = engine.clearAll();

      expect(refund).toBe(CONVEYOR_COST);
      expect(engine.state().economy.cash).toBe(cashAfterBuilding + CONVEYOR_COST);
      expect(Object.keys(engine.state().conveyors)).toHaveLength(0);
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('does not announce a layout change when the board is already empty', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      expect(engine.clearAll()).toBe(0);
      expect(layoutSpy).not.toHaveBeenCalled();
    });

    it('placing an operator onto a conveyor replaces it and emits its despawn events', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 100;
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      const cashAfterConveyor = engine.state().economy.cash;
      const emitted: unknown[] = [];
      engine.events.subscribe((events) => emitted.push(events));

      const result = engine.place(MAP, { x: 3, y: 1 });

      expect(result.ok).toBe(true);
      expect(Object.keys(engine.state().conveyors)).toHaveLength(0);
      expect(Object.values(engine.state().machines)[0]).toMatchObject({
        position: { x: 3, y: 1 },
        config: null,
      });
      expect(engine.state().economy.cash).toBe(cashAfterConveyor - RECIPES.makeGlass.cost);
      expect(emitted).toEqual([]); // no packet was riding it, so nothing to despawn
    });

    it('announces a subscription-changed notification when placing an operator auto-unsubscribes an active stream', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      const sourcePos = STAGE1_SOURCES[0].position;
      engine.place({ type: 'observable', kind: 'from' }, sourcePos);
      // Directly east of the source, so the observable's output feeds it — a genuinely powered pipe.
      engine.place(CONVEYOR_EAST, { x: sourcePos.x + 1, y: sourcePos.y });
      engine.toggleSubscribe(); // subscribe
      const subscriptionChanges: unknown[] = [];
      engine.subscriptionChanged.subscribe((change) => subscriptionChanges.push(change));

      const result = engine.place(MAP, { x: sourcePos.x + 1, y: sourcePos.y });

      expect(result.ok).toBe(true);
      expect(engine.state().subscribed).toBe(false);
      expect(subscriptionChanges).toEqual([{ subscribed: false }]);
    });

    it('does not announce a subscription-changed notification when placing an operator with no active subscription', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 100;
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      const subscriptionChanges: unknown[] = [];
      engine.subscriptionChanged.subscribe((change) => subscriptionChanges.push(change));

      engine.place(MAP, { x: 3, y: 1 });

      expect(subscriptionChanges).toEqual([]);
    });
  });

  describe('a subscription the sim tears down by itself', () => {
    /**
     * `take` and `takeUntil` both call `unsubscribeAll` from inside a handler, mid-tick. Without an
     * announcement the sub/unsub control keeps reading "subscribed" while the sim has already
     * stopped — and the next click on it silently *re*-subscribes instead of unsubscribing.
     */
    it('announces the change when an operator unsubscribes the stream during a tick', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 5000;
      const sourcePos = STAGE1_SOURCES[0].position;
      engine.place({ type: 'observable', kind: 'from' }, sourcePos);
      const y = sourcePos.y;
      for (let x = sourcePos.x + 1; x < STAGE1_SINK_POS.x; x++) {
        engine.place(CONVEYOR_EAST, { x, y });
      }
      const takePos = { x: sourcePos.x + 2, y };
      engine.place({ type: 'machine', kind: 'take' }, takePos);
      engine.reconfigureMachine(takePos, { kind: 'take', count: 1 });
      engine.place({ type: 'subscriber' }, { x: STAGE1_SINK_POS.x, y });
      engine.addSubscriberFunction('next', 'sellSand');
      const subscriptionChanges: unknown[] = [];
      engine.subscriptionChanged.subscribe((change) => subscriptionChanges.push(change));
      engine.toggleSubscribe();

      for (let i = 0; i < 120; i++) engine.tick();

      expect(engine.state().subscribed).toBe(false);
      expect(subscriptionChanges).toEqual([{ subscribed: true }, { subscribed: false }]);
    });

    it('announces nothing on a tick that leaves the subscription alone', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 5000;
      engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
      engine.toggleSubscribe();
      const subscriptionChanges: unknown[] = [];
      engine.subscriptionChanged.subscribe((change) => subscriptionChanges.push(change));

      for (let i = 0; i < 20; i++) engine.tick();

      expect(subscriptionChanges).toEqual([]);
    });
  });

  describe('reconfigureMachine', () => {
    it("updates a placed machine's config, charges the cost delta, and announces a layout change so the rendered tile refreshes", () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 200;
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      engine.place({ type: 'machine', kind: 'filter' }, { x: 3, y: 1 });
      const cashAfterPlacing = engine.state().economy.cash;
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const result = engine.reconfigureMachine(
        { x: 3, y: 1 },
        { kind: 'filter', allow: ['carbon', 'iron'] },
      );

      expect(result).toEqual({ ok: true, costDelta: 0 }); // filter's cost is flat regardless of config
      expect(engine.state().economy.cash).toBe(cashAfterPlacing);
      const machine = Object.values(engine.state().machines)[0];
      expect(machine.kind).toBe('filter');
      if (machine.kind === 'filter') expect(machine.config?.allow).toEqual(['carbon', 'iron']);
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('does not announce a layout change when reconfiguring fails', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const result = engine.reconfigureMachine({ x: 5, y: 1 }, { kind: 'take', count: 3 });

      expect(result).toEqual({ ok: false, reason: 'not-a-machine' });
      expect(layoutSpy).not.toHaveBeenCalled();
    });
  });

  describe('buyObservableSlot / removeObservableSlot', () => {
    it('buys the first slot at its listed price and announces a layout change', () => {
      const engine = TestBed.inject(SimEngineService);
      const sourcePos = STAGE1_SOURCES[0].position; // Sand Dune — pure
      engine.place({ type: 'observable', kind: 'of' }, sourcePos);
      const cashAfterPlacing = engine.state().economy.cash;
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const result = engine.buyObservableSlot(sourcePos);

      expect(result).toEqual({ ok: true, cost: ofSlotCost(0) });
      expect(engine.state().economy.cash).toBe(cashAfterPlacing - ofSlotCost(0));
      const observable = Object.values(engine.state().observables)[0];
      expect(observable.slotCosts).toEqual([ofSlotCost(0)]);
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('does not announce a layout change when buying fails', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const result = engine.buyObservableSlot({ x: 0, y: 0 });

      expect(result).toEqual({ ok: false, reason: 'not-a-observable' });
      expect(layoutSpy).not.toHaveBeenCalled();
    });

    it('removes the most recent slot, refunding 70% of its price, and announces a layout change', () => {
      const engine = TestBed.inject(SimEngineService);
      const sourcePos = STAGE1_SOURCES[0].position;
      engine.place({ type: 'observable', kind: 'of' }, sourcePos);
      engine.buyObservableSlot(sourcePos);
      const cashBeforeRefund = engine.state().economy.cash;
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const result = engine.removeObservableSlot(sourcePos);

      expect(result).toEqual({ ok: true, refund: ofSlotCost(0) * SLOT_REFUND_RATE });
      expect(engine.state().economy.cash).toBeCloseTo(
        cashBeforeRefund + ofSlotCost(0) * SLOT_REFUND_RATE,
        10,
      );
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('does not announce a layout change when removing fails', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const result = engine.removeObservableSlot({ x: 0, y: 0 });

      expect(result).toEqual({ ok: false, reason: 'not-a-observable' });
      expect(layoutSpy).not.toHaveBeenCalled();
    });
  });

  describe('addSubscriberFunction', () => {
    it('appends the function and announces a layout change', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const added = engine.addSubscriberFunction('next', 'sellSand');

      expect(added).toBe(true);
      expect(engine.state().subscriber?.functions.next).toEqual(['sellSand']);
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('does not announce a layout change when refused (column not revealed)', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      expect(engine.addSubscriberFunction('error', 'sellSand')).toBe(false);
      expect(layoutSpy).not.toHaveBeenCalled();
    });

    it('is undoable, like every other grid edit', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });

      engine.addSubscriberFunction('next', 'sellSand');
      expect(engine.state().subscriber?.functions.next).toEqual(['sellSand']);

      engine.undo();
      expect(engine.state().subscriber?.functions.next).toEqual([]);
    });
  });

  describe('growSubscription', () => {
    it('reveals the column, grows the base rect east, commits east, and announces a layout change', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 }); // entry conveyor points east; west is the blocked edge
      const startMaxX = engine.state().base?.max.x;
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const grown = engine.growSubscription('east', 1);

      expect(grown).toBe(true);
      expect(engine.state().subscriber?.revealedColumns).toEqual(['next', 'error']);
      expect(engine.state().base?.max.x).toBe((startMaxX ?? 0) + 1);
      expect(engine.state().subscriber?.committedDirection).toBe('east');
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('grows the base rect south, revealing a column the transposed way, and commits south', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });
      const startMaxY = engine.state().base?.max.y;
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const grown = engine.growSubscription('south', 1);

      expect(grown).toBe(true);
      expect(engine.state().base?.max.y).toBe((startMaxY ?? 0) + 1);
      expect(engine.state().subscriber?.revealedColumns).toEqual(['next', 'error']);
      expect(engine.state().subscriber?.committedDirection).toBe('south');
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('grows the base rect north as well', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });
      const startMinY = engine.state().base?.min.y;

      const grown = engine.growSubscription('north', -1);

      expect(grown).toBe(true);
      expect(engine.state().base?.min.y).toBe((startMinY ?? 0) - 1);
      expect(engine.state().subscriber?.committedDirection).toBe('north');
    });

    it('grows the base rect west once the entry conveyor points elsewhere', () => {
      const engine = TestBed.inject(SimEngineService);
      // Entry conveyor points south into the box, so west is free (not the blocked edge).
      engine.place({ type: 'conveyor', direction: 'south' }, { x: 5, y: 1 });
      engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
      const startMinX = engine.state().base?.min.x;

      const grown = engine.growSubscription('west', -1);

      expect(grown).toBe(true);
      expect(engine.state().base?.min.x).toBe((startMinX ?? 0) - 1);
      expect(engine.state().subscriber?.committedDirection).toBe('west');
    });

    it('refuses to grow toward the entry edge', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 }); // entry points east, so west is blocked

      expect(engine.growSubscription('west', -1)).toBe(false);
    });

    it('does not announce a layout change once committed to a different direction', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });
      engine.growSubscription('east', 1); // commits east
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      expect(engine.growSubscription('south', 1)).toBe(false);
      expect(layoutSpy).not.toHaveBeenCalled();
    });

    it('collapses the outermost revealed column when dragged inward, clearing the commitment', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });
      engine.growSubscription('east', 1);
      const layoutSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);

      const collapsed = engine.growSubscription('east', -1);

      expect(collapsed).toBe(true);
      expect(engine.state().subscriber?.revealedColumns).toEqual(['next']);
      expect(engine.state().subscriber?.committedDirection).toBeNull();
      expect(layoutSpy).toHaveBeenCalledTimes(1);
    });

    it('is undoable, round-tripping committedDirection like every other grid edit', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });

      engine.growSubscription('east', 1);
      expect(engine.state().subscriber?.committedDirection).toBe('east');

      engine.undo();
      expect(engine.state().subscriber?.committedDirection).toBeNull();
      expect(engine.state().subscriber?.revealedColumns).toEqual(['next']);
    });
  });

  describe('subscriberDestroyCorner / isSubscriptionEmpty', () => {
    it('returns null before a Subscriber is placed', () => {
      const engine = TestBed.inject(SimEngineService);

      expect(engine.subscriberDestroyCorner()).toBeNull();
    });

    it('resolves the corner opposite the pipe entry once placed', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 }); // entry conveyor points east into the box

      expect(engine.subscriberDestroyCorner()).toEqual({
        pos: { x: 5, y: 2 },
        xSide: 'max',
        ySide: 'min',
      });
    });

    it('reports empty before any function is added, and non-empty after', () => {
      const engine = TestBed.inject(SimEngineService);
      placeSubscriberAt(engine, { x: 5, y: 2 });

      expect(engine.isSubscriptionEmpty()).toBe(true);

      engine.addSubscriberFunction('next', 'sellSand');

      expect(engine.isSubscriptionEmpty()).toBe(false);
    });

    it('reports empty when no Subscriber is placed at all', () => {
      const engine = TestBed.inject(SimEngineService);

      expect(engine.isSubscriptionEmpty()).toBe(true);
    });
  });

  describe('undo/redo', () => {
    it('starts with nothing to undo or redo', () => {
      const engine = TestBed.inject(SimEngineService);

      expect(engine.canUndo()).toBe(false);
      expect(engine.canRedo()).toBe(false);
    });

    it('undoes a placement, restoring the grid and the refunded cash', () => {
      const engine = TestBed.inject(SimEngineService);
      const cashBefore = engine.state().economy.cash;

      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      expect(engine.canUndo()).toBe(true);

      engine.undo();

      expect(Object.keys(engine.state().conveyors)).toHaveLength(0);
      expect(engine.state().economy.cash).toBe(cashBefore);
      expect(engine.canUndo()).toBe(false);
      expect(engine.canRedo()).toBe(true);
    });

    it('redoes an undone placement', () => {
      const engine = TestBed.inject(SimEngineService);

      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      engine.undo();
      engine.redo();

      expect(Object.keys(engine.state().conveyors)).toHaveLength(1);
      expect(engine.canRedo()).toBe(false);
      expect(engine.canUndo()).toBe(true);
    });

    it('drops the redo stack once a fresh action is taken after an undo', () => {
      const engine = TestBed.inject(SimEngineService);

      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      engine.undo();
      engine.place(CONVEYOR_EAST, { x: 5, y: 1 });

      expect(engine.canRedo()).toBe(false);
      engine.redo(); // no-op: the redo stack was cleared by the fresh placement above
      const [conveyor] = Object.values(engine.state().conveyors);
      expect(conveyor.position).toEqual({ x: 5, y: 1 });
    });

    it('does not push undo history for a failed action', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 0;

      const result = engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      expect(result.ok).toBe(false);
      expect(engine.canUndo()).toBe(false);
    });

    it('caps history at 10 actions, so undoing past the cap is a no-op', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      const positions = [
        ...Array.from({ length: 9 }, (_, x) => ({ x, y: 0 })),
        { x: 0, y: 4 },
        { x: 1, y: 4 },
      ];

      for (const pos of positions) engine.place(CONVEYOR_EAST, pos);

      for (let i = 0; i < 10; i++) engine.undo();

      // The very first placement (x: 0) falls outside the 10-deep history and survives.
      const [conveyor] = Object.values(engine.state().conveyors);
      expect(conveyor.position).toEqual({ x: 0, y: 0 });
      expect(engine.canUndo()).toBe(false);
    });

    it('fires historyRestored (not the packet events stream) on undo/redo', () => {
      const engine = TestBed.inject(SimEngineService);
      const restored = vi.fn();
      engine.historyRestored.subscribe(restored);

      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      engine.undo();
      expect(restored).toHaveBeenCalledTimes(1);

      engine.redo();
      expect(restored).toHaveBeenCalledTimes(2);
    });

    it('undoing a subscribe toggle restores the previous subscription state', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);

      engine.toggleSubscribe();
      expect(engine.state().subscribed).toBe(true);

      engine.undo();

      expect(engine.state().subscribed).toBe(false);
    });

    it('discards every in-flight packet and announces its despawn when unsubscribing', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      const conveyor = Object.values(engine.state().conveyors).find(
        (c) => c.position.x === 3 && c.position.y === 1,
      )!;
      const packetId = engine.state().nextPacketId++;
      engine.state().packets[packetId] = { id: packetId, material: 'carbon', bornTick: 0 };
      conveyor.slot = packetId;
      engine.toggleSubscribe(); // subscribe

      const emitted: unknown[] = [];
      engine.events.subscribe((events) => emitted.push(events));
      engine.toggleSubscribe(); // unsubscribe — should sweep the pipe clean

      expect(engine.state().packets[packetId]).toBeUndefined();
      expect(conveyor.slot).toBeNull();
      expect(emitted).toEqual([[{ type: 'packetDespawned', packetId }]]);
    });
  });

  describe('resetGame', () => {
    it('restores the starting cash and clears every player building', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      engine.resetGame();

      expect(engine.state().economy.cash).toBe(START_CASH);
      expect(Object.keys(engine.state().conveyors)).toHaveLength(0);
    });

    it('clears the undo/redo history', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      engine.resetGame();

      expect(engine.canUndo()).toBe(false);
      expect(engine.canRedo()).toBe(false);
    });

    it('announces the reset as both a layout change and a history restore', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      const restoredSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);
      engine.historyRestored.subscribe(restoredSpy);

      engine.resetGame();

      expect(layoutSpy).toHaveBeenCalledTimes(1);
      expect(restoredSpy).toHaveBeenCalledTimes(1);
    });

    it('persists the reset so a reload does not resurrect the previous game', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      engine.resetGame();

      const raw = localStorage.getItem(SAVE_KEY);
      expect(raw).not.toBeNull();
      const saved = JSON.parse(raw as string);
      expect(Object.keys(saved.state.conveyors)).toHaveLength(0);
    });
  });

  describe('peakCash', () => {
    it('rises to match cash as it grows', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 500;

      engine.tick();

      expect(engine.state().economy.peakCash).toBe(500);
    });

    it('stays at its high point after cash drops back down', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 500;
      engine.tick();

      engine.state().economy.cash = 10;
      engine.tick();

      expect(engine.state().economy.peakCash).toBe(500);
    });

    it('goes back to the starting cash on resetGame', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 500;
      engine.tick();

      engine.resetGame();

      expect(engine.state().economy.peakCash).toBe(START_CASH);
    });
  });

  describe('world expansions', () => {
    it('starts on the small map with a single source', () => {
      const engine = TestBed.inject(SimEngineService);

      expect(engine.state().grid).toEqual(STAGE1_GRID);
      expect(engine.state().sources).toHaveLength(1);
      expect(engine.state().appliedExpansions).toEqual([]);
    });

    it('grows the map and reveals the iron source once the gate opens', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().flags.everPlacedTake = true;

      engine.tick();

      expect(engine.state().appliedExpansions).toContain(IRON_RIDGE_EXPANSION_ID);
      expect(engine.state().grid.width).toBeGreaterThan(STAGE1_GRID.width);
      expect(engine.state().sources).toHaveLength(2);
    });

    it('announces the new ground so the renderer refits the viewport', () => {
      const engine = TestBed.inject(SimEngineService);
      const seen = vi.fn();
      engine.layoutChanged.subscribe(seen);
      engine.state().flags.everPlacedTake = true;

      engine.tick();

      expect(seen).toHaveBeenCalled();
    });

    it('does not keep re-adding the source on every later tick', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().flags.everPlacedTake = true;
      engine.tick();

      engine.tick();
      engine.tick();

      expect(engine.state().sources).toHaveLength(2);
      expect(engine.state().appliedExpansions).toEqual([IRON_RIDGE_EXPANSION_ID]);
    });

    it('leaves the map alone while no gate branch is satisfied', () => {
      const engine = TestBed.inject(SimEngineService);

      engine.tick();

      expect(engine.state().grid).toEqual(STAGE1_GRID);
      expect(engine.state().sources).toHaveLength(1);
    });
  });

  describe('sandbox', () => {
    const sandboxState = () => {
      const state = createStage1State();
      state.economy.cash = 4242;
      return state;
    };

    it('is off to begin with', () => {
      const engine = TestBed.inject(SimEngineService);

      expect(engine.sandboxed()).toBe(false);
    });

    it('swaps the live state for the one the factory builds', () => {
      const engine = TestBed.inject(SimEngineService);

      engine.enterSandbox(sandboxState);

      expect(engine.sandboxed()).toBe(true);
      expect(engine.state().economy.cash).toBe(4242);
    });

    it('gives the real game back untouched on exit', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });
      const cashBefore = engine.state().economy.cash;

      engine.enterSandbox(sandboxState);
      engine.place(CONVEYOR_EAST, { x: 4, y: 3 });
      engine.exitSandbox();

      expect(engine.sandboxed()).toBe(false);
      expect(engine.state().economy.cash).toBe(cashBefore);
      expect(Object.keys(engine.state().conveyors)).toHaveLength(1);
    });

    it('leaves the autosave holding the real game while sandboxed', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      engine.enterSandbox(sandboxState);
      engine.place(CONVEYOR_EAST, { x: 4, y: 3 });

      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) as string);
      expect(saved.state.economy.cash).not.toBe(4242);
      expect(Object.keys(saved.state.conveyors)).toHaveLength(1);
    });

    it('keeps undo history separate on each side of the sandbox', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      engine.enterSandbox(sandboxState);
      expect(engine.canUndo()).toBe(false);

      engine.place(CONVEYOR_EAST, { x: 4, y: 3 });
      expect(engine.canUndo()).toBe(true);

      engine.exitSandbox();
      expect(engine.canUndo()).toBe(true);
      engine.undo();
      expect(Object.keys(engine.state().conveyors)).toHaveLength(0);
    });

    it('resets back into a fresh sandbox rather than the real starting layout', () => {
      const engine = TestBed.inject(SimEngineService);

      engine.enterSandbox(sandboxState);
      engine.place(CONVEYOR_EAST, { x: 4, y: 3 });
      engine.resetGame();

      expect(engine.state().economy.cash).toBe(4242);
      expect(Object.keys(engine.state().conveyors)).toHaveLength(0);
    });

    it('never writes the sandbox over the autosave, not even on reset', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      engine.enterSandbox(sandboxState);
      engine.resetGame();

      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) as string);
      expect(Object.keys(saved.state.conveyors)).toHaveLength(1);
    });

    it('announces both entry and exit as a layout change and a history restore', () => {
      const engine = TestBed.inject(SimEngineService);
      const layoutSpy = vi.fn();
      const restoredSpy = vi.fn();
      engine.layoutChanged.subscribe(layoutSpy);
      engine.historyRestored.subscribe(restoredSpy);

      engine.enterSandbox(sandboxState);
      engine.exitSandbox();

      expect(layoutSpy).toHaveBeenCalledTimes(2);
      expect(restoredSpy).toHaveBeenCalledTimes(2);
    });

    it('persists the real game again once the sandbox is gone', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.enterSandbox(sandboxState);
      engine.exitSandbox();

      engine.place(CONVEYOR_EAST, { x: 3, y: 1 });

      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) as string);
      expect(Object.keys(saved.state.conveyors)).toHaveLength(1);
    });

    it('ignores an exit that was never entered', () => {
      const engine = TestBed.inject(SimEngineService);
      const cashBefore = engine.state().economy.cash;

      engine.exitSandbox();

      expect(engine.state().economy.cash).toBe(cashBefore);
    });
  });
});
