export interface Camera {
  /** Multiplier on top of `layout()`'s fit-to-viewport scale, so 1 always means "the whole grid". */
  zoom: number;
  panX: number;
  panY: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export const FIT_CAMERA: Camera = { zoom: 1, panX: 0, panY: 0 };
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;
export const ZOOM_STEP = 1.25;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Screen-space top-left of the grid: centred at the fitted size, then scaled and offset. */
export function cameraOrigin(camera: Camera, fitted: Size, screen: Size): Point {
  return {
    x: (screen.width - fitted.width * camera.zoom) / 2 + camera.panX,
    y: (screen.height - fitted.height * camera.zoom) / 2 + camera.panY,
  };
}

/**
 * Bounds the camera to what a player can actually make sense of: zoom inside its stops, and pan
 * only ever across ground that is off-screen. An axis whose content already fits snaps back to
 * centred, which is why a `1x` view has nothing to drag and only a zoomed-in one does.
 */
export function clampCamera(camera: Camera, fitted: Size, screen: Size): Camera {
  const zoom = clampZoom(camera.zoom);
  return {
    zoom,
    panX: clampPanAxis(camera.panX, fitted.width * zoom, screen.width),
    panY: clampPanAxis(camera.panY, fitted.height * zoom, screen.height),
  };
}

function clampPanAxis(pan: number, scaled: number, screen: number): number {
  if (scaled <= screen) return 0;
  const limit = (scaled - screen) / 2;
  return Math.min(limit, Math.max(-limit, pan));
}

/** Zooms about a fixed screen point, so whatever sits under the cursor stays under the cursor. */
export function zoomCameraAt(
  camera: Camera,
  factor: number,
  anchor: Point,
  fitted: Size,
  screen: Size,
): Camera {
  const zoom = clampZoom(camera.zoom * factor);
  if (zoom === camera.zoom) return camera;
  const origin = cameraOrigin(camera, fitted, screen);
  const ratio = zoom / camera.zoom;
  const zoomed = { ...camera, zoom };
  const centred = cameraOrigin({ ...zoomed, panX: 0, panY: 0 }, fitted, screen);
  return clampCamera(
    {
      zoom,
      panX: anchor.x - (anchor.x - origin.x) * ratio - centred.x,
      panY: anchor.y - (anchor.y - origin.y) * ratio - centred.y,
    },
    fitted,
    screen,
  );
}

/** The button/keyboard form of {@link zoomCameraAt}, anchored on the middle of the view. */
export function zoomCameraBy(camera: Camera, factor: number, fitted: Size, screen: Size): Camera {
  const centre = { x: screen.width / 2, y: screen.height / 2 };
  return zoomCameraAt(camera, factor, centre, fitted, screen);
}

export function panCamera(
  camera: Camera,
  dx: number,
  dy: number,
  fitted: Size,
  screen: Size,
): Camera {
  return clampCamera({ ...camera, panX: camera.panX + dx, panY: camera.panY + dy }, fitted, screen);
}

export function isFitted(camera: Camera): boolean {
  return camera.zoom === 1 && camera.panX === 0 && camera.panY === 0;
}
