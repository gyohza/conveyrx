import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZoomControlsComponent } from './zoom-controls.component';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { MAX_ZOOM } from '@render/camera';
import type { PixiGameApp } from '@render/pixi-app';

function fakeApp(): PixiGameApp {
  return {
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    resetView: vi.fn(),
  } as unknown as PixiGameApp;
}

function findButton(fixture: { nativeElement: HTMLElement }, label: string): HTMLButtonElement {
  const button = fixture.nativeElement.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
  if (!button) throw new Error(`No button labelled "${label}"`);
  return button;
}

describe('ZoomControlsComponent', () => {
  let app: PixiGameApp;

  beforeEach(() => {
    app = fakeApp();
    TestBed.inject(GameViewportService).register(app);
  });

  it('drives the viewport from its three controls', () => {
    const fixture = TestBed.createComponent(ZoomControlsComponent);
    fixture.detectChanges();

    findButton(fixture, 'Zoom in').click();

    // Zooming out and fitting are both no-ops — and so disabled — until the view leaves the fit.
    app.onCameraChange?.({ camera: { zoom: 2, panX: 0, panY: 0 }, fitZoom: 0.5 });
    fixture.detectChanges();
    findButton(fixture, 'Zoom out').click();
    findButton(fixture, 'Fit the whole grid in view').click();

    expect(app.zoomIn).toHaveBeenCalledOnce();
    expect(app.zoomOut).toHaveBeenCalledOnce();
    expect(app.resetView).toHaveBeenCalledOnce();
  });

  it('shows the current zoom as a percentage', () => {
    const fixture = TestBed.createComponent(ZoomControlsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('100%');

    app.onCameraChange?.({ camera: { zoom: 2.5, panX: 0, panY: 0 }, fitZoom: 0.5 });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('250%');
  });

  it('disables the fit control while the whole grid is already in view', () => {
    const fixture = TestBed.createComponent(ZoomControlsComponent);
    fixture.detectChanges();

    expect(findButton(fixture, 'Fit the whole grid in view').disabled).toBe(true);

    app.onCameraChange?.({ camera: { zoom: 2, panX: 0, panY: 0 }, fitZoom: 0.5 });
    fixture.detectChanges();

    expect(findButton(fixture, 'Fit the whole grid in view').disabled).toBe(false);
  });

  it('disables each zoom control at its stop', () => {
    const fixture = TestBed.createComponent(ZoomControlsComponent);
    fixture.detectChanges();

    app.onCameraChange?.({ camera: { zoom: MAX_ZOOM, panX: 0, panY: 0 }, fitZoom: 0.5 });
    fixture.detectChanges();
    expect(findButton(fixture, 'Zoom in').disabled).toBe(true);
    expect(findButton(fixture, 'Zoom out').disabled).toBe(false);

    app.onCameraChange?.({ camera: { zoom: 0.5, panX: 0, panY: 0 }, fitZoom: 0.5 });
    fixture.detectChanges();
    expect(findButton(fixture, 'Zoom in').disabled).toBe(false);
    expect(findButton(fixture, 'Zoom out').disabled).toBe(true);
  });

  describe('keyboard shortcuts', () => {
    const press = (key: string) =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

    beforeEach(() => {
      const fixture = TestBed.createComponent(ZoomControlsComponent);
      fixture.detectChanges();
    });

    it('zooms in on + and =', () => {
      press('+');
      press('=');

      expect(app.zoomIn).toHaveBeenCalledTimes(2);
    });

    it('zooms out on -', () => {
      press('-');

      expect(app.zoomOut).toHaveBeenCalledOnce();
    });

    it('fits the grid again on 0', () => {
      press('0');

      expect(app.resetView).toHaveBeenCalledOnce();
    });

    it('leaves the camera alone while a modifier is held, so browser zoom still works', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '+', ctrlKey: true }));

      expect(app.zoomIn).not.toHaveBeenCalled();
    });
  });
});
