import { describe, expect, it } from 'vitest';
import {
  buildCost,
  buyObservableSlot,
  canPlace,
  clearAll,
  erase,
  place,
  reconfigureMachine,
  redirectConveyor,
  removeBase,
  removeObservableSlot,
  setObservablePeriod,
} from './editing';
import {
  CONVEYOR_COST,
  FILTER_COST,
  FROM_COST,
  START_CASH,
  SUBSCRIBER_COST,
  intervalPeriodCost,
} from '../content/economy';
import { CREATION_KINDS } from '../content/creation-kinds';
import { RECIPES } from '../content/recipes';
import { STAGE1_SOURCES, STAGE1_SINK_POS, createStage1State } from '../content/stage1-layout';
import { addConveyor, addPacket, addObservable, emptyState } from '../testing/state-builder';
import { makeSource } from '../content/sources';
import { reachableFromObservables } from './routing';
import { createSubscription } from './subscriber';
import type { SourceSpec } from './entities';
import type { GridRect } from './types';

/** A fresh base rect around the sink, matching the shape a placed Subscriber could grow to. */
function freshBaseRect(): GridRect {
  return {
    min: { x: STAGE1_SINK_POS.x - 1, y: STAGE1_SINK_POS.y - 1 },
    max: { x: STAGE1_SINK_POS.x + 1, y: STAGE1_SINK_POS.y + 1 },
  };
}

const CONVEYOR_EAST = { type: 'conveyor', direction: 'east' } as const;
const CONVEYOR_WEST = { type: 'conveyor', direction: 'west' } as const;
const CONVEYOR_SOUTH = { type: 'conveyor', direction: 'south' } as const;
const MAP = { type: 'machine', kind: 'map' } as const;
const ZIP = { type: 'machine', kind: 'zip' } as const;
const FILTER = { type: 'machine', kind: 'filter' } as const;
const SOURCE = { type: 'observable', kind: 'from' } as const;
const SOURCE_OF = { type: 'observable', kind: 'of' } as const;

const CENTER = { x: 3, y: 1 };
const CENTER_WEST = { x: 2, y: 1 };
const CENTER_EAST = { x: 4, y: 1 };
const CENTER_NORTH = { x: 3, y: 0 };
const CENTER_SOUTH = { x: 3, y: 2 };
const SIMPLE = { x: 2, y: 0 };
const FAR = { x: 0, y: 2 };
const EMPTY_CELL = { x: 4, y: 2 };

