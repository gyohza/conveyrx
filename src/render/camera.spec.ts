import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA_VIEW,
  MAX_ZOOM,
  ZOOM_STEP,
  cameraOrigin,
  canZoomIn,
  canZoomOut,
  clampCamera,
  fitCamera,
  fitZoom,
  isFitted,
  panCamera,
  zoomCameraAt,
  zoomCameraBy,
} from './camera';

const SCREEN = { width: 800, height: 600 };
/** Sized so its fit zoom lands exactly on 1, which makes `AT_ONE` its fitted camera. */
const SMALL = { width: 776, height: 576 };
/** Roughly a 60x40 map: far too large to fit at 1, so its floor sits well below it. */
const LARGE = { width: 2880, height: 1920 };

const AT_ONE = { zoom: 1, panX: 0, panY: 0 };

describe('fitZoom', () => {
  it('caps at the maximum, so a tiny grid is never blown up past a readable cell', () => {
    expect(fitZoom({ width: 100, height: 100 }, SCREEN)).toBe(MAX_ZOOM);
  });

  it('shrinks a grid larger than the screen until the whole thing is inside it', () => {
    const zoom = fitZoom(LARGE, SCREEN);

    expect(LARGE.width * zoom).toBeLessThanOrEqual(SCREEN.width);
    expect(LARGE.height * zoom).toBeLessThanOrEqual(SCREEN.height);
  });

  it('fits the tighter of the two axes', () => {
    const wide = { width: 4000, height: 100 };

    expect(fitZoom(wide, SCREEN)).toBeCloseTo(fitZoom({ width: 4000, height: 1 }, SCREEN));
  });

  it('never returns a scale that would divide by an empty grid', () => {
    expect(fitZoom({ width: 0, height: 0 }, SCREEN)).toBe(1);
  });
});

describe('cameraOrigin', () => {
  it('centres the grid at rest', () => {
    expect(cameraOrigin(AT_ONE, SMALL, SCREEN)).toEqual({ x: 12, y: 12 });
  });

  it('grows the grid around the centre as zoom rises', () => {
    const origin = cameraOrigin({ ...AT_ONE, zoom: 2 }, SMALL, SCREEN);

    expect(origin).toEqual({ x: (800 - 1552) / 2, y: (600 - 1152) / 2 });
  });

  it('shifts by the pan offset', () => {
    const origin = cameraOrigin({ zoom: 1, panX: 30, panY: -20 }, SMALL, SCREEN);

    expect(origin).toEqual({ x: 42, y: -8 });
  });
});

describe('clampCamera', () => {
  it('keeps zoom under the maximum', () => {
    expect(clampCamera({ ...AT_ONE, zoom: 99 }, SMALL, SCREEN).zoom).toBe(MAX_ZOOM);
  });

  it('floors zoom at whatever shows the whole grid, so fit is always reachable and never passed', () => {
    const floored = clampCamera({ ...AT_ONE, zoom: 0.01 }, LARGE, SCREEN);

    expect(floored.zoom).toBe(fitZoom(LARGE, SCREEN));
  });

  it('lets a large grid zoom below 1, which a fit-relative camera could never express', () => {
    expect(fitZoom(LARGE, SCREEN)).toBeLessThan(1);
    expect(clampCamera({ ...AT_ONE, zoom: 0.5 }, LARGE, SCREEN).zoom).toBe(0.5);
  });

  it('pins content smaller than the screen dead centre, so it can never be dragged away', () => {
    const camera = clampCamera({ zoom: 1, panX: 400, panY: 400 }, SMALL, SCREEN);

    expect(camera.panX).toBe(0);
    expect(camera.panY).toBe(0);
  });

  it('stops a zoomed-in pan before an edge comes inside the screen', () => {
    const camera = clampCamera({ zoom: 2, panX: 10_000, panY: 10_000 }, SMALL, SCREEN);
    const origin = cameraOrigin(camera, SMALL, SCREEN);

    expect(origin.x).toBeCloseTo(0);
    expect(origin.y).toBeCloseTo(0);
  });

  it('stops the opposite edge the same way', () => {
    const camera = clampCamera({ zoom: 2, panX: -10_000, panY: -10_000 }, SMALL, SCREEN);
    const origin = cameraOrigin(camera, SMALL, SCREEN);

    expect(origin.x + SMALL.width * 2).toBeCloseTo(SCREEN.width);
    expect(origin.y + SMALL.height * 2).toBeCloseTo(SCREEN.height);
  });

  it('leaves a pan that is already in range alone', () => {
    const camera = clampCamera({ zoom: 2, panX: 40, panY: -30 }, SMALL, SCREEN);

    expect(camera).toEqual({ zoom: 2, panX: 40, panY: -30 });
  });
});

