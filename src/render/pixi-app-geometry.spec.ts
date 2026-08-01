import { describe, expect, it } from 'vitest';
import {
  cellAtLocalPoint,
  directionBetween,
  edgeValue,
  exceedsDragThreshold,
  hitWallAt,
  targetCellFromPoint,
} from './pixi-app-geometry';

describe('exceedsDragThreshold', () => {
  const from = { x: 100, y: 100 };

  it('treats a press that never moved as a click, not a drag', () => {
    expect(exceedsDragThreshold(from, { x: 100, y: 100 }, 8)).toBe(false);
  });

  it('absorbs the hand jitter of a click held in place, so the click still resolves as a click', () => {
    expect(exceedsDragThreshold(from, { x: 102, y: 97 }, 8)).toBe(false);
  });

  it('reports a drag once the pointer travels past the threshold on either axis', () => {
    expect(exceedsDragThreshold(from, { x: 110, y: 100 }, 8)).toBe(true);
    expect(exceedsDragThreshold(from, { x: 100, y: 88 }, 8)).toBe(true);
  });

  it('measures diagonal travel by distance, not by either axis alone', () => {
    expect(exceedsDragThreshold(from, { x: 106, y: 106 }, 8)).toBe(true);
    expect(exceedsDragThreshold(from, { x: 105, y: 105 }, 8)).toBe(false);
  });
});

describe('directionBetween', () => {
  it('returns null when the two points are the same', () => {
    expect(directionBetween({ x: 3, y: 3 }, { x: 3, y: 3 })).toBeNull();
  });

  it('picks east/west for a horizontally-dominant move', () => {
    expect(directionBetween({ x: 0, y: 0 }, { x: 5, y: 1 })).toBe('east');
    expect(directionBetween({ x: 5, y: 0 }, { x: 0, y: 1 })).toBe('west');
  });

  it('picks north/south for a vertically-dominant move', () => {
    expect(directionBetween({ x: 0, y: 0 }, { x: 1, y: 5 })).toBe('south');
    expect(directionBetween({ x: 0, y: 5 }, { x: 1, y: 0 })).toBe('north');
  });

  it('breaks an exact horizontal/vertical tie in favor of the horizontal axis', () => {
    expect(directionBetween({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe('east');
  });
});

describe('cellAtLocalPoint', () => {
  const gridSize = { width: 9, height: 5 };

  it('returns the containing cell for a point inside the grid', () => {
    expect(cellAtLocalPoint({ x: 100, y: 52 }, gridSize, 48)).toEqual({ x: 2, y: 1 });
  });

  it('returns null for negative coordinates', () => {
    expect(cellAtLocalPoint({ x: -1, y: 10 }, gridSize, 48)).toBeNull();
  });

  it('returns null once the point falls at or past the grid width/height', () => {
    expect(cellAtLocalPoint({ x: 9 * 48, y: 0 }, gridSize, 48)).toBeNull();
    expect(cellAtLocalPoint({ x: 0, y: 5 * 48 }, gridSize, 48)).toBeNull();
  });
});

describe('hitWallAt', () => {
  const rect = { min: { x: 2, y: 1 }, max: { x: 4, y: 3 } };
  const cellSize = 48;
  const tolerance = 8;

  it('returns null when there is no base rect yet', () => {
    expect(hitWallAt({ x: 0, y: 0 }, null, cellSize, tolerance)).toBeNull();
  });

  it('detects the east wall within its vertical span and tolerance', () => {
    const eastX = (rect.max.x + 1) * cellSize;
    expect(hitWallAt({ x: eastX, y: 2 * cellSize }, rect, cellSize, tolerance)).toBe('east');
    expect(hitWallAt({ x: eastX + tolerance, y: 2 * cellSize }, rect, cellSize, tolerance)).toBe(
      'east',
    );
  });

  it('detects the north and south walls within their horizontal span and tolerance', () => {
    const northY = rect.min.y * cellSize;
    const southY = (rect.max.y + 1) * cellSize;
    expect(hitWallAt({ x: 3 * cellSize, y: northY }, rect, cellSize, tolerance)).toBe('north');
    expect(hitWallAt({ x: 3 * cellSize, y: southY }, rect, cellSize, tolerance)).toBe('south');
  });

  it('detects the west wall within its vertical span and tolerance', () => {
    const westX = rect.min.x * cellSize;
    expect(hitWallAt({ x: westX, y: 2 * cellSize }, rect, cellSize, tolerance)).toBe('west');
    expect(hitWallAt({ x: westX - tolerance, y: 2 * cellSize }, rect, cellSize, tolerance)).toBe(
      'west',
    );
  });

  it('ignores a wall-aligned coordinate outside that wall’s span', () => {
    const eastX = (rect.max.x + 1) * cellSize;
    expect(hitWallAt({ x: eastX, y: 0 }, rect, cellSize, tolerance)).toBeNull();
  });

  it('returns null when the point is nowhere near any wall', () => {
    expect(hitWallAt({ x: 3 * cellSize, y: 2 * cellSize }, rect, cellSize, tolerance)).toBeNull();
  });
});

describe('edgeValue', () => {
  const rect = { min: { x: 2, y: 1 }, max: { x: 4, y: 3 } };

  it('reads the max x for the east edge', () => {
    expect(edgeValue(rect, 'east')).toBe(4);
  });

  it('reads the min y for the north edge and the max y for the south edge', () => {
    expect(edgeValue(rect, 'north')).toBe(1);
    expect(edgeValue(rect, 'south')).toBe(3);
  });

  it('reads the min x for the west edge', () => {
    expect(edgeValue(rect, 'west')).toBe(2);
  });
});

describe('targetCellFromPoint', () => {
  it('divides the point’s coordinate on the given axis by the cell size', () => {
    expect(targetCellFromPoint({ x: 130, y: 70 }, 'x', 48)).toBe(2);
    expect(targetCellFromPoint({ x: 130, y: 70 }, 'y', 48)).toBe(1);
  });
});