describe('grid editing', () => {
  describe('place', () => {
    it('places a conveyor, charges its cost, and includes it in the eval order', () => {
      const state = createStage1State();

      const result = place(state, CONVEYOR_EAST, SIMPLE);

      expect(result.ok).toBe(true);
      expect(state.economy.cash).toBe(START_CASH - CONVEYOR_COST);
      const placed = Object.values(state.conveyors)[0];
      expect(placed).toMatchObject({ position: SIMPLE, direction: 'east', slot: null });
      expect(state.evalOrder).toContainEqual({ kind: 'conveyor', id: placed.id });
    });

    it('places a machine unconfigured, charged its cheapest possible configuration', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;

      const result = place(state, MAP, CENTER);

      expect(result.ok).toBe(true);
      expect(state.economy.cash).toBe(1000 - RECIPES.makeGlass.cost);
      expect(Object.values(state.machines)[0]).toMatchObject({ kind: 'map', config: null });
    });

    it('places a filter machine configured with no allowed materials, charged upfront', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;

      const result = place(state, FILTER, CENTER);

      expect(result.ok).toBe(true);
      expect(state.economy.cash).toBe(1000 - FILTER_COST);
      expect(Object.values(state.machines)[0]).toMatchObject({ kind: 'filter', config: null });
    });

    it('sets the everPlacedFilter flag when a filter is placed, but not for other machine kinds', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;

      place(state, MAP, CENTER);
      expect(state.flags.everPlacedFilter).toBe(false);

      place(state, CONVEYOR_SOUTH, CENTER_SOUTH);
      place(state, { type: 'machine', kind: 'filter' } as const, CENTER_SOUTH);
      expect(state.flags.everPlacedFilter).toBe(true);
    });

    it('leaves everPlacedFilter set once a placed filter is later erased', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;
      place(state, { type: 'machine', kind: 'filter' } as const, CENTER);

      erase(state, CENTER);

      expect(state.flags.everPlacedFilter).toBe(true);
    });

    it('sets the everPlacedFrom flag when a from is placed, but not for other creation kinds', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      const source = STAGE1_SOURCES[0];

      place(state, SOURCE_OF, source.position);
      expect(state.flags.everPlacedFrom).toBe(false);

      erase(state, source.position);
      place(state, SOURCE, source.position);
      expect(state.flags.everPlacedFrom).toBe(true);
    });

    it('rejects placement outside the grid', () => {
      const state = createStage1State();

      expect(place(state, CONVEYOR_EAST, { x: -1, y: 0 })).toEqual({
        ok: false,
        reason: 'out-of-bounds',
      });
      expect(place(state, CONVEYOR_EAST, { x: 0, y: state.grid.height })).toEqual({
        ok: false,
        reason: 'out-of-bounds',
      });
    });

    it('rejects placement on an occupied cell', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, SIMPLE);

      expect(place(state, CONVEYOR_WEST, SIMPLE)).toEqual({
        ok: false,
        reason: 'occupied',
      });
    });

    it('rejects placing an observable anywhere that is not a source', () => {
      const state = createStage1State();
      state.economy.cash = 1000;

      expect(place(state, SOURCE, SIMPLE)).toEqual({
        ok: false,
        reason: 'not-a-source',
      });
    });

    it('rejects a conveyor on an unbuilt source tile — only an observable can go there', () => {
      const state = createStage1State();

      expect(place(state, CONVEYOR_EAST, STAGE1_SOURCES[0].position)).toEqual({
        ok: false,
        reason: 'source-reserved',
      });
    });

    it('still allows an observable on the source tile once a conveyor has been rejected there', () => {
      const state = createStage1State();
      state.economy.cash = 1000;

      expect(place(state, SOURCE, STAGE1_SOURCES[0].position)).toEqual({ ok: true });
    });

    it('rejects placement the player cannot afford, leaving cash untouched', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = buildCost(MAP) - 1;

      expect(place(state, MAP, CENTER)).toEqual({
        ok: false,
        reason: 'insufficient-cash',
      });
      expect(state.economy.cash).toBe(buildCost(MAP) - 1);
    });

    it('places an observable onto a source, taking its material and yield, with no direction of its own', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      const source = STAGE1_SOURCES[0];

      const result = place(state, SOURCE, source.position);

      expect(result.ok).toBe(true);
      expect(state.economy.cash).toBe(1000 - FROM_COST);
      const placed = Object.values(state.observables)[0];
      expect(placed).toMatchObject({
        kind: 'from',
        sequence: [],
        yields: source.yields,
      });
      expect(placed).not.toHaveProperty('direction');
    });

    it('places an of observable onto a source for free, with no arguments bought yet', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      const source = STAGE1_SOURCES[0];

      const result = place(state, SOURCE_OF, source.position);

      expect(result.ok).toBe(true);
      expect(state.economy.cash).toBe(1000);
      const placed = Object.values(state.observables)[0];
      expect(placed).toMatchObject({ kind: 'of', sequence: [] });
    });

    it('canPlace validates without mutating', () => {
      const state = createStage1State();

      expect(canPlace(state, CONVEYOR_EAST, SIMPLE)).toEqual({ ok: true });
      expect(state.economy.cash).toBe(START_CASH);
      expect(Object.keys(state.conveyors)).toHaveLength(0);
    });

    it('rejects building anywhere inside the base — the subscribe body has one entry, not interior piping', () => {
      const state = createStage1State();
      state.base = freshBaseRect();

      const interiorCell = { x: state.base.min.x, y: state.base.min.y };
      expect(place(state, CONVEYOR_EAST, interiorCell)).toEqual({
        ok: false,
        reason: 'inside-base',
      });
    });

    it('allows a conveyor just outside the base to feed it, as the single entry point', () => {
      const state = createStage1State();
      state.base = freshBaseRect();
      const entryPos = { x: state.base.min.x - 1, y: STAGE1_SINK_POS.y };

      const result = place(state, CONVEYOR_EAST, entryPos);

      expect(result.ok).toBe(true);
    });

    it('rejects a second conveyor entry once the base already has one', () => {
      const state = createStage1State();
      state.base = freshBaseRect();
      const firstEntry = { x: state.base.min.x - 1, y: STAGE1_SINK_POS.y };
      place(state, CONVEYOR_EAST, firstEntry);
      const secondEntry = { x: STAGE1_SINK_POS.x, y: state.base.max.y + 1 };

      const result = place(state, { type: 'conveyor', direction: 'north' }, secondEntry);

      expect(result).toEqual({ ok: false, reason: 'base-entry-taken' });
    });

    it('allows a conveyor next to the base that does not point into it', () => {
      const state = createStage1State();
      state.base = freshBaseRect();
      const besideBase = { x: state.base.min.x - 1, y: STAGE1_SINK_POS.y };

      const result = place(state, CONVEYOR_SOUTH, besideBase);

      expect(result.ok).toBe(true);
    });

    it('rejects a machine or observable in the one-cell buffer ring around the base — pipes only', () => {
      const state = createStage1State();
      state.base = freshBaseRect();
      state.economy.cash = 1000;
      const ringPos = { x: state.base.min.x, y: state.base.max.y + 1 };

      expect(canPlace(state, MAP, ringPos)).toEqual({
        ok: false,
        reason: 'base-buffer-restricted',
      });
    });

    it('still allows a conveyor to occupy the buffer ring', () => {
      const state = createStage1State();
      state.base = freshBaseRect();
      const ringPos = { x: state.base.min.x, y: state.base.max.y + 1 };

      expect(canPlace(state, CONVEYOR_EAST, ringPos)).toEqual({ ok: true });
    });

    it('does not restrict placement two or more cells from the base', () => {
      const state = createStage1State();
      state.base = freshBaseRect();
      state.economy.cash = 1000;
      const farPos = { x: state.base.min.x - 2, y: state.base.min.y };
      place(state, CONVEYOR_EAST, farPos);

      expect(canPlace(state, MAP, farPos)).toEqual({ ok: true });
    });
  });

  describe('placing an operator onto an existing conveyor', () => {
    it('requires an existing pipe — an operator can never be dropped onto an empty cell', () => {
      const state = createStage1State();
      state.economy.cash = 1000;

      expect(canPlace(state, MAP, CENTER)).toEqual({ ok: false, reason: 'requires-pipe' });
      expect(place(state, MAP, CENTER)).toEqual({ ok: false, reason: 'requires-pipe' });
    });

    it('slots onto the pipe for exactly its own cost — no conveyor refund, unlike before', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      const cashAfterConveyor = state.economy.cash;

      const result = place(state, MAP, CENTER);

      expect(result.ok).toBe(true);
      expect(Object.keys(state.conveyors)).toHaveLength(0);
      expect(Object.values(state.machines)[0]).toMatchObject({ position: CENTER });
      expect(state.economy.cash).toBe(cashAfterConveyor - RECIPES.makeGlass.cost);
    });

    it('stays connected through two machines slotted onto adjacent conveyors, no bridge tile left between them', () => {
      const state = emptyState();
      addObservable(state, { x: 0, y: 3 });
      addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds the first machine
      place(state, CONVEYOR_EAST, { x: 2, y: 3 }); // becomes the first machine
      place(state, CONVEYOR_EAST, { x: 3, y: 3 }); // becomes the second machine, adjacent to the first
      const after = addConveyor(state, { x: 4, y: 3 }, 'east'); // fed by the second machine's output
      state.economy.cash = 1000;

      place(state, MAP, { x: 2, y: 3 });
      const secondMachine = place(state, MAP, { x: 3, y: 3 });

      expect(secondMachine.ok).toBe(true);
      const reachable = reachableFromObservables(state);
      expect(reachable.has(Object.values(state.machines)[0].id)).toBe(true);
      expect(reachable.has(Object.values(state.machines)[1].id)).toBe(true);
      expect(reachable.has(after.id)).toBe(true);
    });

    it('replaces a conveyor that renders as a curve too — curve-vs-straight is a render detail, not a sim one', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER_WEST); // feeds CENTER from the west
      place(state, CONVEYOR_SOUTH, CENTER); // turns south here: renders as a curve tile
      const cashAfterConveyors = state.economy.cash;

      const result = place(state, MAP, CENTER);

      expect(result.ok).toBe(true);
      expect(Object.values(state.conveyors)[0].position).toEqual(CENTER_WEST);
      expect(Object.values(state.machines)[0]).toMatchObject({ position: CENTER });
      expect(state.economy.cash).toBe(cashAfterConveyors - RECIPES.makeGlass.cost);
    });

    it('despawns a packet riding the replaced conveyor and reports it as an event', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      const conveyor = Object.values(state.conveyors)[0];
      const packet = addPacket(state);
      conveyor.slot = packet.id;

      const result = place(state, MAP, CENTER);

      expect(result.ok && result.events).toEqual([
        { type: 'packetDespawned', packetId: packet.id },
      ]);
      expect(state.packets[packet.id]).toBeUndefined();
    });

    it('auto-unsubscribes when an operator is slotted onto a pipe carrying an active subscription', () => {
      const state = emptyState();
      addObservable(state, { x: 0, y: 3 });
      addConveyor(state, { x: 1, y: 3 }, 'east');
      state.economy.cash = 1000;
      expect(state.subscribed).toBe(true);

      const result = place(state, MAP, { x: 1, y: 3 });

      expect(result.ok).toBe(true);
      expect(state.subscribed).toBe(false);
    });

    it('leaves an active subscription alone when the pipe is not on a powered path', () => {
      const state = emptyState();
      addConveyor(state, { x: 1, y: 3 }, 'east'); // no observable feeding it
      state.economy.cash = 1000;
      expect(state.subscribed).toBe(true);

      const result = place(state, MAP, { x: 1, y: 3 });

      expect(result.ok).toBe(true);
      expect(state.subscribed).toBe(true);
    });

    it('discards every in-flight packet, not just the replaced conveyor, when auto-unsubscribing', () => {
      const state = emptyState();
      const observable = addObservable(state, { x: 0, y: 3 });
      const conveyor = addConveyor(state, { x: 1, y: 3 }, 'east');
      const packetOnConveyor = addPacket(state);
      conveyor.slot = packetOnConveyor.id;
      const packetOnObservable = addPacket(state);
      observable.output.queue.push(packetOnObservable.id);
      state.economy.cash = 1000;

      const result = place(state, MAP, { x: 1, y: 3 });

      expect(result.ok && result.events).toContainEqual({
        type: 'packetDespawned',
        packetId: packetOnConveyor.id,
      });
      expect(result.ok && result.events).toContainEqual({
        type: 'packetDespawned',
        packetId: packetOnObservable.id,
      });
      expect(state.packets[packetOnConveyor.id]).toBeUndefined();
      expect(state.packets[packetOnObservable.id]).toBeUndefined();
    });

    it('does not auto-unsubscribe when there is no active subscription to begin with', () => {
      const state = emptyState();
      state.subscribed = false;
      addObservable(state, { x: 0, y: 3 });
      addConveyor(state, { x: 1, y: 3 }, 'east');
      state.economy.cash = 1000;

      const result = place(state, MAP, { x: 1, y: 3 });

      expect(result.ok).toBe(true);
      expect(state.subscribed).toBe(false);
    });

    it('still blocks placement on a machine, observable, or sink (an operator can only ever slot onto a conveyor)', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, MAP, CENTER);
      place(state, SOURCE, STAGE1_SOURCES[0].position);

      expect(place(state, MAP, CENTER)).toEqual({ ok: false, reason: 'occupied' });
      expect(place(state, MAP, STAGE1_SOURCES[0].position)).toEqual({
        ok: false,
        reason: 'occupied',
      });
    });

    it('does not replace a conveyor when placing a conveyor or an observable', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, SIMPLE);

      expect(place(state, CONVEYOR_WEST, SIMPLE)).toEqual({
        ok: false,
        reason: 'occupied',
      });
      expect(place(state, SOURCE, SIMPLE)).toEqual({
        ok: false,
        reason: 'occupied',
      });
    });
  });

  describe('machine port limits (one incoming, one outgoing)', () => {
    it('allows a machine with exactly one incoming and one outgoing neighbor', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, CONVEYOR_EAST, CENTER_WEST); // feeds into CENTER
      place(state, CONVEYOR_EAST, CENTER_EAST); // merely touches CENTER, receives its output

      expect(place(state, MAP, CENTER)).toEqual({ ok: true });
    });

    it('rejects a conveyor that would give an existing machine a second incoming neighbor', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, MAP, CENTER);
      place(state, CONVEYOR_EAST, CENTER_WEST); // first incoming neighbor, from the west

      expect(place(state, CONVEYOR_SOUTH, CENTER_NORTH)).toEqual({
        ok: false,
        reason: 'machine-port-taken',
      });
    });

    it('rejects a conveyor that would give an existing machine a second outgoing neighbor', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, MAP, CENTER);
      place(state, CONVEYOR_EAST, CENTER_EAST); // first outgoing neighbor, to the east

      expect(place(state, CONVEYOR_SOUTH, CENTER_SOUTH)).toEqual({
        ok: false,
        reason: 'machine-port-taken',
      });
    });

    it('lets a join take a second feeding neighbor, which every other machine refuses', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, ZIP, CENTER);
      place(state, CONVEYOR_EAST, CENTER_WEST); // first stream, from the west

      expect(place(state, CONVEYOR_SOUTH, CENTER_NORTH)).toEqual({ ok: true });
    });

    it('rejects a third stream into a join, which only has two input ports', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, ZIP, CENTER);
      place(state, CONVEYOR_EAST, CENTER_WEST);
      place(state, CONVEYOR_SOUTH, CENTER_NORTH);

      expect(place(state, CONVEYOR_WEST, CENTER_EAST)).toEqual({
        ok: false,
        reason: 'machine-port-taken',
      });
    });

    it('lets a join be dropped onto a pipe that already has two feeders', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, CONVEYOR_EAST, CENTER_WEST);
      place(state, CONVEYOR_SOUTH, CENTER_NORTH);

      expect(place(state, ZIP, CENTER)).toEqual({ ok: true });
    });

    it('rejects placing a machine into a spot already surrounded by two feeding neighbors', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, CONVEYOR_EAST, CENTER_WEST); // would feed CENTER from the west
      place(state, CONVEYOR_SOUTH, CENTER_NORTH); // would feed CENTER from the north

      expect(place(state, MAP, CENTER)).toEqual({
        ok: false,
        reason: 'machine-port-taken',
      });
    });

    it('rejects placing a machine into a spot already surrounded by two non-feeding neighbors', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, CONVEYOR_EAST, CENTER_EAST); // touches CENTER from the east, doesn't feed it
      place(state, CONVEYOR_SOUTH, CENTER_SOUTH); // touches CENTER from the south, doesn't feed it

      expect(place(state, MAP, CENTER)).toEqual({
        ok: false,
        reason: 'machine-port-taken',
      });
    });

    it('rejects a conveyor that would give an existing observable a second outgoing neighbor', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      const { x, y } = STAGE1_SOURCES[0].position;
      place(state, SOURCE, { x, y });
      place(state, CONVEYOR_EAST, { x: x + 1, y }); // first outgoing neighbor, to the east

      expect(place(state, CONVEYOR_SOUTH, { x, y: y + 1 })).toEqual({
        ok: false,
        reason: 'machine-port-taken',
      });
    });

    it('rejects placing an observable into a spot already surrounded by two non-feeding neighbors', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      const { x, y } = STAGE1_SOURCES[0].position;
      place(state, CONVEYOR_EAST, { x: x + 1, y }); // touches the source from the east, doesn't feed it
      place(state, CONVEYOR_SOUTH, { x, y: y + 1 }); // touches the source from the south, doesn't feed it

      expect(place(state, SOURCE, { x, y })).toEqual({
        ok: false,
        reason: 'machine-port-taken',
      });
    });

    it('lets an unrelated conveyor placement elsewhere succeed even with a fully-connected machine nearby', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, CONVEYOR_EAST, CENTER_WEST);
      place(state, CONVEYOR_EAST, CENTER_EAST);
      place(state, MAP, CENTER);

      expect(place(state, CONVEYOR_WEST, FAR)).toEqual({ ok: true });
    });
  });

  describe('reconfigureMachine', () => {
    it('costs nothing extra to configure with the cheapest recipe — already paid for at placement', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;
      place(state, MAP, CENTER); // charged RECIPES.makeGlass.cost, the cheapest, but left unconfigured
      const cashBefore = state.economy.cash;

      const result = reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeGlass' });

      expect(result).toEqual({ ok: true, costDelta: 0 });
      expect(state.economy.cash).toBe(cashBefore);
      expect(Object.values(state.machines)[0]).toMatchObject({
        config: { recipeId: 'makeGlass' },
      });
    });

    it('charges the extra delta above the pre-paid cost when the first configure choice is pricier', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;
      place(state, MAP, CENTER); // charged RECIPES.makeGlass.cost, the cheapest, but left unconfigured
      const cashBefore = state.economy.cash;

      const result = reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeSilicon' });

      const delta = RECIPES.makeSilicon.cost - RECIPES.makeGlass.cost;
      expect(result).toEqual({ ok: true, costDelta: delta });
      expect(state.economy.cash).toBe(cashBefore - delta);
    });

    it('refunds the difference as cash when downgrading to a cheaper recipe', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;
      place(state, MAP, CENTER); // unconfigured
      reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeGlass' }); // initial configure
      reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeSilicon' });
      const cashBefore = state.economy.cash;

      const result = reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeGlass' });

      expect(result).toEqual({
        ok: true,
        costDelta: RECIPES.makeGlass.cost - RECIPES.makeSilicon.cost,
      });
      expect(state.economy.cash).toBe(
        cashBefore + (RECIPES.makeSilicon.cost - RECIPES.makeGlass.cost),
      );
    });

    it('refunds down to the cheapest available configuration', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;
      place(state, { type: 'machine', kind: 'take' }, CENTER); // unconfigured
      reconfigureMachine(state, CENTER, { kind: 'take', count: 1 }); // initial configure
      reconfigureMachine(state, CENTER, { kind: 'take', count: 9 });
      const cashBefore = state.economy.cash;

      const result = reconfigureMachine(state, CENTER, { kind: 'take', count: 1 });

      expect(result.ok).toBe(true);
      expect(state.economy.cash).toBeGreaterThan(cashBefore);
    });

    it('still refunds a downgrade when cash is at zero', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER);
      state.economy.cash = 1000;
      place(state, MAP, CENTER); // unconfigured
      reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeGlass' }); // initial configure
      reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeSilicon' });
      state.economy.cash = 0;

      const result = reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeGlass' });

      expect(result).toEqual({
        ok: true,
        costDelta: RECIPES.makeGlass.cost - RECIPES.makeSilicon.cost,
      });
      expect(state.economy.cash).toBe(RECIPES.makeSilicon.cost - RECIPES.makeGlass.cost);
    });
  });

  describe('erase', () => {
    it('removes a placed conveyor and refunds its full cost', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, SIMPLE);

      const result = erase(state, SIMPLE);

      expect(result).toMatchObject({ ok: true, refund: CONVEYOR_COST });
      expect(Object.keys(state.conveyors)).toHaveLength(0);
      expect(state.economy.cash).toBe(START_CASH);
    });

    it('despawns any packet riding the erased conveyor', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, SIMPLE);
      const conveyor = Object.values(state.conveyors)[0];
      const packet = addPacket(state);
      conveyor.slot = packet.id;

      const result = erase(state, SIMPLE);

      expect(result.ok && result.events).toEqual([
        { type: 'packetDespawned', packetId: packet.id },
      ]);
      expect(state.packets[packet.id]).toBeUndefined();
    });

    it('refuses to erase the sink, the one remaining map anchor', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, { x: STAGE1_SINK_POS.x - 1, y: STAGE1_SINK_POS.y });
      place(state, { type: 'subscriber' }, STAGE1_SINK_POS);

      expect(erase(state, STAGE1_SINK_POS)).toEqual({ ok: false, reason: 'protected' });
    });

    it('erases a player-built observable for a full refund, unlike the protected sink', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      const sourcePos = STAGE1_SOURCES[0].position;
      place(state, SOURCE, sourcePos);
      const cashAfterBuilding = state.economy.cash;

      const result = erase(state, sourcePos);

      expect(result).toMatchObject({ ok: true, refund: FROM_COST });
      expect(Object.keys(state.observables)).toHaveLength(0);
      expect(state.economy.cash).toBe(cashAfterBuilding + FROM_COST);
    });

    it('reports empty cells as nothing to erase', () => {
      const state = createStage1State();

      expect(erase(state, EMPTY_CELL)).toEqual({ ok: false, reason: 'empty' });
    });

    it('restores the underlying pipe, in its original direction, once the operator sitting on it is erased', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_SOUTH, CENTER);
      place(state, MAP, CENTER);
      reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeGlass' });
      const cashAfterMap = state.economy.cash;

      const result = erase(state, CENTER);

      expect(result).toMatchObject({ ok: true, refund: RECIPES.makeGlass.cost });
      expect(state.economy.cash).toBe(cashAfterMap + RECIPES.makeGlass.cost);
      expect(Object.keys(state.machines)).toHaveLength(0);
      expect(Object.values(state.conveyors)[0]).toMatchObject({
        position: CENTER,
        direction: 'south',
        slot: null,
      });
    });
  });

  describe('clearAll', () => {
    it('erases every conveyor and machine, refunding each — including the pipe an operator was slotted onto', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER_WEST);
      place(state, CONVEYOR_EAST, CENTER);
      place(state, MAP, CENTER);
      reconfigureMachine(state, CENTER, { kind: 'map', recipeId: 'makeGlass' });
      place(state, CONVEYOR_EAST, { x: STAGE1_SINK_POS.x - 1, y: STAGE1_SINK_POS.y });
      place(state, { type: 'subscriber' }, STAGE1_SINK_POS);
      const cashAfterBuilding = state.economy.cash;

      const result = clearAll(state);

      expect(result.refund).toBe(CONVEYOR_COST * 3 + RECIPES.makeGlass.cost);
      expect(state.economy.cash).toBe(cashAfterBuilding + result.refund);
      expect(Object.keys(state.conveyors)).toHaveLength(0);
      expect(Object.keys(state.machines)).toHaveLength(0);
      expect(Object.keys(state.observables)).toHaveLength(0);
      expect(Object.keys(state.sinks)).toHaveLength(1);
    });

    it('despawns packets riding cleared conveyors', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, SIMPLE);
      const conveyor = Object.values(state.conveyors)[0];
      const packet = addPacket(state);
      conveyor.slot = packet.id;

      const result = clearAll(state);

      expect(result.events).toContainEqual({ type: 'packetDespawned', packetId: packet.id });
    });

    it('is a no-op on an already-empty board', () => {
      const state = createStage1State();

      expect(clearAll(state)).toEqual({ refund: 0, events: [] });
    });

    it('computes eval order once when clearing multiple entities', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, { x: 0, y: 0 });
      place(state, CONVEYOR_EAST, { x: 1, y: 0 });
      place(state, CONVEYOR_EAST, { x: 2, y: 0 });
      place(state, CONVEYOR_EAST, { x: 3, y: 0 });
      place(state, CONVEYOR_EAST, { x: 4, y: 0 });
      place(
        state,
        { type: 'conveyor', direction: 'east' },
        { x: STAGE1_SINK_POS.x - 1, y: STAGE1_SINK_POS.y },
      );
      place(state, { type: 'subscriber' }, STAGE1_SINK_POS);

      clearAll(state);

      expect(Object.keys(state.conveyors)).toHaveLength(0);
      expect(Object.keys(state.machines)).toHaveLength(0);
      expect(Object.keys(state.sinks)).toHaveLength(1);
      expect(state.evalOrder).toContainEqual({ kind: 'sink', id: expect.any(Number) });
    });
  });

  describe('redirectConveyor', () => {
    it("changes an existing conveyor's direction in place, at no cost", () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, SIMPLE);
      const cashBefore = state.economy.cash;

      const changed = redirectConveyor(state, SIMPLE, 'south');

      expect(changed).toBe(true);
      expect(Object.values(state.conveyors)[0].direction).toBe('south');
      expect(state.economy.cash).toBe(cashBefore);
    });

    it('updates the eval order to reflect the new direction', () => {
      const state = createStage1State();
      place(state, CONVEYOR_EAST, CENTER_NORTH);
      place(state, CONVEYOR_SOUTH, CENTER);
      const conveyor = Object.values(state.conveyors)[0];

      redirectConveyor(state, CENTER_NORTH, 'south'); // now feeds CENTER instead

      const southConveyor = Object.values(state.conveyors)[1];
      const conveyorIndex = state.evalOrder.findIndex(
        (e) => e.kind === 'conveyor' && e.id === conveyor.id,
      );
      const southIndex = state.evalOrder.findIndex(
        (e) => e.kind === 'conveyor' && e.id === southConveyor.id,
      );
      expect(conveyorIndex).toBeGreaterThan(southIndex); // downstream-first order
    });

    it('does nothing to an empty cell or a non-conveyor entity', () => {
      const state = createStage1State();

      expect(redirectConveyor(state, EMPTY_CELL, 'south')).toBe(false);
      expect(redirectConveyor(state, STAGE1_SINK_POS, 'south')).toBe(false);
    });

    it('refuses a redirect that would give an existing machine a second outgoing neighbor', () => {
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, CONVEYOR_EAST, CENTER);
      place(state, MAP, CENTER);
      place(state, CONVEYOR_EAST, CENTER_EAST); // first outgoing neighbor, to the east
      const feeder = { type: 'conveyor', direction: 'north' } as const;
      place(state, feeder, CENTER_SOUTH); // legal: points at the machine, feeding it

      // Redirecting it away turns it from "feeding" into a second, merely-touching receiver.
      const changed = redirectConveyor(state, CENTER_SOUTH, 'south');

      expect(changed).toBe(false);
      expect(Object.values(state.conveyors)[1].direction).toBe('north');
    });

    it('refuses a redirect that would create a second base entry', () => {
      const state = createStage1State();
      state.base = freshBaseRect();
      const firstEntry = { x: state.base.min.x - 1, y: STAGE1_SINK_POS.y };
      place(state, CONVEYOR_EAST, firstEntry); // the base's one entry
      const other = { x: STAGE1_SINK_POS.x, y: state.base.max.y + 1 };
      place(state, { type: 'conveyor', direction: 'south' }, other); // pointed away from the base

      const changed = redirectConveyor(state, other, 'north'); // now points at the base

      expect(changed).toBe(false);
      expect(Object.values(state.conveyors)[1].direction).toBe('south'); // unchanged
    });
  });
});

