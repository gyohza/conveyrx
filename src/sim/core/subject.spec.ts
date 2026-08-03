import { describe, expect, it } from 'vitest';
import { nextSubjectName } from './subject';
import { buildCost, canPlace, erase, place } from './editing';
import { SUBJECT_COST } from '../content/economy';
import { findEntityAt } from './grid';
import { reachableFromObservables } from './routing';
import { tryDeliverTo } from './delivery';
import { addConveyor, addObservable, addPacket, emptyState } from '../testing/state-builder';
import { makeSource } from '../content/sources';
import type { SimEvent } from './events';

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
