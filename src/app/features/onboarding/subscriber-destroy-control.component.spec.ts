import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SubscriberDestroyControlComponent } from './subscriber-destroy-control.component';
import { GameViewportService } from '../../core/services/game-viewport.service';
import { OnboardingService } from '../../core/services/onboarding.service';
import { SimEngineService } from '../../core/services/sim-engine.service';
import { SETUP_HALLMARK_ID } from '@app/content/milestones';
import type { PixiGameApp } from '@render/pixi-app';
import type { GridPos } from '@sim/core/types';

/** Fast-forwards past the scripted onboarding arc, as if the player had already completed it. */
function completeOnboardingSetup(): void {
  TestBed.inject(OnboardingService).dismiss(SETUP_HALLMARK_ID);
}

function placeSubscriberAt(engine: SimEngineService, pos: GridPos): void {
  engine.place({ type: 'conveyor', direction: 'east' }, { x: pos.x - 1, y: pos.y });
  engine.place({ type: 'subscriber' }, pos);
}

function registerGridMock(viewport: GameViewportService): void {
  viewport.register({
    gridCellRect: (pos: GridPos) => new DOMRect(pos.x * 40, pos.y * 40, 40, 40),
  } as unknown as PixiGameApp);
}

describe('SubscriberDestroyControlComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders nothing before a Subscriber is placed', () => {
    completeOnboardingSetup();
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]')).toBeNull();
  });

  it('renders nothing while the scripted setup arc is still in progress', () => {
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 });
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]')).toBeNull();
  });

  it('renders nothing while subscribed', () => {
    completeOnboardingSetup();
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 });
    engine.toggleSubscribe();
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]')).toBeNull();
  });

  it('renders the close control once placed, positioned at the corner opposite the pipe entry', () => {
    completeOnboardingSetup();
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 }); // entry points east -> far corner is east (top-right)
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();

    const button: HTMLElement = fixture.nativeElement.querySelector(
      '[aria-label="Remove Subscriber"]',
    );
    expect(button).toBeTruthy();
    // Corner cell is (5,2) -> mock rect { x: 200, y: 80, w: 40, h: 40 } -> top-right corner (240, 80)
    expect(parseFloat(button.style.left)).toBe(240);
    expect(parseFloat(button.style.top)).toBe(80);
  });

  it('destroys an empty box immediately, with no confirmation dialog', () => {
    completeOnboardingSetup();
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 });
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();

    (
      fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(engine.state().base).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('shows a confirmation dialog instead of destroying immediately when the box has a function', () => {
    completeOnboardingSetup();
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'sellSand');
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();

    (
      fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(engine.state().base).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]')).toBeTruthy();
  });

  it('destroys the box once the confirmation dialog is confirmed', () => {
    completeOnboardingSetup();
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'sellSand');
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    (
      fixture.nativeElement.querySelector('[aria-label="Confirm remove"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(engine.state().base).toBeNull();
  });

  it('cancels without destroying when the dialog is dismissed', () => {
    completeOnboardingSetup();
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'sellSand');
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('[aria-label="Cancel"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(engine.state().base).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('cancels the confirmation dialog on Escape, without destroying', () => {
    completeOnboardingSetup();
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'sellSand');
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(engine.state().base).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('is undoable, like every other destroy path', () => {
    completeOnboardingSetup();
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    registerGridMock(viewport);
    placeSubscriberAt(engine, { x: 5, y: 2 });
    const fixture = TestBed.createComponent(SubscriberDestroyControlComponent);
    fixture.detectChanges();

    (
      fixture.nativeElement.querySelector('[aria-label="Remove Subscriber"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(engine.state().base).toBeNull();

    engine.undo();

    expect(engine.state().base).not.toBeNull();
  });
});