describe('buyObservableSlot / removeObservableSlot', () => {
  const PURE_MINE: SourceSpec = makeSource({ x: 1, y: 0 }, [{ material: 'sand', weight: 1 }]);
  const MIXED_MINE: SourceSpec = makeSource({ x: 3, y: 0 }, [
    { material: 'iron', weight: 4 },
    { material: 'slag', weight: 1 },
  ]);
  const OTHER_MINE: SourceSpec = makeSource({ x: 5, y: 0 }, [{ material: 'carbon', weight: 1 }]);

  function slotState(): ReturnType<typeof emptyState> {
    const state = emptyState(8, 4, 75);
    state.base = null;
    state.subscriber = null;
    state.subscribed = false;
    state.sources = [PURE_MINE, MIXED_MINE, OTHER_MINE];
    return state;
  }

  it('charges the first slot at $2 and leaves its material undrawn', () => {
    const state = slotState();
    place(state, SOURCE_OF, PURE_MINE.position);
    const cashBefore = state.economy.cash;

    const result = buyObservableSlot(state, PURE_MINE.position);

    expect(result).toEqual({ ok: true, cost: 2 });
    expect(state.economy.cash).toBe(cashBefore - 2);
    const observable = Object.values(state.observables)[0];
    expect(observable.sequence).toEqual([]);
    expect(observable.slotCosts).toEqual([2]);
  });

  it('doubles the price for each subsequent slot', () => {
    const state = slotState();
    place(state, SOURCE_OF, PURE_MINE.position);

    buyObservableSlot(state, PURE_MINE.position);
    const second = buyObservableSlot(state, PURE_MINE.position);
    const third = buyObservableSlot(state, PURE_MINE.position);

    expect(second).toMatchObject({ ok: true, cost: 4 });
    expect(third).toMatchObject({ ok: true, cost: 8 });
  });

  it('carries the source odds onto the observable instead of resolving a slot', () => {
    const state = slotState();
    place(state, SOURCE_OF, MIXED_MINE.position);

    buyObservableSlot(state, MIXED_MINE.position);
    buyObservableSlot(state, MIXED_MINE.position);

    const observable = Object.values(state.observables)[0];
    expect(observable.sequence).toEqual([]);
    expect(observable.slotCosts).toEqual([2, 4]);
    expect(observable.yields).toEqual(MIXED_MINE.yields);
  });

  it('refuses to buy without enough cash, leaving the observable untouched', () => {
    const state = slotState();
    place(state, SOURCE_OF, PURE_MINE.position);
    state.economy.cash = 1;

    const result = buyObservableSlot(state, PURE_MINE.position);

    expect(result).toEqual({ ok: false, reason: 'insufficient-cash' });
    expect(Object.values(state.observables)[0].slotCosts).toEqual([]);
  });

  it('refuses on a non-observable cell or a from observable', () => {
    const state = slotState();
    state.economy.cash = 1000;
    place(state, SOURCE, OTHER_MINE.position);

    expect(buyObservableSlot(state, { x: 0, y: 0 })).toEqual({
      ok: false,
      reason: 'not-a-observable',
    });
    expect(buyObservableSlot(state, OTHER_MINE.position)).toEqual({
      ok: false,
      reason: 'kind-mismatch',
    });
  });

  it('removes only the most recent slot, refunding 70% of what it cost', () => {
    const state = slotState();
    place(state, SOURCE_OF, PURE_MINE.position);
    buyObservableSlot(state, PURE_MINE.position); // $2
    buyObservableSlot(state, PURE_MINE.position); // $4
    const cashBeforeRefund = state.economy.cash;

    const result = removeObservableSlot(state, PURE_MINE.position);

    expect(result).toEqual({ ok: true, refund: 4 * 0.7 });
    expect(state.economy.cash).toBeCloseTo(cashBeforeRefund + 4 * 0.7, 10);
    const observable = Object.values(state.observables)[0];
    expect(observable.slotCosts).toEqual([2]);
  });

  it('keeps what a removed slot already emitted, so the drawn history stays honest', () => {
    const state = slotState();
    place(state, SOURCE_OF, PURE_MINE.position);
    const observable = Object.values(state.observables)[0];
    buyObservableSlot(state, PURE_MINE.position);
    buyObservableSlot(state, PURE_MINE.position);
    observable.sequence.push('sand');
    observable.cursor = 1;

    removeObservableSlot(state, PURE_MINE.position);

    expect(observable.sequence).toEqual(['sand']);
    expect(observable.slotCosts).toEqual([2]);
  });

  it('refuses to remove once every bought slot has already been emitted', () => {
    const state = slotState();
    place(state, SOURCE_OF, PURE_MINE.position);
    const observable = Object.values(state.observables)[0];
    buyObservableSlot(state, PURE_MINE.position);
    observable.cursor = observable.slotCosts.length;

    expect(removeObservableSlot(state, PURE_MINE.position)).toEqual({
      ok: false,
      reason: 'nothing-to-remove',
    });
  });

  it('refuses to remove on a non-observable cell or a from observable', () => {
    const state = slotState();
    state.economy.cash = 1000;
    place(state, SOURCE, OTHER_MINE.position);

    expect(removeObservableSlot(state, { x: 0, y: 0 })).toEqual({
      ok: false,
      reason: 'not-a-observable',
    });
    expect(removeObservableSlot(state, OTHER_MINE.position)).toEqual({
      ok: false,
      reason: 'kind-mismatch',
    });
  });
});

