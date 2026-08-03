import { describe, expect, it } from 'vitest';
import { buildCost, reconfigureMachine } from '@sim/core/editing';
import { COAL_SEAM_EXPANSION_ID, STAGE1_SINK_POS } from '@sim/content/stage1-layout';
import {
  COMBINE_LATEST_UNLOCK_STEEL_SALE_COUNT,
  FILTER_UNLOCK_SLAG_SALE_COUNT,
  ZIP_UNLOCK_CARBON_SALE_COUNT,
} from '@sim/content/unlock-gates';
import { addConveyor, addMachine, addObservable, emptyState } from '@sim/testing/state-builder';
import type { MilestoneContext } from './milestones';
import {
  COMBINE_LATEST_INTRO_GROUP,
  DEBOUNCE_TIME_INTRO_GROUP,
  THROTTLE_TIME_INTRO_GROUP,
  FILTER_INTRO_GROUP,
  INTERVAL_INTRO_GROUP,
  MILESTONES,
  ZIP_INTRO_GROUP,
  groupContaining,
  isGroupHallmark,
} from './milestones';

function contextWith(cash: number, peakCash: number): MilestoneContext {
  const state = emptyState();
  state.economy.cash = cash;
  state.economy.peakCash = peakCash;
  return {
    state,
    hasLeakedBefore: false,
    hasUnsubscribedOnce: false,
    hasSlagReachedSubscriber: false,
    hasSubscriptionErrored: false,
  };
}

function findMilestone(id: string) {
  const milestone = MILESTONES.find((m) => m.id === id);
  if (!milestone) throw new Error(`no milestone "${id}"`);
  return milestone;
}

describe('operator unlock milestones', () => {
  it("map-unlocked triggers off peakCash, not live cash, matching the toolbar's own gating", () => {
    const mapUnlocked = findMilestone('map-unlocked');
    const mapCost = buildCost({ type: 'machine', kind: 'map' });

    expect(mapUnlocked.isTriggered(contextWith(0, mapCost))).toBe(true);
    expect(mapUnlocked.isTriggered(contextWith(mapCost, 0))).toBe(false);
  });

  it('filter-unlocked triggers off slag sale count, not cash, and chains to filter-placed', () => {
    const filterUnlocked = findMilestone('filter-unlocked');

    const unaffordedState = emptyState();
    unaffordedState.economy.peakCash = 1000000;
    expect(
      filterUnlocked.isTriggered({
        state: unaffordedState,
        hasLeakedBefore: false,
        hasUnsubscribedOnce: false,
        hasSlagReachedSubscriber: false,
        hasSubscriptionErrored: false,
      }),
    ).toBe(false);

    const soldState = emptyState();
    soldState.economy.materialSaleCounts.slag = FILTER_UNLOCK_SLAG_SALE_COUNT;
    expect(
      filterUnlocked.isTriggered({
        state: soldState,
        hasLeakedBefore: false,
        hasUnsubscribedOnce: false,
        hasSlagReachedSubscriber: false,
        hasSubscriptionErrored: false,
      }),
    ).toBe(true);

    const state = emptyState();
    addMachine(state, 'filter', { x: 0, y: 0 });
    expect(
      filterUnlocked.autoCompleteWhen?.({
        state,
        hasLeakedBefore: false,
        hasUnsubscribedOnce: false,
        hasSlagReachedSubscriber: false,
        hasSubscriptionErrored: false,
      }),
    ).toBe(true);

    expect(FILTER_INTRO_GROUP).toEqual(['filter-unlocked', 'filter-placed']);
    expect(groupContaining('filter-unlocked')).toEqual(FILTER_INTRO_GROUP);
    expect(isGroupHallmark('filter-placed')).toBe(true);
  });

  it('interval-unlocked triggers off a placed from, not cash, and chains to interval-placed', () => {
    const intervalUnlocked = findMilestone('interval-unlocked');

    const richState = contextWith(1000000, 1000000);
    expect(intervalUnlocked.isTriggered(richState)).toBe(false);

    richState.state.flags.everPlacedFrom = true;
    expect(intervalUnlocked.isTriggered(richState)).toBe(true);

    const placed = contextWith(0, 0);
    addObservable(placed.state, { x: 0, y: 0 }, { kind: 'interval' });
    expect(intervalUnlocked.autoCompleteWhen?.(placed)).toBe(true);

    expect(INTERVAL_INTRO_GROUP).toEqual(['interval-unlocked', 'interval-placed']);
    expect(groupContaining('interval-unlocked')).toEqual(INTERVAL_INTRO_GROUP);
    expect(isGroupHallmark('interval-placed')).toBe(true);
  });

  it('interval-placed anchors on the interval still missing a period, not the first observable', () => {
    const intervalPlaced = findMilestone('interval-placed');
    const context = contextWith(0, 0);
    addObservable(context.state, { x: 0, y: 0 }, { kind: 'of', sequence: ['sand'] });
    const interval = addObservable(context.state, { x: 4, y: 1 }, { kind: 'interval' });

    expect(intervalPlaced.isTriggered(context)).toBe(true);
    expect(intervalPlaced.autoCompleteWhen?.(context)).toBe(false);
    const anchor = intervalPlaced.anchor;
    if (anchor.kind !== 'grid') throw new Error('expected a grid anchor');
    expect(anchor.pos(context)).toEqual({ x: 4, y: 1 });

    interval.periodTicks = 20;
    expect(intervalPlaced.autoCompleteWhen?.(context)).toBe(true);
  });

  it('slag-reaches-subscriber triggers only once a slag packet has actually been sold', () => {
    const slagReachesSubscriber = findMilestone('slag-reaches-subscriber');

    expect(slagReachesSubscriber.isTriggered(contextWith(0, 0))).toBe(false);
    expect(
      slagReachesSubscriber.isTriggered({
        ...contextWith(0, 0),
        hasSlagReachedSubscriber: true,
      }),
    ).toBe(true);
  });
});

