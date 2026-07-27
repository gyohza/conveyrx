import { describe, expect, it } from 'vitest';
import { STAGE1_GRID, STAGE1_SOURCES, STAGE1_SINK_POS } from './stage1-layout';

describe('stage1-layout', () => {
  it('keeps Sand Dune as the first, pure source (onboarding walkthrough anchors on index 0)', () => {
    expect(STAGE1_SOURCES[0].yields).toEqual([{ material: 'sand', weight: 5 }]);
  });

  it('adds an iron source that byproduces slag, unblocking the filter/from gates', () => {
    const ironSource = STAGE1_SOURCES[1];
    expect(ironSource).toBeDefined();
    expect(ironSource.yields).toEqual([
      { material: 'iron', weight: 4 },
      { material: 'slag', weight: 1 },
    ]);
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