describe('setObservablePeriod', () => {
  const SOURCE_INTERVAL = { type: 'observable', kind: 'interval' } as const;
  const PERIODS = CREATION_KINDS.interval.availablePeriodTicks!;

  function intervalState(): ReturnType<typeof emptyState> {
    const state = emptyState(8, 4, 5000);
    state.base = null;
    state.subscriber = null;
    state.subscribed = false;
    state.sources = [makeSource({ x: 1, y: 0 }, [{ material: 'sand', weight: 1 }])];
    return state;
  }

  const POS = { x: 1, y: 0 };

  it('places an interval unconfigured, drawing its odds from the source underneath', () => {
    const state = intervalState();

    place(state, SOURCE_INTERVAL, POS);

    expect(Object.values(state.observables)[0]).toMatchObject({
      kind: 'interval',
      periodTicks: null,
      sequence: [],
      yields: [{ material: 'sand', weight: 1 }],
    });
  });

  it('charges the full period price on the first pick', () => {
    const state = intervalState();
    place(state, SOURCE_INTERVAL, POS);
    const cashBefore = state.economy.cash;

    const result = setObservablePeriod(state, POS, PERIODS[0]);

    expect(result).toEqual({ ok: true, costDelta: intervalPeriodCost(PERIODS[0]) });
    expect(state.economy.cash).toBe(cashBefore - intervalPeriodCost(PERIODS[0]));
    expect(Object.values(state.observables)[0].periodTicks).toBe(PERIODS[0]);
  });

  it('refunds the difference when the player drops back to a slower period', () => {
    const fast = Math.min(...PERIODS);
    const slow = Math.max(...PERIODS);
    const state = intervalState();
    place(state, SOURCE_INTERVAL, POS);
    setObservablePeriod(state, POS, fast);
    const cashBefore = state.economy.cash;

    const result = setObservablePeriod(state, POS, slow);

    const delta = intervalPeriodCost(slow) - intervalPeriodCost(fast);
    expect(result).toEqual({ ok: true, costDelta: delta });
    expect(state.economy.cash).toBeCloseTo(cashBefore - delta, 10);
  });

  it('refuses an upgrade it cannot afford, leaving the period untouched', () => {
    const fast = Math.min(...PERIODS);
    const slow = Math.max(...PERIODS);
    const state = intervalState();
    place(state, SOURCE_INTERVAL, POS);
    setObservablePeriod(state, POS, slow);
    state.economy.cash = 0;

    expect(setObservablePeriod(state, POS, fast)).toEqual({
      ok: false,
      reason: 'insufficient-cash',
    });
    expect(Object.values(state.observables)[0].periodTicks).toBe(slow);
  });

  it('refuses a period that is not on offer, so no unpriced rate can be smuggled in', () => {
    const state = intervalState();
    place(state, SOURCE_INTERVAL, POS);

    expect(setObservablePeriod(state, POS, 3)).toEqual({ ok: false, reason: 'unavailable-period' });
    expect(Object.values(state.observables)[0].periodTicks).toBeNull();
  });

  it('refuses on a non-observable cell or a non-interval observable', () => {
    const state = intervalState();
    place(state, SOURCE_OF, POS);

    expect(setObservablePeriod(state, { x: 7, y: 3 }, PERIODS[0])).toEqual({
      ok: false,
      reason: 'not-a-observable',
    });
    expect(setObservablePeriod(state, POS, PERIODS[0])).toEqual({
      ok: false,
      reason: 'kind-mismatch',
    });
  });

  it('refunds the tile and whatever the chosen period cost when erased', () => {
    const period = Math.min(...PERIODS);
    const state = intervalState();
    place(state, SOURCE_INTERVAL, POS);
    setObservablePeriod(state, POS, period);
    const cashBefore = state.economy.cash;

    const result = erase(state, POS);

    const expected = CREATION_KINDS.interval.cost + intervalPeriodCost(period);
    expect(result).toMatchObject({ ok: true, refund: expected });
    expect(state.economy.cash).toBe(cashBefore + expected);
  });
});