describe('lay-pipe', () => {
  it("never mentions the Subscriber by name — the player hasn't been introduced to it yet", () => {
    const layPipe = findMilestone('lay-pipe');

    expect(layPipe.body.toLowerCase()).not.toContain('subscriber');
  });

  it('highlights the straight run of cells between the observable and the sink, not just an endpoint', () => {
    const layPipe = findMilestone('lay-pipe');
    const state = emptyState();
    const observable = addObservable(state, { x: STAGE1_SINK_POS.x - 3, y: STAGE1_SINK_POS.y });
    const ctx: MilestoneContext = {
      state,
      hasLeakedBefore: false,
      hasUnsubscribedOnce: false,
      hasSlagReachedSubscriber: false,
      hasSubscriptionErrored: false,
    };

    expect(layPipe.anchor.kind).toBe('gridRect');
    if (layPipe.anchor.kind !== 'gridRect') return;
    expect(layPipe.anchor.rect(ctx)).toEqual({
      min: { x: observable.position.x, y: observable.position.y },
      max: { x: STAGE1_SINK_POS.x, y: STAGE1_SINK_POS.y },
    });
  });

  it('resolves no rect before an observable exists', () => {
    const layPipe = findMilestone('lay-pipe');
    const ctx: MilestoneContext = {
      state: emptyState(),
      hasLeakedBefore: false,
      hasUnsubscribedOnce: false,
      hasSlagReachedSubscriber: false,
      hasSubscriptionErrored: false,
    };

    if (layPipe.anchor.kind !== 'gridRect') throw new Error('expected a gridRect anchor');
    expect(layPipe.anchor.rect(ctx)).toBeNull();
  });
});

describe('map-unlocked pipe-path anchor', () => {
  function pipePathAnchorOf(id: string) {
    const milestone = findMilestone(id);
    if (milestone.anchor.kind !== 'multi') throw new Error(`expected multi anchor for ${id}`);
    const anchor = milestone.anchor.anchors[1];
    if (anchor.kind !== 'gridRect') throw new Error(`expected gridRect pipe-path anchor for ${id}`);
    return anchor;
  }

  function ctx(state: ReturnType<typeof emptyState>): MilestoneContext {
    return {
      state,
      hasLeakedBefore: false,
      hasUnsubscribedOnce: false,
      hasSlagReachedSubscriber: false,
      hasSubscriptionErrored: false,
    };
  }

  it('spans the observable through all conveyors up to the subscriber entry', () => {
    const state = emptyState();
    addObservable(state, { x: 4, y: 0 });
    addConveyor(state, { x: 3, y: 0 }, 'west');
    addConveyor(state, { x: 2, y: 0 }, 'west');
    addConveyor(state, { x: 1, y: 0 }, 'west');

    expect(pipePathAnchorOf('map-unlocked').rect(ctx(state))).toEqual({
      min: { x: 1, y: 0 },
      max: { x: 4, y: 0 },
    });
  });

  it('returns null when no observable exists', () => {
    expect(pipePathAnchorOf('map-unlocked').rect(ctx(emptyState()))).toBeNull();
  });

  it('includes operators in the path but not the subscriber itself', () => {
    const state = emptyState();
    addObservable(state, { x: 5, y: 0 });
    addConveyor(state, { x: 4, y: 0 }, 'west');
    addConveyor(state, { x: 3, y: 0 }, 'west');
    addMachine(state, 'map', { x: 2, y: 0 });
    addConveyor(state, { x: 1, y: 0 }, 'west');

    expect(pipePathAnchorOf('map-unlocked').rect(ctx(state))).toEqual({
      min: { x: 1, y: 0 },
      max: { x: 5, y: 0 },
    });
  });

  it('covers a non-straight path via the bounding box', () => {
    const state = emptyState();
    addObservable(state, { x: 3, y: 2 });
    addConveyor(state, { x: 3, y: 1 }, 'north');
    addConveyor(state, { x: 3, y: 0 }, 'west');
    addConveyor(state, { x: 2, y: 0 }, 'west');
    addConveyor(state, { x: 1, y: 0 }, 'west');

    expect(pipePathAnchorOf('map-unlocked').rect(ctx(state))).toEqual({
      min: { x: 1, y: 0 },
      max: { x: 3, y: 2 },
    });
  });

  it('filter-unlocked uses the same pipe-path anchor pattern', () => {
    const state = emptyState();
    addObservable(state, { x: 4, y: 0 });
    addConveyor(state, { x: 3, y: 0 }, 'west');
    addConveyor(state, { x: 2, y: 0 }, 'west');
    addConveyor(state, { x: 1, y: 0 }, 'west');

    expect(pipePathAnchorOf('filter-unlocked').rect(ctx(state))).toEqual({
      min: { x: 1, y: 0 },
      max: { x: 4, y: 0 },
    });
  });
});

