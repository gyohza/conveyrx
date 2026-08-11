import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { SimClockService } from './core/services/sim-clock.service';
import { PixiAppFactory } from './core/services/pixi-app-factory.service';
import { UiStateService } from './core/services/ui-state.service';

/**
 * The overlays hang off `@defer (on idle)`, and jsdom has no `requestIdleCallback` — Angular falls
 * back to `setTimeout`, which `whenStable` does not wait on. Yielding a macrotask first lets the
 * trigger fire, then `whenStable` covers the chunk's own load.
 */
async function loadDeferredOverlays(fixture: ComponentFixture<App>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('App', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PixiAppFactory,
          useValue: {
            create: vi.fn().mockResolvedValue({
              applyEvents: vi.fn(),
              clearPackets: vi.fn(),
              rebuildStatic: vi.fn(),
              refreshCursor: vi.fn(),
              setPreview: vi.fn(),
              setSelection: vi.fn(),
              setSubscribed: vi.fn(),
              extractThumbnails: vi
                .fn()
                .mockResolvedValue({ conveyor: 'data:conveyor', map: 'data:map' }),
              setInteractionHandlers: vi.fn(),
              destroy: vi.fn(),
            }),
          },
        },
      ],
    });
  });

  it('creates the app and starts the simulation clock', () => {
    const clock = TestBed.inject(SimClockService);
    const startSpy = vi.spyOn(clock, 'start');

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.componentInstance).toBeTruthy();
    expect(startSpy).toHaveBeenCalledTimes(1);
  });

  it('renders the full game shell: top bar, canvas, toolbar, and the first coach-mark', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-top-bar')).toBeTruthy();
    expect(compiled.querySelector('app-game-canvas')).toBeTruthy();
    expect(compiled.querySelector('app-toolbar')).toBeTruthy();
    expect(compiled.querySelector('app-coach-mark')).toBeTruthy();
  });

  it('shows the tutorial log once opened', async () => {
    const ui = TestBed.inject(UiStateService);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await loadDeferredOverlays(fixture);

    ui.tutorialLogOpen.set(true);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('app-tutorial-log')).toBeTruthy();
  });

  it('shows the recipes modal once opened', async () => {
    const ui = TestBed.inject(UiStateService);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await loadDeferredOverlays(fixture);

    ui.recipesModalOpen.set(true);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('app-recipes-modal')).toBeTruthy();
  });

  it('mounts the map-side pickers, which stay empty until something is selected', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await loadDeferredOverlays(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-function-picker')).toBeTruthy();
    expect(compiled.querySelector('app-machine-arg-picker')).toBeTruthy();
    expect(compiled.querySelector('app-observable-arg-picker')).toBeTruthy();
    expect(compiled.querySelector('app-subscriber-destroy-control')).toBeTruthy();
  });
});
