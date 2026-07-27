import { describe, expect, it } from 'vitest';
import {
  IRON_RIDGE_EXPANSION_ID,
  STAGE1_EXPANSIONS,
  STAGE1_GRID,
  STAGE1_SOURCES,
  STAGE1_SINK_POS,
} from './stage1-layout';

describe('stage1-layout', () => {
  it('keeps Sand Dune as the first, pure source (onboarding walkthrough anchors on index 0)', () => {
    expect(STAGE1_SOURCES[0].yields).toEqual([{ material: 'sand', weight: 5 }]);
  });

  it('starts with that source alone, so the setup arc has exactly one place to build', () => {
    expect(STAGE1_SOURCES).toHaveLength(1);
  });

  it('holds the slag-byproducing Iron Source back behind an expansion gate', () => {
    const ironRidge = STAGE1_EXPANSIONS.find((e) => e.id === IRON_RIDGE_EXPANSION_ID);
    expect(ironRidge).toBeDefined();
    expect(ironRidge!.sources[0].yields).toEqual([
      { material: 'iron', weight: 4 },
      { material: 'slag', weight: 1 },
    ]);
  });

  it('grows the grid far enough to hold every source an expansion brings with it', () => {
    for (const expansion of STAGE1_EXPANSIONS) {
      for (const source of expansion.sources) {
        expect(source.position.x).toBeLessThan(expansion.grid.width);
        expect(source.position.y).toBeLessThan(expansion.grid.height);
      }
    }
  });

  it('never reuses a starting source cell for an expansion source', () => {
    const starting = STAGE1_SOURCES.map((m) => `${m.position.x},${m.position.y}`);
    for (const expansion of STAGE1_EXPANSIONS) {
      for (const source of expansion.sources) {
        expect(starting).not.toContain(`${source.position.x},${source.position.y}`);
        expect(source.position).not.toEqual(STAGE1_SINK_POS);
      }
    }
  });

  it('places every source on distinct, in-bounds cells that do not overlap the sink', () => {
    for (const source of STAGE1_SOURCES) {
      expect(source.position.x).toBeGreaterThanOrEqual(0);
      expect(source.position.x).toBeLessThan(STAGE1_GRID.width);
      expect(source.position.y).toBeGreaterThanOrEqual(0);
      expect(source.position.y).toBeLessThan(STAGE1_GRID.height);
      expect(source.position).not.toEqual(STAGE1_SINK_POS);
    }

    const positions = STAGE1_SOURCES.map((source) => `${source.position.x},${source.position.y}`);
    expect(new Set(positions).size).toBe(positions.length);
  });
});