describe('milestone intensity', () => {
  it('tags the first-time-mechanics arc, welcome through operator-hallmark, as walkthrough', () => {
    const arcIds = [
      'welcome',
      'place-observable',
      'configure-observable',
      'lay-pipe',
      'place-subscriber',
      'add-sell-function',
      'connect-observable-to-subscriber',
      'observable-subscribed',
      'flowing',
      'first-cash',
      'observable-exhausted',
      'force-unsubscribe',
      'unsubscribe-hallmark',
      'map-unlocked',
      'operator-hallmark',
    ];
    for (const id of arcIds) {
      expect(findMilestone(id).intensity).toBe('walkthrough');
    }
  });

  it('tags everything unlocked after the walkthrough arc as notice', () => {
    const noticeIds = [
      'slag-reaches-subscriber',
      'filter-unlocked',
      'filter-placed',
      'take-unlocked',
      'interval-unlocked',
      'interval-placed',
      'coal-seam-arrived',
      'zip-unlocked',
      'zip-placed',
    ];
    for (const id of noticeIds) {
      expect(findMilestone(id).intensity).toBe('notice');
    }
  });

  it('announces Coal Seam only once the expansion has actually landed on the map', () => {
    const coalSeam = findMilestone('coal-seam-arrived');
    const ctx = contextWith(0, 0);

    expect(coalSeam.isTriggered(ctx)).toBe(false);

    ctx.state.appliedExpansions.push(COAL_SEAM_EXPANSION_ID);
    expect(coalSeam.isTriggered(ctx)).toBe(true);
  });

  it('has no walkthrough milestone after operator-hallmark, matching the design spec exactly', () => {
    const operatorHallmarkIndex = MILESTONES.findIndex((m) => m.id === 'operator-hallmark');
    expect(operatorHallmarkIndex).toBeGreaterThanOrEqual(0);
    for (const milestone of MILESTONES.slice(operatorHallmarkIndex + 1)) {
      expect(milestone.intensity).not.toBe('walkthrough');
    }
  });
});

describe('milestone groups', () => {
  it('every group id refers to a real milestone', () => {
    const ids = new Set(MILESTONES.map((m) => m.id));
    const grouped = MILESTONES.map((m) => m.id).filter((id) => groupContaining(id));
    expect(grouped.length).toBeGreaterThan(0);
    for (const id of grouped) expect(ids.has(id)).toBe(true);
  });

  it('returns null for a milestone that belongs to no group', () => {
    expect(groupContaining('welcome')).toBeNull();
    expect(isGroupHallmark('welcome')).toBe(false);
  });

  it('only the last id in a group is its hallmark', () => {
    const group = groupContaining('place-observable');
    expect(group).not.toBeNull();

    for (const id of group!.slice(0, -1)) {
      expect(isGroupHallmark(id)).toBe(false);
    }
    expect(isGroupHallmark(group![group!.length - 1])).toBe(true);
  });
});

