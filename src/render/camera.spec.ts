import { describe, expect, it } from 'vitest';
import {
  FIT_CAMERA,
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  cameraOrigin,
  clampCamera,
  isFitted,
  panCamera,
  zoomCameraAt,
  zoomCameraBy,
} from './camera';

const SCREEN = { width: 800, height: 600 };
/** Deliberately smaller than the screen, matching `layout()`'s fit-with-margin scale. */
const FITTED = { width: 776, height: 576 };

describe('cameraOrigin', () => {
  it('centres the fitted content at rest', () => {
    expect(cameraOrigin(FIT_CAMERA, FITTED, SCREEN)).toEqual({ x: 12, y: 12 });
  });

  it('grows the content around the centre as zoom rises', () => {
    const origin = cameraOrigin({ ...FIT_CAMERA, zoom: 2 }, FITTED, SCREEN);

    expect(origin).toEqual({ x: (800 - 1552) / 2, y: (600 - 1152) / 2 });
  });

  it('shifts by the pan offset', () => {
    const origin = cameraOrigin({ zoom: 1, panX: 30, panY: -20 }, FITTED, SCREEN);

    expect(origin).toEqual({ x: 42, y: -8 });
  });
});

describe('clampCamera', () => {
  it('keeps zoom within its bounds', () => {
    expect(clampCamera({ ...FIT_CAMERA, zoom: 99 }, FITTED, SCREEN).zoom).toBe(MAX_ZOOM);
    expect(clampCamera({ ...FIT_CAMERA, zoom: 0.01 }, FITTED, SCREEN).zoom).toBe(MIN_ZOOM);
  });

  it('pins content smaller than the screen dead centre, so it can never be dragged away', () => {
    const camera = clampCamera({ zoom: 1, panX: 400, panY: 400 }, FITTED, SCREEN);

    expect(camera.panX).toBe(0);
    expect(camera.panY).toBe(0);
  });

  it('stops a zoomed-in pan before an edge comes inside the screen', () => {
    const camera = clampCamera({ zoom: 2, panX: 10_000, panY: 10_000 }, FITTED, SCREEN);
    const origin = cameraOrigin(camera, FITTED, SCREEN);

    expect(origin.x).toBeCloseTo(0);
    expect(origin.y).toBeCloseTo(0);
  });

  it('stops the opposite edge the same way', () => {
    const camera = clampCamera({ zoom: 2, panX: -10_000, panY: -10_000 }, FITTED, SCREEN);
    const origin = cameraOrigin(camera, FITTED, SCREEN);

    expect(origin.x + FITTED.width * 2).toBeCloseTo(SCREEN.width);
    expect(origin.y + FITTED.height * 2).toBeCloseTo(SCREEN.height);
  });

  it('leaves a pan that is already in range alone', () => {
    const camera = clampCamera({ zoom: 2, panX: 40, panY: -30 }, FITTED, SCREEN);

    expect(camera).toEqual({ zoom: 2, panX: 40, panY: -30 });
  });
});

describe('zoomCameraAt', () => {
  it('holds the world point under the anchor still', () => {
    const anchor = { x: 700, y: 500 };
    const before = cameraOrigin(FIT_CAMERA, FITTED, SCREEN);
    const worldFraction = (anchor.x - before.x) / (FITTED.width * FIT_CAMERA.zoom);

    const camera = zoomCameraAt(FIT_CAMERA, 2, anchor, FITTED, SCREEN);
    const after = cameraOrigin(camera, FITTED, SCREEN);

    expect(after.x + worldFraction * FITTED.width * camera.zoom).toBeCloseTo(anchor.x);
  });

  it('stays clamped inside the screen even when the anchor sits at an edge', () => {
    const camera = zoomCameraAt(FIT_CAMERA, 4, { x: 0, y: 0 }, FITTED, SCREEN);
    const origin = cameraOrigin(camera, FITTED, SCREEN);

    expect(origin.x).toBeLessThanOrEqual(0.001);
    expect(origin.x + FITTED.width * camera.zoom).toBeGreaterThanOrEqual(SCREEN.width - 0.001);
  });

  it('refuses to zoom past the maximum', () => {
    const camera = zoomCameraAt(
      { ...FIT_CAMERA, zoom: MAX_ZOOM },
      2,
      { x: 400, y: 300 },
      FITTED,
      SCREEN,
    );

    expect(camera.zoom).toBe(MAX_ZOOM);
  });
});

describe('zoomCameraBy', () => {
  it('steps in and out about the screen centre', () => {
    const zoomedIn = zoomCameraBy(FIT_CAMERA, ZOOM_STEP, FITTED, SCREEN);

    expect(zoomedIn.zoom).toBeCloseTo(ZOOM_STEP);
    expect(zoomCameraBy(zoomedIn, 1 / ZOOM_STEP, FITTED, SCREEN).zoom).toBeCloseTo(1);
  });

  it('keeps the view centred when stepping, so no pan creeps in', () => {
    const camera = zoomCameraBy(FIT_CAMERA, ZOOM_STEP, FITTED, SCREEN);

    expect(camera.panX).toBeCloseTo(0);
    expect(camera.panY).toBeCloseTo(0);
  });
});

describe('panCamera', () => {
  it('moves by the drag delta while zoomed in', () => {
    const camera = panCamera({ zoom: 2, panX: 0, panY: 0 }, 25, -15, FITTED, SCREEN);

    expect(camera.panX).toBe(25);
    expect(camera.panY).toBe(-15);
  });

  it('has nothing to move while the whole grid already fits', () => {
    const camera = panCamera(FIT_CAMERA, 25, -15, FITTED, SCREEN);

    expect(camera).toEqual(FIT_CAMERA);
  });
});

describe('isFitted', () => {
  it('is true only at rest', () => {
    expect(isFitted(FIT_CAMERA)).toBe(true);
    expect(isFitted({ ...FIT_CAMERA, zoom: 2 })).toBe(false);
    expect(isFitted({ ...FIT_CAMERA, panX: 5 })).toBe(false);
  });
});
