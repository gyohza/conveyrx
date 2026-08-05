import { describe, expect, it } from 'vitest';
import { nextSubjectName } from './subject';
import {
  buildCost,
  canPlace,
  erase,
  place,
  reconfigureMachine,
  setObservableCompletesTo,
} from './editing';
import { stepObservable } from './observable';
import { unsubscribeAll } from './subscription';
import { tick } from './tick';
import { computeEvalOrder } from './eval-order';
import { CREATION_KINDS } from '../content/creation-kinds';
import { SUBJECT_COST } from '../content/economy';
import { findEntityAt } from './grid';
import { reachableFromObservables } from './routing';
import { tryDeliverTo } from './delivery';
import {
  addConveyor,
  addMachine,
  addObservable,
  addPacket,
  emptyState,
} from '../testing/state-builder';
import { makeSource } from '../content/sources';
import type { SimEvent } from './events';
import type { SimState } from './state';

const SUBJECT = { type: 'subject' } as const;

describe('nextSubjectName', () => {
  it('hands out single letters in order, so the first channel is the readable a$', () => {
    expect(nextSubjectName([])).toBe('a$');
    expect(nextSubjectName(['a$'])).toBe('b$');
    expect(nextSubjectName(['a$', 'b$'])).toBe('c$');
  });

  it('reuses the lowest freed name, so erasing b$ and rebuilding gets b$ back', () => {
    expect(nextSubjectName(['a$', 'c$'])).toBe('b$');
  });

  it('runs on past the alphabet rather than colliding', () => {
    const alphabet = Array.from({ length: 26 }, (_, i) => `${String.fromCharCode(97 + i)}$`);
    expect(nextSubjectName(alphabet)).toBe('aa$');
  });
});

describe('placing a subject', () => {
  it('costs its own price and lands on any empty cell, no source needed', () => {
    const state = emptyState(10, 6, 1000);
    const cashBefore = state.economy.cash;

    expect(place(state, SUBJECT, { x: 4, y: 3 })).toEqual({ ok: true });

    expect(state.economy.cash).toBe(cashBefore - SUBJECT_COST);
    expect(buildCost(SUBJECT)).toBe(SUBJECT_COST);
    expect(findEntityAt(state, { x: 4, y: 3 })).toEqual({
      kind: 'subject',
      id: expect.any(Number),
    });
  });

  it('names each new channel, so the player has something to pick from a menu', () => {
    const state = emptyState(10, 6, 1000);

    place(state, SUBJECT, { x: 4, y: 3 });
    place(state, SUBJECT, { x: 6, y: 3 });

    expect(Object.values(state.subjects).map((s) => s.name)).toEqual(['a$', 'b$']);
  });

  it('raises the gate flag that unlocks whatever listens to a channel', () => {
    const state = emptyState(10, 6, 1000);
    expect(state.flags.everPlacedSubject).toBe(false);

    place(state, SUBJECT, { x: 4, y: 3 });

    expect(state.flags.everPlacedSubject).toBe(true);
  });

  it('refuses a source tile, which is reserved for the Observable that mines it', () => {
    const state = emptyState(10, 6, 1000);
    state.sources.push(makeSource({ x: 4, y: 3 }, [{ material: 'carbon', weight: 1 }]));

    expect(canPlace(state, SUBJECT, { x: 4, y: 3 })).toEqual({
      ok: false,
      reason: 'source-reserved',
    });
  });

  it('refuses an occupied cell', () => {
    const state = emptyState(10, 6, 1000);
    addConveyor(state, { x: 4, y: 3 }, 'east');

    expect(canPlace(state, SUBJECT, { x: 4, y: 3 })).toEqual({ ok: false, reason: 'occupied' });
  });

  it('refunds its full price on erase', () => {
    const state = emptyState(10, 6, 1000);
    place(state, SUBJECT, { x: 4, y: 3 });
    const cashBefore = state.economy.cash;

    expect(erase(state, { x: 4, y: 3 })).toEqual({ ok: true, refund: SUBJECT_COST, events: [] });
    expect(state.economy.cash).toBe(cashBefore + SUBJECT_COST);
    expect(state.subjects).toEqual({});
  });
});

