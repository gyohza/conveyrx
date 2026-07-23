import { describe, expect, it } from 'vitest';
import { STAGE1_GRID, STAGE1_MINES, STAGE1_SINK_POS } from './stage1-layout';

describe('stage1-layout', () => {
  it('keeps Sand Dune as the first, pure mine (onboarding walkthrough anchors on index 0)', () => {
    expect(STAGE1_MINES[0].yields).toEqual([{ material: 'sand', weight: 5 }]);
  });

  it('adds an Iron Mine that byproduces slag, unblocking the filter/from gates', () => {
    const ironMine = STAGE1_MINES[1];
    expect(ironMine).toBeDefined();
    expect(ironMine.yields).toEqual([
      { material: 'iron', weight: 4 },
      { material: 'slag', weight: 1 },
    ]);
  });

  it('places every mine on distinct, in-bounds cells that do not overlap the sink', () => {
    for (const mine of STAGE1_MINES) {
      expect(mine.position.x).toBeGreaterThanOrEqual(0);
      expect(mine.position.x).toBeLessThan(STAGE1_GRID.width);
      expect(mine.position.y).toBeGreaterThanOrEqual(0);
      expect(mine.position.y).toBeLessThan(STAGE1_GRID.height);
      expect(mine.position).not.toEqual(STAGE1_SINK_POS);
    }

    const positions = STAGE1_MINES.map((mine) => `${mine.position.x},${mine.position.y}`);
    expect(new Set(positions).size).toBe(positions.length);
  });
});
