import { describe, expect, it } from 'vitest';
import { buildSpotlightMaskPath, computeSpotlightHoles } from './coach-mark-spotlight';

const VIEWPORT = { width: 1024, height: 768 };

describe('computeSpotlightHoles', () => {
  it('produces no holes when every anchor is unresolved', () => {
    expect(computeSpotlightHoles([null], VIEWPORT)).toHaveLength(0);
  });

  it('carves a padded hole around a resolved anchor', () => {
    const anchor = new DOMRect(100, 100, 40, 40);

    const holes = computeSpotlightHoles([anchor], VIEWPORT);

    expect(holes).toEqual([{ top: 92, left: 92, width: 56, height: 56 }]);
  });

  it('skips unresolved anchors but keeps the resolved ones, in order', () => {
    const first = new DOMRect(0, 0, 20, 20);
    const second = new DOMRect(500, 500, 20, 20);

    const holes = computeSpotlightHoles([first, null, second], VIEWPORT);

    expect(holes).toHaveLength(2);
    expect(holes[0].left).toBe(0);
    expect(holes[1].left).toBeCloseTo(492, 0);
  });

  it('clamps a hole to the viewport edges when its anchor sits at a corner', () => {
    const anchor = new DOMRect(0, 0, 20, 20);

    const [hole] = computeSpotlightHoles([anchor], VIEWPORT);

    expect(hole.top).toBe(0);
    expect(hole.left).toBe(0);
  });
});

describe('buildSpotlightMaskPath', () => {
  it('is just the outer viewport rect when there are no holes', () => {
    const path = buildSpotlightMaskPath([], VIEWPORT);

    expect(path).toBe('M0,0 H1024 V768 H0 Z');
  });

  it('appends one cutout subpath per hole, so an evenodd fill punches each one out', () => {
    const holes = [
      { top: 10, left: 10, width: 30, height: 30 },
      { top: 200, left: 200, width: 50, height: 50 },
    ];

    const path = buildSpotlightMaskPath(holes, VIEWPORT);

    expect(path).toContain('M0,0 H1024 V768 H0 Z');
    expect(path).toContain('M10,10 H40 V40 H10 Z');
    expect(path).toContain('M200,200 H250 V250 H200 Z');
  });
});