describe('publishing a completion onto a channel', () => {
  function dryRig() {
    const state = emptyState(10, 6, 1000);
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 0 });
    place(state, SUBJECT, { x: 4, y: 3 });
    const subject = Object.values(state.subjects)[0];
    return { state, observable, subject };
  }

  it('starts wired to nothing, because no tile is ever given a default config', () => {
    const { observable } = dryRig();

    expect(observable.completesTo).toBeNull();
  });

  it('fires the named channel when the stream completes, and not before', () => {
    const { state, observable, subject } = dryRig();
    setObservableCompletesTo(state, observable.position, subject.id);

    expect(subject.fired).toBe(false);
    stepObservable(state, observable);

    expect(subject.fired).toBe(true);
  });

  it('leaves every other channel alone', () => {
    const { state, observable, subject } = dryRig();
    place(state, SUBJECT, { x: 6, y: 3 });
    const other = Object.values(state.subjects).find((s) => s.id !== subject.id)!;
    setObservableCompletesTo(state, observable.position, subject.id);

    stepObservable(state, observable);

    expect(other.fired).toBe(false);
  });

  it('completing while wired to nothing fires no channel at all', () => {
    const { state, observable, subject } = dryRig();

    stepObservable(state, observable);

    expect(subject.fired).toBe(false);
  });

  it('clears every channel on unsubscribe, so the next run starts silent', () => {
    const { state, observable, subject } = dryRig();
    setObservableCompletesTo(state, observable.position, subject.id);
    stepObservable(state, observable);

    unsubscribeAll(state);

    expect(subject.fired).toBe(false);
  });

  it('refuses a channel that is not on the board', () => {
    const { state, observable } = dryRig();

    expect(setObservableCompletesTo(state, observable.position, 999)).toEqual({
      ok: false,
      reason: 'no-such-subject',
    });
    expect(observable.completesTo).toBeNull();
  });

  it('unwires on null, so a mistake costs nothing to undo', () => {
    const { state, observable, subject } = dryRig();
    setObservableCompletesTo(state, observable.position, subject.id);

    expect(setObservableCompletesTo(state, observable.position, null)).toEqual({ ok: true });

    expect(observable.completesTo).toBeNull();
  });
});

/**
 * Ids are never recycled, so a stale one can never re-point at a different channel — it just sits
 * there naming nothing. The damage is that a tile keeps a config the board cannot show: the codegen
 * and the sub-label both fall back to "unconfigured", while the handler still reads the config as
 * present and behaves like the configured tile it no longer is.
 */
describe('erasing a channel', () => {
  function wiredRig() {
    const state = emptyState(10, 6, 1000);
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 0 });
    const guard = addMachine(state, 'takeUntil', { x: 3, y: 0 }, null);
    if (guard.kind !== 'takeUntil') throw new Error('the rig built the wrong operator');
    place(state, SUBJECT, { x: 4, y: 3 });
    const subject = Object.values(state.subjects)[0];
    setObservableCompletesTo(state, observable.position, subject.id);
    reconfigureMachine(state, guard.position, { kind: 'takeUntil', subjectId: subject.id });
    return { state, observable, guard, subject };
  }

  it('unwires the observable that published to it, rather than leaving a dangling id', () => {
    const { state, observable, subject } = wiredRig();

    erase(state, subject.position);

    expect(observable.completesTo).toBeNull();
  });

  it('unconfigures the takeUntil that listened to it, rather than leaving a dangling id', () => {
    const { state, guard, subject } = wiredRig();

    erase(state, subject.position);

    expect(guard.config).toBeNull();
  });

  it('stalls a takeUntil left without a channel, instead of passing packets through unguarded', () => {
    const { state, guard, subject } = wiredRig();
    const packet = addPacket(state);
    guard.inputs[0].queue.push(packet.id);

    erase(state, subject.position);
    tick(state);

    expect(guard.outputs[0].queue).toEqual([]);
  });
});

