import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CoachMarkComponent } from './coach-mark.component';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { STAGE1_SOURCES, STAGE1_SINK_POS } from '@sim/content/stage1-layout';
import type { PixiGameApp } from '@render/pixi-app';

describe('CoachMarkComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders the active milestone title and body', () => {
    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Welcome');
    expect(text).toContain('automated extraction rig');
  });

  it('renders nothing once every milestone has been dismissed', () => {
    const onboarding = TestBed.inject(OnboardingService);
    for (const milestone of onboarding.log()) {
      onboarding.dismiss(milestone.id);
    }
    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
  });

  it('dismissing the active milestone advances to the next pending one', () => {
    const viewport = TestBed.inject(GameViewportService);
    viewport.register({
      gridCellRect: () => new DOMRect(200, 300, 40, 40),
    } as unknown as PixiGameApp);
    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    button.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Place your observable');
  });

  it("positions itself and cuts a spotlight hole against the starting source's on-screen rect", () => {
    const onboarding = TestBed.inject(OnboardingService);
    const viewport = TestBed.inject(GameViewportService);
    const rect = new DOMRect(200, 300, 40, 40);
    viewport.register({ gridCellRect: () => rect } as unknown as PixiGameApp);
    onboarding.dismiss('welcome');
    expect(onboarding.active()?.id).toBe('place-observable');
    const fixture = TestBed.createComponent(CoachMarkComponent);

    fixture.detectChanges();

    const bubble: HTMLElement = fixture.nativeElement.querySelector('[role="status"]');
    expect(parseFloat(bubble.style.top)).toBeGreaterThan(rect.bottom - 1);
    // The toolbar button isn't mounted in this isolated test, so only the source's hole resolves.
    expect(fixture.nativeElement.querySelectorAll('.ring-sky-400').length).toBe(1);
    expect(fixture.nativeElement.querySelector('svg path')).toBeTruthy();
    // The mask svg is purely visual — it spans the full viewport, so without this it would swallow
    // every click/drag on the canvas underneath, holes included, regardless of what the gating
    // logic (`isMapInteractionAllowed`) permits.
    const svg: SVGSVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.classList.contains('pointer-events-none')).toBe(true);
  });

  it('renders nothing yet for a grid-anchored milestone until the Pixi viewport is ready', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.dismiss('welcome');
    expect(onboarding.active()?.id).toBe('place-observable');
    const fixture = TestBed.createComponent(CoachMarkComponent);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
  });

  it("renders a full-screen splash, not a positioned bubble, for a { kind: 'none' } anchor", () => {
    const fixture = TestBed.createComponent(CoachMarkComponent);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.fixed.inset-0')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('.bg-black\\/70').length).toBe(0);
  });

  describe('the "unsubscribe-hallmark" splash', () => {
    /** Drives the game to the player's first-ever unsubscribe, where `unsubscribe-hallmark` fires. */
    function reachUnsubscribeHallmark(): void {
      const onboarding = TestBed.inject(OnboardingService);
      const engine = TestBed.inject(SimEngineService);
      const observablePos = STAGE1_SOURCES[0].position;
      engine.state().economy.cash = 40;
      onboarding.dismiss('welcome');
      engine.place({ type: 'observable', kind: 'of' }, observablePos);
      engine.buyObservableSlot(observablePos);
      engine.buyObservableSlot(observablePos);
      TestBed.flushEffects();
      for (let x = observablePos.x + 1; x < STAGE1_SINK_POS.x; x++) {
        engine.place({ type: 'conveyor', direction: 'east' }, { x, y: observablePos.y });
      }
      TestBed.flushEffects();
      engine.place({ type: 'subscriber' }, { x: STAGE1_SINK_POS.x, y: observablePos.y });
      TestBed.flushEffects();
      engine.addSubscriberFunction('next', 'deposit');
      TestBed.flushEffects();
      engine.place(
        { type: 'machine', kind: 'switchMap' },
        { x: observablePos.x + 1, y: observablePos.y },
      );
      engine.reconfigureMachine(
        { x: observablePos.x + 1, y: observablePos.y },
        { kind: 'switchMap', method: 'sellSand' },
      );
      TestBed.flushEffects();
      engine.toggleSubscribe();
      TestBed.flushEffects();
      onboarding.dismiss('flowing');
      engine.toggleSubscribe();
      TestBed.flushEffects();
      expect(onboarding.active()?.id).toBe('unsubscribe-hallmark');
    }

    it('renders its markdown-formatted body as real elements, not literal backticks', () => {
      reachUnsubscribeHallmark();
      const fixture = TestBed.createComponent(CoachMarkComponent);

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('code')?.textContent).toBe('unsubscribe()');
      expect(fixture.nativeElement.textContent).not.toContain('`');
    });

    it('renders its reference link', () => {
      reachUnsubscribeHallmark();
      const fixture = TestBed.createComponent(CoachMarkComponent);

      fixture.detectChanges();

      const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a');
      expect(link.href).toContain('rxjs.dev');
    });
  });

  it('renders no spotlight hole for the half of a multi-anchor milestone that cannot be resolved', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const viewport = TestBed.inject(GameViewportService);
    viewport.register({
      gridCellRect: () => new DOMRect(200, 300, 40, 40),
    } as unknown as PixiGameApp);
    onboarding.dismiss('welcome');
    const fixture = TestBed.createComponent(CoachMarkComponent);

    expect(() => fixture.detectChanges()).not.toThrow();
    expect(onboarding.active()?.id).toBe('place-observable');
    // The toolbar button isn't mounted in this isolated test, so its half of the anchor never
    // resolves — only the source's hole should render, not a broken/empty second one.
    expect(fixture.nativeElement.querySelectorAll('.ring-sky-400').length).toBe(1);
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();
  });

  it('shows "Got it" for a dismissible, information-only milestone', () => {
    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button')?.textContent).toContain('Got it');
  });

  it('hides "Got it" for a scripted step that must be completed by acting, not by dismissing', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const viewport = TestBed.inject(GameViewportService);
    viewport.register({
      gridCellRect: () => new DOMRect(200, 300, 40, 40),
    } as unknown as PixiGameApp);
    onboarding.dismiss('welcome');
    const fixture = TestBed.createComponent(CoachMarkComponent);

    fixture.detectChanges();

    expect(onboarding.active()?.id).toBe('place-observable');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('does not block the grid for "place-subscriber" — the player must click the grid to place it', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    const observablePos = STAGE1_SOURCES[0].position;
    onboarding.dismiss('welcome');
    engine.place({ type: 'observable', kind: 'of' }, observablePos);
    engine.buyObservableSlot(observablePos);
    engine.buyObservableSlot(observablePos);
    TestBed.flushEffects();
    engine.place(
      { type: 'conveyor', direction: 'east' },
      { x: observablePos.x + 1, y: observablePos.y },
    );
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('place-subscriber');

    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.fixed.inset-0')).toBeNull();
    expect(onboarding.isMapInteractionAllowed({ x: 5, y: 5 })).toBe(true);
  });

  it('re-measures the viewport and re-positions the bubble on window resize', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const viewport = TestBed.inject(GameViewportService);
    viewport.register({
      gridCellRect: () => new DOMRect(200, 300, 40, 40),
    } as unknown as PixiGameApp);
    onboarding.dismiss('welcome');
    expect(onboarding.active()?.id).toBe('place-observable');
    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();
    const bubbleBefore: HTMLElement = fixture.nativeElement.querySelector('[role="status"]');
    const leftBefore = parseFloat(bubbleBefore.style.left);

    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 300 });
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();

    const bubbleAfter: HTMLElement = fixture.nativeElement.querySelector('[role="status"]');
    expect(parseFloat(bubbleAfter.style.left)).not.toBe(leftBefore);

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  describe('notice-intensity milestones', () => {
    /** Drives the game to 'filter-placed', a notice-intensity milestone anchored on the filter tool button. */
    function reachFilterPlaced(): void {
      const onboarding = TestBed.inject(OnboardingService);
      const engine = TestBed.inject(SimEngineService);
      const observablePos = STAGE1_SOURCES[0].position;
      engine.state().economy.cash = 500;
      engine.state().economy.peakCash = 500;
      onboarding.dismiss('welcome');
      engine.place({ type: 'observable', kind: 'of' }, observablePos);
      engine.buyObservableSlot(observablePos);
      engine.buyObservableSlot(observablePos);
      TestBed.flushEffects();
      for (let x = observablePos.x + 1; x < STAGE1_SINK_POS.x; x++) {
        engine.place({ type: 'conveyor', direction: 'east' }, { x, y: observablePos.y });
      }
      TestBed.flushEffects();
      engine.place({ type: 'subscriber' }, { x: STAGE1_SINK_POS.x, y: observablePos.y });
      TestBed.flushEffects();
      engine.addSubscriberFunction('next', 'deposit');
      TestBed.flushEffects();
      engine.place(
        { type: 'machine', kind: 'switchMap' },
        { x: observablePos.x + 1, y: observablePos.y },
      );
      engine.reconfigureMachine(
        { x: observablePos.x + 1, y: observablePos.y },
        { kind: 'switchMap', method: 'sellSand' },
      );
      TestBed.flushEffects();
      engine.toggleSubscribe();
      TestBed.flushEffects();
      onboarding.dismiss('flowing');
      onboarding.dismiss('unsubscribe-hallmark');
      engine.place(
        { type: 'machine', kind: 'map' },
        { x: observablePos.x + 1, y: observablePos.y },
      );
      TestBed.flushEffects();
      onboarding.dismiss('operator-hallmark');
      // The cash this helper grants also opens the take and expansion notices; they are not what
      // these tests are about, so clear them out of the way first.
      engine.place(
        { type: 'machine', kind: 'filter' },
        { x: observablePos.x + 2, y: observablePos.y },
      );
      TestBed.flushEffects();
      // Selling happens in the pipe now, so this run actually earns — which opens several unlock
      // notices that are not what these tests are about.
      for (let i = 0; i < 20; i++) {
        const active = onboarding.active();
        if (!active || active.id === 'filter-placed') break;
        onboarding.dismiss(active.id);
        TestBed.flushEffects();
      }
      expect(onboarding.active()?.id).toBe('filter-placed');
      expect(onboarding.active()?.intensity).toBe('notice');
    }

    it('renders a bubble with no spotlight and no backdrop — notices are non-blocking', () => {
      reachFilterPlaced();

      const fixture = TestBed.createComponent(CoachMarkComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelectorAll('.ring-sky-400').length).toBe(0);
      expect(fixture.nativeElement.querySelector('svg')).toBeNull();
      expect(fixture.nativeElement.querySelector('.fixed.inset-0')).toBeNull();
    });

    it("positions the bubble against the notice's real DOM anchor, instead of floating disconnected from it", () => {
      reachFilterPlaced();
      const anchorEl = document.createElement('div');
      anchorEl.setAttribute('data-coachmark', 'tool-filter');
      document.body.appendChild(anchorEl);
      const rect = new DOMRect(200, 300, 40, 40);
      vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(rect);

      const fixture = TestBed.createComponent(CoachMarkComponent);
      fixture.detectChanges();

      const bubble: HTMLElement = fixture.nativeElement.querySelector('[role="status"]');
      expect(parseFloat(bubble.style.top)).toBeGreaterThan(rect.bottom - 1);
      document.body.removeChild(anchorEl);
    });
  });

  it('renders no darkened bands for a { spotlight: false } milestone, even though its anchor resolves', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    viewport.register({
      gridCellRect: () => new DOMRect(200, 300, 40, 40),
    } as unknown as PixiGameApp);
    engine.state().economy.cash = 40;
    onboarding.dismiss('welcome');
    engine.place({ type: 'observable', kind: 'of' }, STAGE1_SOURCES[0].position);
    engine.buyObservableSlot(STAGE1_SOURCES[0].position);
    engine.buyObservableSlot(STAGE1_SOURCES[0].position);
    TestBed.flushEffects();
    // A disconnected pipe stub, with the Subscriber dropped onto the empty cell it points into —
    // far from the observable (not merely diagonal to it, which `machinePorts` would still treat as
    // adjacent) so it's genuinely unreachable, and "wire it up" lingers instead of auto-completing.
    const strayPos = { x: 6, y: 0 };
    engine.place({ type: 'conveyor', direction: 'east' }, { x: strayPos.x - 1, y: strayPos.y });
    TestBed.flushEffects();
    engine.place({ type: 'subscriber' }, strayPos);
    TestBed.flushEffects();
    engine.addSubscriberFunction('next', 'deposit');
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('connect-observable-to-subscriber');

    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.bg-black\\/70').length).toBe(0);
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();
  });
});