describe('join milestones', () => {
  it('nudges toward zip() only once its gate is open', () => {
    const zipUnlocked = findMilestone('zip-unlocked');
    const ctx = contextWith(0, 0);

    expect(zipUnlocked.isTriggered(ctx)).toBe(false);

    ctx.state.economy.materialSaleCounts.carbon = ZIP_UNLOCK_CARBON_SALE_COUNT;
    expect(zipUnlocked.isTriggered(ctx)).toBe(true);
  });

  it('keeps the "it needs both halves" step up until both streams are wired in', () => {
    const zipPlaced = findMilestone('zip-placed');
    const ctx = contextWith(0, 0);
    const machine = addMachine(ctx.state, 'zip', { x: 3, y: 2 }, undefined, 'east');
    addConveyor(ctx.state, { x: 2, y: 2 }, 'east');

    expect(zipPlaced.isTriggered(ctx)).toBe(true);
    expect(zipPlaced.autoCompleteWhen?.(ctx)).toBe(false);
    expect(zipPlaced.anchor).toMatchObject({ kind: 'grid' });

    addConveyor(ctx.state, { x: 3, y: 1 }, 'south');
    expect(zipPlaced.autoCompleteWhen?.(ctx)).toBe(true);
    expect(machine.inputs).toHaveLength(2);
  });

  it('groups the two join steps so a mid-group reload restarts them together', () => {
    expect(groupContaining('zip-unlocked')).toEqual(ZIP_INTRO_GROUP);
    expect(isGroupHallmark('zip-placed')).toBe(true);
  });

  it('nudges toward combineLatest() only once steel has actually been sold', () => {
    const unlocked = findMilestone('combine-latest-unlocked');
    const ctx = contextWith(0, 0);

    expect(unlocked.isTriggered(ctx)).toBe(false);

    ctx.state.economy.materialSaleCounts.steel = COMBINE_LATEST_UNLOCK_STEEL_SALE_COUNT;
    expect(unlocked.isTriggered(ctx)).toBe(true);
  });

  it('anchors the combineLatest step on its own unwired join, not on a zip', () => {
    const placed = findMilestone('combine-latest-placed');
    const ctx = contextWith(0, 0);
    addMachine(ctx.state, 'zip', { x: 6, y: 2 }, undefined, 'east');
    addMachine(ctx.state, 'combineLatest', { x: 3, y: 2 }, undefined, 'east');
    addConveyor(ctx.state, { x: 2, y: 2 }, 'east');

    expect(placed.isTriggered(ctx)).toBe(true);
    expect(placed.autoCompleteWhen?.(ctx)).toBe(false);
    expect(placed.anchor).toMatchObject({ kind: 'grid' });

    addConveyor(ctx.state, { x: 3, y: 1 }, 'south');
    expect(placed.autoCompleteWhen?.(ctx)).toBe(true);
  });

  it('groups the two combineLatest steps the same way', () => {
    expect(groupContaining('combine-latest-unlocked')).toEqual(COMBINE_LATEST_INTRO_GROUP);
    expect(isGroupHallmark('combine-latest-placed')).toBe(true);
  });

  it('nudges toward debounceTime() only once an interval is on the map to starve it', () => {
    const unlocked = findMilestone('debounce-time-unlocked');
    const ctx = contextWith(0, 0);

    expect(unlocked.isTriggered(ctx)).toBe(false);

    ctx.state.flags.everPlacedInterval = true;
    expect(unlocked.isTriggered(ctx)).toBe(true);
  });

  it('anchors each time-windowed step on its own kind still waiting on a window', () => {
    const windowed = [
      { kind: 'debounceTime', step: 'debounce-time-placed' },
      { kind: 'throttleTime', step: 'throttle-time-placed' },
    ] as const;

    for (const { kind, step } of windowed) {
      const placed = findMilestone(step);
      const ctx = contextWith(0, 0);
      const machine = addMachine(ctx.state, kind, { x: 3, y: 2 }, null, 'east');

      expect(placed.isTriggered(ctx)).toBe(true);
      expect(placed.autoCompleteWhen?.(ctx)).toBe(false);

      reconfigureMachine(ctx.state, machine.position, { kind, ticks: 4 });
      expect(placed.autoCompleteWhen?.(ctx)).toBe(true);
    }
  });

  it('nudges toward throttleTime() only once the opposite edge has been placed', () => {
    const unlocked = findMilestone('throttle-time-unlocked');
    const ctx = contextWith(0, 0);

    expect(unlocked.isTriggered(ctx)).toBe(false);

    ctx.state.flags.everPlacedDebounceTime = true;
    expect(unlocked.isTriggered(ctx)).toBe(true);
  });

  it('groups both time-windowed pairs the same way', () => {
    expect(groupContaining('debounce-time-unlocked')).toEqual(DEBOUNCE_TIME_INTRO_GROUP);
    expect(isGroupHallmark('debounce-time-placed')).toBe(true);
    expect(groupContaining('throttle-time-unlocked')).toEqual(THROTTLE_TIME_INTRO_GROUP);
    expect(isGroupHallmark('throttle-time-placed')).toBe(true);
  });
});
