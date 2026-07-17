import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { CoachMarkComponent } from './coach-mark.component';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { STAGE1_MINES, STAGE1_SINK_POS } from '@sim/content/stage1-layout';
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
    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    button.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Pick your source');
  });

  it("positions itself and cuts a spotlight hole against the starting mine's on-screen rect", () => {
    const onboarding = TestBed.inject(OnboardingService);
    const viewport = TestBed.inject(GameViewportService);
    const rect = new DOMRect(200, 300, 40, 40);
    viewport.register({ gridCellRect: () => rect } as unknown as PixiGameApp);
    onboarding.dismiss('welcome');
    const tools = TestBed.inject(BuildToolService);
    tools.select('of');
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('place-source');
    const fixture = TestBed.createComponent(CoachMarkComponent);

    fixture.detectChanges();

    const bubble: HTMLElement = fixture.nativeElement.querySelector('[role="status"]');
    expect(parseFloat(bubble.style.top)).toBeGreaterThan(rect.bottom - 1);
    const bands = fixture.nativeElement.querySelectorAll('.bg-black\\/70');
    expect(bands.length).toBe(4);
  });

  it('renders nothing yet for a grid-anchored milestone until the Pixi viewport is ready', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.dismiss('welcome');
    const tools = TestBed.inject(BuildToolService);
    tools.select('of');
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('place-source');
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
      const tools = TestBed.inject(BuildToolService);
      const engine = TestBed.inject(SimEngineService);
      const sourcePos = STAGE1_MINES[0].position;
      engine.state().economy.cash = 70;
      onboarding.dismiss('welcome');
      tools.select('of');
      TestBed.flushEffects();
      engine.place({ type: 'source', kind: 'of' }, sourcePos);
      engine.reconfigureSource(sourcePos, ['carbon', 'carbon']);
      TestBed.flushEffects();
      tools.select('conveyor');
      TestBed.flushEffects();
      for (let x = sourcePos.x + 1; x < STAGE1_SINK_POS.x; x++) {
        engine.place({ type: 'conveyor', direction: 'east' }, { x, y: sourcePos.y });
      }
      TestBed.flushEffects();
      engine.place({ type: 'subscriber' }, { x: STAGE1_SINK_POS.x, y: sourcePos.y });
      TestBed.flushEffects();
      engine.addSubscriberFunction('next', 'sell');
      TestBed.flushEffects();
      engine.toggleSubscribe();
      TestBed.flushEffects();
      onboarding.dismiss('flowing');
      engine.toggleSubscribe();
      TestBed.flushEffects();
      expect(onboarding.active()?.id).toBe('unsubscribe-hallmark');
    }

    it('renders its markdown-formatted body as real elements, not literal asterisks', () => {
      reachUnsubscribeHallmark();
      const fixture = TestBed.createComponent(CoachMarkComponent);

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('strong')?.textContent).toBe('unsubscribe()');
      expect(fixture.nativeElement.textContent).not.toContain('**');
    });

    it('renders its reference link', () => {
      reachUnsubscribeHallmark();
      const fixture = TestBed.createComponent(CoachMarkComponent);

      fixture.detectChanges();

      const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a');
      expect(link.href).toContain('rxjs.dev');
    });
  });

  it('renders no spotlight bands when the anchor cannot be resolved', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.dismiss('welcome');
    const fixture = TestBed.createComponent(CoachMarkComponent);

    expect(() => fixture.detectChanges()).not.toThrow();
    expect(onboarding.active()?.id).toBe('select-source-tool');
    expect(fixture.nativeElement.querySelectorAll('.bg-black\\/70').length).toBe(0);
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();
  });

  it('shows "Got it" for a dismissible, information-only milestone', () => {
    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button')?.textContent).toContain('Got it');
  });

  it('hides "Got it" for a scripted step that must be completed by acting, not by dismissing', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.dismiss('welcome');
    const fixture = TestBed.createComponent(CoachMarkComponent);

    fixture.detectChanges();

    expect(onboarding.active()?.id).toBe('select-source-tool');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('does not block the grid for "place-subscriber" — the player must click the grid to place it', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const tools = TestBed.inject(BuildToolService);
    const engine = TestBed.inject(SimEngineService);
    const sourcePos = STAGE1_MINES[0].position;
    onboarding.dismiss('welcome');
    tools.select('of');
    TestBed.flushEffects();
    engine.place({ type: 'source', kind: 'of' }, sourcePos);
    engine.reconfigureSource(sourcePos, ['carbon', 'carbon']);
    TestBed.flushEffects();
    tools.select('conveyor');
    TestBed.flushEffects();
    engine.place({ type: 'conveyor', direction: 'east' }, { x: sourcePos.x + 1, y: sourcePos.y });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('place-subscriber');

    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.fixed.inset-0')).toBeNull();
    expect(onboarding.isMapInteractionAllowed({ x: 5, y: 5 })).toBe(true);
  });

  it('renders no darkened bands for a { spotlight: false } milestone, even though its anchor resolves', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const tools = TestBed.inject(BuildToolService);
    const engine = TestBed.inject(SimEngineService);
    const viewport = TestBed.inject(GameViewportService);
    viewport.register({
      gridCellRect: () => new DOMRect(200, 300, 40, 40),
    } as unknown as PixiGameApp);
    engine.state().economy.cash = 70;
    onboarding.dismiss('welcome');
    tools.select('of');
    TestBed.flushEffects();
    engine.place({ type: 'source', kind: 'of' }, STAGE1_MINES[0].position);
    engine.reconfigureSource(STAGE1_MINES[0].position, ['carbon', 'carbon']);
    TestBed.flushEffects();
    tools.select('conveyor');
    TestBed.flushEffects();
    // A disconnected pipe stub, with the Subscriber dropped onto the empty cell it points into —
    // far from the source (not merely diagonal to it, which `machinePorts` would still treat as
    // adjacent) so it's genuinely unreachable, and "wire it up" lingers instead of auto-completing.
    const strayPos = { x: 6, y: 0 };
    engine.place({ type: 'conveyor', direction: 'east' }, { x: strayPos.x - 1, y: strayPos.y });
    TestBed.flushEffects();
    engine.place({ type: 'subscriber' }, strayPos);
    TestBed.flushEffects();
    engine.addSubscriberFunction('next', 'sell');
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('connect-source-to-subscriber');

    const fixture = TestBed.createComponent(CoachMarkComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.bg-black\\/70').length).toBe(0);
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();
  });
});
