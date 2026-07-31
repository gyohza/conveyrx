import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { GameViewportService } from './game-viewport.service';
import { MAX_ZOOM } from '@render/camera';
import type { PixiGameApp } from '@render/pixi-app';

describe('GameViewportService', () => {
  it('returns null when no game app is registered', () => {
    const viewport = TestBed.inject(GameViewportService);

    expect(viewport.gridCellRect({ x: 0, y: 0 })).toBeNull();
  });

  it('delegates to the registered app', () => {
    const rect = new DOMRect(10, 20, 30, 40);
    const app = { gridCellRect: vi.fn().mockReturnValue(rect) } as unknown as PixiGameApp;
    const viewport = TestBed.inject(GameViewportService);

    viewport.register(app);

    expect(viewport.gridCellRect({ x: 2, y: 3 })).toBe(rect);
    expect(app.gridCellRect).toHaveBeenCalledWith({ x: 2, y: 3 });
  });

  it('returns null again once cleared', () => {
    const app = { gridCellRect: vi.fn().mockReturnValue(new DOMRect()) } as unknown as PixiGameApp;
    const viewport = TestBed.inject(GameViewportService);
    viewport.register(app);

    viewport.clear();

    expect(viewport.gridCellRect({ x: 0, y: 0 })).toBeNull();
  });

  it('is not ready until an app registers, then not ready again once cleared', () => {
    const app = { gridCellRect: vi.fn() } as unknown as PixiGameApp;
    const viewport = TestBed.inject(GameViewportService);
    expect(viewport.ready()).toBe(false);

    viewport.register(app);
    expect(viewport.ready()).toBe(true);

    viewport.clear();
    expect(viewport.ready()).toBe(false);
  });

  it('computes a bounding rect spanning the corner cells of a grid rect', () => {
    const app = {
      gridCellRect: vi.fn((pos: { x: number; y: number }) =>
        pos.x === 1 && pos.y === 1 ? new DOMRect(10, 10, 20, 20) : new DOMRect(50, 50, 20, 20),
      ),
    } as unknown as PixiGameApp;
    const viewport = TestBed.inject(GameViewportService);
    viewport.register(app);

    const rect = viewport.gridRect({ min: { x: 1, y: 1 }, max: { x: 2, y: 2 } });

    expect(rect).toEqual(new DOMRect(10, 10, 60, 60));
  });

  it('returns null for gridRect when no app is registered', () => {
    const viewport = TestBed.inject(GameViewportService);

    expect(viewport.gridRect({ min: { x: 0, y: 0 }, max: { x: 1, y: 1 } })).toBeNull();
  });

  it('resolves a client point to a grid cell via the registered app', () => {
    const app = {
      cellAtClientPoint: vi.fn().mockReturnValue({ x: 3, y: 1 }),
    } as unknown as PixiGameApp;
    const viewport = TestBed.inject(GameViewportService);
    viewport.register(app);

    expect(viewport.cellAtClientPoint(120, 80)).toEqual({ x: 3, y: 1 });
    expect(app.cellAtClientPoint).toHaveBeenCalledWith(120, 80);
  });

  it('resolves no cell from a client point when no app is registered', () => {
    const viewport = TestBed.inject(GameViewportService);

    expect(viewport.cellAtClientPoint(120, 80)).toBeNull();
  });

  describe('camera', () => {
    const fakeApp = () =>
      ({
        gridCellRect: vi.fn().mockReturnValue(new DOMRect()),
        zoomIn: vi.fn(),
        zoomOut: vi.fn(),
        resetView: vi.fn(),
      }) as unknown as PixiGameApp;

    it('starts fitted to the whole grid', () => {
      const viewport = TestBed.inject(GameViewportService);

      expect(viewport.zoom()).toBe(1);
      expect(viewport.isFitted()).toBe(true);
    });

    it('tracks what the app reports after a camera move', () => {
      const app = fakeApp();
      const viewport = TestBed.inject(GameViewportService);
      viewport.register(app);

      app.onCameraChange?.({ camera: { zoom: 2, panX: 10, panY: 0 }, fitZoom: 0.5 });

      expect(viewport.zoom()).toBe(2);
      expect(viewport.isFitted()).toBe(false);
    });

    it('delegates the zoom controls to the app', () => {
      const app = fakeApp();
      const viewport = TestBed.inject(GameViewportService);
      viewport.register(app);

      viewport.zoomIn();
      viewport.zoomOut();
      viewport.resetView();

      expect(app.zoomIn).toHaveBeenCalledOnce();
      expect(app.zoomOut).toHaveBeenCalledOnce();
      expect(app.resetView).toHaveBeenCalledOnce();
    });

    it('reports the zoom stops so the controls can disable themselves', () => {
      const app = fakeApp();
      const viewport = TestBed.inject(GameViewportService);
      viewport.register(app);

      app.onCameraChange?.({ camera: { zoom: MAX_ZOOM, panX: 0, panY: 0 }, fitZoom: 0.5 });
      expect(viewport.canZoomIn()).toBe(false);
      expect(viewport.canZoomOut()).toBe(true);

      app.onCameraChange?.({ camera: { zoom: 0.5, panX: 0, panY: 0 }, fitZoom: 0.5 });
      expect(viewport.canZoomIn()).toBe(true);
      expect(viewport.canZoomOut()).toBe(false);
    });

    it('goes back to fitted once the app is gone', () => {
      const app = fakeApp();
      const viewport = TestBed.inject(GameViewportService);
      viewport.register(app);
      app.onCameraChange?.({ camera: { zoom: 3, panX: 0, panY: 0 }, fitZoom: 0.5 });

      viewport.clear();

      expect(viewport.isFitted()).toBe(true);
    });

    it('re-runs a grid-anchored placement when the camera moves, so overlays follow the map', () => {
      const app = fakeApp();
      const viewport = TestBed.inject(GameViewportService);
      viewport.register(app);
      const placement = TestBed.runInInjectionContext(() =>
        computed(() => viewport.gridCellRect({ x: 1, y: 1 })),
      );
      placement();

      app.onCameraChange?.({ camera: { zoom: 2, panX: 0, panY: 0 }, fitZoom: 0.5 });
      placement();

      expect(app.gridCellRect).toHaveBeenCalledTimes(2);
    });
  });
});