describe('a subject carries no matter', () => {
  it('never accepts a packet, so a belt aimed at one simply backs up', () => {
    const state = emptyState(10, 6, 1000);
    place(state, SUBJECT, { x: 4, y: 3 });
    const packet = addPacket(state);
    const events: SimEvent[] = [];

    expect(tryDeliverTo(state, { x: 4, y: 3 }, packet.id, events)).toBe(false);
    expect(events).toEqual([]);
  });

  it('is a dead end for the reachability walk, not a link two pipes can be routed through', () => {
    const state = emptyState(10, 6, 1000);
    addObservable(state, { x: 0, y: 0 });
    const feeder = addConveyor(state, { x: 1, y: 0 }, 'east');
    place(state, SUBJECT, { x: 2, y: 0 });
    const beyond = addConveyor(state, { x: 3, y: 0 }, 'east');

    const reachable = reachableFromObservables(state);

    expect(reachable.has(feeder.id)).toBe(true);
    expect(reachable.has(beyond.id)).toBe(false);
    // Counting it as reached would make it "active" and so un-erasable while subscribed, even
    // though nothing about a live stream depends on it.
    expect(reachable.has(findEntityAt(state, { x: 2, y: 0 })!.id)).toBe(false);
  });

  it('leaves the rest of the board reachable exactly as it was before it was placed', () => {
    const state = emptyState(10, 6, 1000);
    addObservable(state, { x: 0, y: 0 });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addConveyor(state, { x: 2, y: 0 }, 'east');
    const before = [...reachableFromObservables(state)];

    place(state, SUBJECT, { x: 5, y: 4 });

    expect([...reachableFromObservables(state)]).toEqual(before);
  });
});

/**
 * The scenario the whole feature exists for: a finite stream on one source and an endless one on
 * another, wired so that the finite stream running dry is what shuts the endless one down — instead
 * of the player watching the upkeep drain and remembering to unsubscribe by hand.
 */
describe('the rig that shuts itself down', () => {
  function selfShuttingRig(slots: number) {
    const state = emptyState(12, 6, 5000);
    const finite = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots });
    addObservable(state, { x: 0, y: 3 }, { kind: 'interval', periodTicks: 10 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    const guard = addMachine(state, 'takeUntil', { x: 2, y: 3 }, null);
    addConveyor(state, { x: 3, y: 3 }, 'east');
    place(state, SUBJECT, { x: 6, y: 1 });
    const dry = Object.values(state.subjects)[0];
    setObservableCompletesTo(state, finite.position, dry.id);
    reconfigureMachine(state, guard.position, { kind: 'takeUntil', subjectId: dry.id });
    state.evalOrder = computeEvalOrder(state);
    return { state, finite, dry };
  }

  function run(state: SimState, ticks: number): SimEvent[] {
    const events: SimEvent[] = [];
    for (let i = 0; i < ticks; i++) events.push(...tick(state).events);
    return events;
  }

  it('unsubscribes the endless stream once the finite feed runs dry', () => {
    const { state, finite } = selfShuttingRig(1);

    const events = run(state, CREATION_KINDS.of.rateTicks! * 2);

    expect(events.filter((e) => e.type === 'observableCompleted')).toEqual([
      { type: 'observableCompleted', observableId: finite.id },
    ]);
    // No `packetId`: nothing was in flight, because what ended the stream happened elsewhere.
    expect(events.filter((e) => e.type === 'observableUnsubscribed')).toHaveLength(1);
    expect(state.subscribed).toBe(false);
  });

  it('stops the upkeep bleed the moment it fires, which is the whole point of building it', () => {
    const { state } = selfShuttingRig(1);
    run(state, CREATION_KINDS.of.rateTicks! * 2);
    const cashAfterShutdown = state.economy.cash;

    run(state, 200);

    expect(state.economy.cash).toBe(cashAfterShutdown);
  });

  it('leaves the endless stream running while the finite one still has slots left', () => {
    const { state, dry } = selfShuttingRig(4);

    run(state, CREATION_KINDS.of.rateTicks!);

    expect(dry.fired).toBe(false);
    expect(state.subscribed).toBe(true);
  });
});