describe('fitCamera', () => {
  it('is centred at the zoom that shows everything', () => {
    expect(fitCamera(LARGE, SCREEN)).toEqual({ zoom: fitZoom(LARGE, SCREEN), panX: 0, panY: 0 });
  });

  it('survives its own clamp unchanged, so resetting the view is stable', () => {
    const camera = fitCamera(LARGE, SCREEN);

    expect(clampCamera(camera, LARGE, SCREEN)).toEqual(camera);
  });
});

describe('zoomCameraAt', () => {
  it('holds the world point under the anchor still', () => {
    const anchor = { x: 700, y: 500 };
    const before = cameraOrigin(AT_ONE, SMALL, SCREEN);
    const worldFraction = (anchor.x - before.x) / (SMALL.width * AT_ONE.zoom);

    const camera = zoomCameraAt(AT_ONE, 2, anchor, SMALL, SCREEN);
    const after = cameraOrigin(camera, SMALL, SCREEN);

    expect(after.x + worldFraction * SMALL.width * camera.zoom).toBeCloseTo(anchor.x);
  });

  it('stays clamped inside the screen even when the anchor sits at an edge', () => {
    const camera = zoomCameraAt(AT_ONE, 4, { x: 0, y: 0 }, SMALL, SCREEN);
    const origin = cameraOrigin(camera, SMALL, SCREEN);

    expect(origin.x).toBeLessThanOrEqual(0.001);
    expect(origin.x + SMALL.width * camera.zoom).toBeGreaterThanOrEqual(SCREEN.width - 0.001);
  });

  it('refuses to zoom past the maximum', () => {
    const camera = zoomCameraAt(
      { ...AT_ONE, zoom: MAX_ZOOM },
      2,
      { x: 400, y: 300 },
      SMALL,
      SCREEN,
    );

    expect(camera.zoom).toBe(MAX_ZOOM);
  });

  it('refuses to zoom out past the fit, so the void never opens up around the grid', () => {
    const fitted = fitCamera(LARGE, SCREEN);
    const camera = zoomCameraAt(fitted, 0.25, { x: 400, y: 300 }, LARGE, SCREEN);

    expect(camera).toBe(fitted);
  });
});

describe('zoomCameraBy', () => {
  it('steps in and out about the screen centre', () => {
    const zoomedIn = zoomCameraBy(AT_ONE, ZOOM_STEP, SMALL, SCREEN);

    expect(zoomedIn.zoom).toBeCloseTo(ZOOM_STEP);
    expect(zoomCameraBy(zoomedIn, 1 / ZOOM_STEP, SMALL, SCREEN).zoom).toBeCloseTo(1);
  });

  it('keeps the view centred when stepping, so no pan creeps in', () => {
    const camera = zoomCameraBy(AT_ONE, ZOOM_STEP, SMALL, SCREEN);

    expect(camera.panX).toBeCloseTo(0);
    expect(camera.panY).toBeCloseTo(0);
  });
});

describe('panCamera', () => {
  it('moves by the drag delta while zoomed in', () => {
    const camera = panCamera({ zoom: 2, panX: 0, panY: 0 }, 25, -15, SMALL, SCREEN);

    expect(camera.panX).toBe(25);
    expect(camera.panY).toBe(-15);
  });

  it('has nothing to move while the whole grid already fits', () => {
    const camera = panCamera(AT_ONE, 25, -15, SMALL, SCREEN);

    expect(camera).toEqual(AT_ONE);
  });

  it('has ground to move across once a large grid is zoomed past its fit', () => {
    const camera = panCamera({ zoom: 1, panX: 0, panY: 0 }, 25, -15, LARGE, SCREEN);

    expect(camera.panX).toBe(25);
    expect(camera.panY).toBe(-15);
  });
});

describe('camera view predicates', () => {
  const view = (zoom: number, fit: number) => ({
    camera: { zoom, panX: 0, panY: 0 },
    fitZoom: fit,
  });

  it('reports fitted at the fit zoom, not at zoom 1', () => {
    expect(isFitted(view(0.4, 0.4))).toBe(true);
    expect(isFitted(view(1, 0.4))).toBe(false);
  });

  it('is not fitted while panned away, however the zoom reads', () => {
    expect(isFitted({ camera: { zoom: 0.4, panX: 5, panY: 0 }, fitZoom: 0.4 })).toBe(false);
  });

  it('starts fitted before a canvas has ever reported a size', () => {
    expect(isFitted(DEFAULT_CAMERA_VIEW)).toBe(true);
  });

  it('can zoom out only above the fit', () => {
    expect(canZoomOut(view(1, 0.4))).toBe(true);
    expect(canZoomOut(view(0.4, 0.4))).toBe(false);
  });

  it('can zoom in only below the maximum', () => {
    expect(canZoomIn(view(1, 0.4))).toBe(true);
    expect(canZoomIn(view(MAX_ZOOM, 0.4))).toBe(false);
  });

  it('offers neither direction on a grid whose fit is already the maximum', () => {
    const pinned = view(MAX_ZOOM, MAX_ZOOM);

    expect(canZoomIn(pinned)).toBe(false);
    expect(canZoomOut(pinned)).toBe(false);
  });
});
