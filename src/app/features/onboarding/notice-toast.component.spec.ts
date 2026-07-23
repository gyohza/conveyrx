import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NoticeToastComponent } from './notice-toast.component';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { STAGE1_MINES, STAGE1_SINK_POS } from '@sim/content/stage1-layout';

describe('NoticeToastComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  /** Drives the game past the entire walkthrough arc, to the first notice-intensity milestone. */
  function reachSlagNotice(): void {
    const onboarding = TestBed.inject(OnboardingService);
    const tools = TestBed.inject(BuildToolService);
    const engine = TestBed.inject(SimEngineService);
    const sourcePos = STAGE1_MINES[0].position;
    engine.state().economy.cash = 40;
    onboarding.dismiss('welcome');
    tools.select('of');
    TestBed.flushEffects();
    engine.place({ type: 'source', kind: 'of' }, sourcePos);
    engine.buySourceSlot(sourcePos);
    engine.buySourceSlot(sourcePos);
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
    onboarding.dismiss('unsubscribe-hallmark');
    engine.place({ type: 'machine', kind: 'map' }, { x: sourcePos.x + 1, y: sourcePos.y });
    TestBed.flushEffects();
    onboarding.dismiss('operator-hallmark');
    engine.events.next([{ type: 'packetSold', packetId: 1, material: 'slag' }]);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('slag-reaches-subscriber');
  }

  it('renders nothing while the active milestone is walkthrough-intensity', () => {
    const fixture = TestBed.createComponent(NoticeToastComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
  });

  it('renders the notice title and body once a notice-intensity milestone is active', () => {
    reachSlagNotice();
    const fixture = TestBed.createComponent(NoticeToastComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('That one was worthless');
    expect(text).toContain('Slag sells for less than nothing');
  });

  it('never blocks the page — no fixed backdrop, only the toast itself accepts pointer events', () => {
    reachSlagNotice();
    const fixture = TestBed.createComponent(NoticeToastComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.fixed.inset-0')).toBeNull();
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    const toast: HTMLElement = fixture.nativeElement.querySelector('[role="status"]');
    expect(toast.classList.contains('pointer-events-auto')).toBe(true);
  });

  it('dismissing the toast advances to the next pending milestone', () => {
    reachSlagNotice();
    const fixture = TestBed.createComponent(NoticeToastComponent);
    fixture.detectChanges();
    const onboarding = TestBed.inject(OnboardingService);

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    button.click();
    fixture.detectChanges();

    expect(onboarding.active()?.id).not.toBe('slag-reaches-subscriber');
  });

  it('hides the dismiss button for a notice that completes itself by player action', () => {
    reachSlagNotice();
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.dismiss('slag-reaches-subscriber');
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.materialSaleCounts.slag = 2;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 3 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('filter-unlocked');

    const fixture = TestBed.createComponent(NoticeToastComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });
});
