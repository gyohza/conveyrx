import { Injectable, computed, signal } from '@angular/core';
import { FIT_CAMERA, MAX_ZOOM, MIN_ZOOM, isFitted } from '@render/camera';
import type { Camera } from '@render/camera';
import type { PixiGameApp } from '@render/pixi-app';
import type { GridPos, GridRect } from '@sim/core/types';

@Injectable({ providedIn: 'root' })
export class GameViewportService {
  private app: PixiGameApp | null = null;
  /** True once the Pixi canvas has mounted and registered — grid-anchored UI can't position before this. */
  readonly ready = signal(false);

  private readonly cameraSignal = signal<Camera>(FIT_CAMERA);
  readonly zoom = computed(() => this.cameraSignal().zoom);
  readonly isFitted = computed(() => isFitted(this.cameraSignal()));
  readonly canZoomIn = computed(() => this.cameraSignal().zoom < MAX_ZOOM);
  readonly canZoomOut = computed(() => this.cameraSignal().zoom > MIN_ZOOM);

  register(app: PixiGameApp): void {
    this.app = app;
    app.onCameraChange = (camera) => this.cameraSignal.set(camera);
    this.ready.set(true);
  }

  clear(): void {
    this.app = null;
    this.cameraSignal.set(FIT_CAMERA);
    this.ready.set(false);
  }

  /**
   * Reads the camera before delegating so that every grid-anchored placement built on top of this —
   * the arg pickers, the coach-mark spotlight — re-runs when the map is zoomed or panned. Without
   * it those overlays would stay pinned to stale screen coordinates while the world slid underneath.
   */
  gridCellRect(pos: GridPos): DOMRect | null {
    this.cameraSignal();
    return this.app?.gridCellRect(pos) ?? null;
  }

  gridRect(rect: GridRect): DOMRect | null {
    const topLeft = this.gridCellRect(rect.min);
    const bottomRight = this.gridCellRect(rect.max);
    if (!topLeft || !bottomRight) return null;
    return new DOMRect(
      topLeft.left,
      topLeft.top,
      bottomRight.right - topLeft.left,
      bottomRight.bottom - topLeft.top,
    );
  }

  cellAtClientPoint(clientX: number, clientY: number): GridPos | null {
    return this.app?.cellAtClientPoint(clientX, clientY) ?? null;
  }

  zoomIn(): void {
    this.app?.zoomIn();
  }

  zoomOut(): void {
    this.app?.zoomOut();
  }

  resetView(): void {
    this.app?.resetView();
  }
}
