import { describe, expect, it } from 'vitest';
import { buildCost } from '@sim/core/editing';
import { emptyState } from '@sim/testing/state-builder';
import type { MilestoneContext } from './milestones';
import { FILTER_INTRO_GROUP, MILESTONES, groupContaining, isGroupHallmark } from './milestones';

function contextWith(cash: number, peakCash: number): MilestoneContext {
  const state = emptyState();
  state.economy.cash = cash;
  state.economy.peakCash = peakCash;
  return { state, tool: null, hasLeakedBefore: false, hasUnsubscribedOnce: false };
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

  it('filter-unlocked exists, triggers off peakCash, and chains to filter-placed', () => {
    const filterUnlocked = findMilestone('filter-unlocked');
    const filterCost = buildCost({ type: 'machine', kind: 'filter' });

    expect(filterUnlocked.isTriggered(contextWith(0, filterCost))).toBe(true);
    expect(filterUnlocked.isTriggered(contextWith(filterCost, 0))).toBe(false);
    expect(filterUnlocked.ephemeral).toBe(true);
    expect(
      filterUnlocked.autoCompleteWhen?.({
        state: emptyState(),
        tool: 'filter',
        hasLeakedBefore: false,
        hasUnsubscribedOnce: false,
      }),
    ).toBe(true);

    expect(FILTER_INTRO_GROUP).toEqual(['filter-unlocked', 'filter-placed']);
    expect(groupContaining('filter-unlocked')).toEqual(FILTER_INTRO_GROUP);
    expect(isGroupHallmark('filter-placed')).toBe(true);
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
    const group = groupContaining('select-source-tool');
    expect(group).not.toBeNull();

    for (const id of group!.slice(0, -1)) {
      expect(isGroupHallmark(id)).toBe(false);
    }
    expect(isGroupHallmark(group![group!.length - 1])).toBe(true);
  });
});