describe('removeBase', () => {
  function setupBaseState(subscribed?: boolean) {
    const state = createStage1State();
    state.sinks[1] = {
      id: 1,
      position: STAGE1_SINK_POS,
      sinkType: 'cash',
      input: { capacity: 4, queue: [] },
    };
    state.base = { min: { ...STAGE1_SINK_POS }, max: { ...STAGE1_SINK_POS } };
    state.subscriber = createSubscription();
    if (subscribed) state.subscribed = true;
    return state;
  }

  it('clears the base rect, subscriber, and sink when base exists', () => {
    const state = setupBaseState();

    const result = removeBase(state);

    expect(result.ok).toBe(true);
    expect(state.base).toBeNull();
    expect(state.subscriber).toBeNull();
    expect(Object.values(state.sinks)).toHaveLength(0);
  });

  it('returns empty when no base exists', () => {
    const state = createStage1State();

    const result = removeBase(state);

    expect(result.ok).toBe(false);
    expect(result).toEqual({ ok: false, reason: 'empty' });
  });

  it('unsubscribes and discards packets when subscribed', () => {
    const state = setupBaseState(true);
    const conveyorId = state.nextEntityId++;
    state.conveyors[conveyorId] = {
      id: conveyorId,
      position: { x: 0, y: 0 },
      direction: 'east',
      slot: 42,
    };
    state.packets[42] = { id: 42, material: 'carbon', bornTick: 0 };

    const result = removeBase(state);

    expect(result.ok).toBe(true);
    expect(state.subscribed).toBe(false);
    expect(state.conveyors[conveyorId].slot).toBeNull();
    expect(state.packets[42]).toBeUndefined();
  });

  it('refunds the subscriber cost', () => {
    const state = setupBaseState();
    const cashBefore = state.economy.cash;

    removeBase(state);

    expect(state.economy.cash).toBe(cashBefore + SUBSCRIBER_COST);
  });
});
