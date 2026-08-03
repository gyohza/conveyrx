import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObservableArgPickerComponent } from './observable-arg-picker.component';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { skipMilestonesBefore } from '@app/testing/onboarding';
import { STAGE1_SOURCES } from '@sim/content/stage1-layout';
import { intervalPeriodCost, ofSlotCost } from '@sim/content/economy';
import { CREATION_KINDS } from '@sim/content/creation-kinds';
import { ticksToMs } from '@sim/content/timing';
import type { PixiGameApp } from '@render/pixi-app';

const PURE_MINE_POS = STAGE1_SOURCES[0].position;
const PERIODS = CREATION_KINDS.interval.availablePeriodTicks!;

function placeInterval(engine: SimEngineService, pos = PURE_MINE_POS): void {
  engine.state().economy.cash = 5000;
  engine.place({ type: 'observable', kind: 'interval' }, pos);
}

function placeOfObservable(
  engine: SimEngineService,
  pos = PURE_MINE_POS,
): { x: number; y: number } {
  engine.state().economy.cash = 500;
  engine.place({ type: 'observable', kind: 'of' }, pos);
  return pos;
}

/** Stage 1 only ships the pure Sand Dune, so a byproduct source has to be dressed in by hand. */
function placeOfOnMixedSource(engine: SimEngineService): { x: number; y: number } {
  engine.state().economy.cash = 500;
  engine.state().sources[0].yields = [
    { material: 'iron', weight: 4 },
    { material: 'slag', weight: 1 },
  ];
  engine.place({ type: 'observable', kind: 'of' }, PURE_MINE_POS);
  return PURE_MINE_POS;
}

describe('ObservableArgPickerComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.inject(OnboardingService).dismiss('welcome');
  });

  it('renders nothing while no observable is selected', () => {
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
  });

  it('renders nothing when the selected cell is a machine, not an observable', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    engine.state().economy.cash = 500;
    const pos = { x: 5, y: 4 };
    engine.place({ type: 'conveyor', direction: 'east' }, pos);
    engine.place({ type: 'machine', kind: 'map' }, pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
  });

  it('renders no filled slots and the first slot price on a freshly-placed of observable', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('[role="group"] > span')).toHaveLength(0);
    const buyButton = fixture.nativeElement.querySelector(
      'button:not(.fixed)',
    ) as HTMLButtonElement;
    expect(buyButton.textContent).toContain(`Ƶ${ofSlotCost(0)}`);
  });

  it('renders a full-screen backdrop behind the panel while open', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button.fixed.inset-0')).toBeTruthy();
  });

  it('clicking the backdrop closes the picker without touching the bought args', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    engine.buyObservableSlot(pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    const backdrop: HTMLButtonElement = fixture.nativeElement.querySelector('button.fixed.inset-0');
    backdrop.click();
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
    expect(Object.values(engine.state().observables)[0].slotCosts).toEqual([ofSlotCost(0)]);
  });

  it('pressing Escape closes the picker', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
  });

  it('buying a slot immediately charges the listed price and adds an argument', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();
    const cashBefore = engine.state().economy.cash;

    const buyButton = fixture.nativeElement.querySelector(
      'button:not(.fixed)',
    ) as HTMLButtonElement;
    buyButton.click();
    fixture.detectChanges();

    const observable = Object.values(engine.state().observables)[0];
    expect(observable.slotCosts).toEqual([ofSlotCost(0)]);
    expect(observable.sequence).toEqual([]); // nothing is drawn until it emits
    expect(engine.state().economy.cash).toBe(cashBefore - ofSlotCost(0));
    expect(fixture.nativeElement.querySelectorAll('[role="group"] > span')).toHaveLength(1);
    expect(buyButton.textContent).toContain(`Ƶ${ofSlotCost(1)}`);
  });

  it('disables the buy button once the next slot is unaffordable', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    engine.state().economy.cash = ofSlotCost(0) - 1;
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    const buyButton = fixture.nativeElement.querySelector(
      'button:not(.fixed)',
    ) as HTMLButtonElement;
    expect(buyButton.disabled).toBe(true);
  });

  it('only ever shows a remove affordance on the most recently bought slot', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    engine.buyObservableSlot(pos);
    engine.buyObservableSlot(pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    const removeButtons = fixture.nativeElement.querySelectorAll(
      '[role="group"] > span button',
    ) as NodeListOf<HTMLButtonElement>;
    expect(removeButtons).toHaveLength(1);
    expect(removeButtons[0].getAttribute('aria-label')).toContain(
      `Ƶ${(ofSlotCost(1) * 0.7).toFixed(2)}`,
    );
  });

  it('removing the last slot refunds 70% of what it cost and drops the argument', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    engine.buyObservableSlot(pos);
    engine.buyObservableSlot(pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();
    const cashBefore = engine.state().economy.cash;

    const removeButton = fixture.nativeElement.querySelector(
      '[role="group"] > span button',
    ) as HTMLButtonElement;
    removeButton.click();
    fixture.detectChanges();

    const observable = Object.values(engine.state().observables)[0];
    expect(observable.slotCosts).toEqual([ofSlotCost(0)]);
    expect(engine.state().economy.cash).toBeCloseTo(cashBefore + ofSlotCost(1) * 0.7, 10);
  });

  it('shows a two-tone uncertain icon for a slot on a byproduct source, not a chosen material', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfOnMixedSource(engine);
    engine.buyObservableSlot(pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    const icon = fixture.nativeElement.querySelector('app-uncertain-material-icon');
    expect(icon).toBeTruthy();
    expect(icon.getAttribute('aria-label')).toBe('Not drawn yet — 80% Iron, 20% Slag');
    const fills = [...icon.querySelectorAll('path')].map((path: SVGPathElement) =>
      path.getAttribute('fill'),
    );
    expect(new Set(fills).size).toBe(2);
  });

  it('swaps the uncertain icon for what the source actually drew, once the slot has emitted', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfOnMixedSource(engine);
    engine.buyObservableSlot(pos);
    const observable = Object.values(engine.state().observables)[0];
    observable.sequence.push('slag');
    observable.cursor = 1;
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-uncertain-material-icon')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('app-material-icon').getAttribute('aria-label'),
    ).toBe('Slag');
  });

  it('settles a slot on a single-yield source immediately, since there is nothing to roll', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfObservable(engine);
    engine.buyObservableSlot(pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-uncertain-material-icon')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('app-material-icon').getAttribute('aria-label'),
    ).toBe('Sand');
  });

  it('stays hidden behind a blocking onboarding splash, then reopens once the splash is dismissed', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const onboarding = TestBed.inject(OnboardingService);
    skipMilestonesBefore(onboarding, 'operator-hallmark');
    const pos = placeOfObservable(engine);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 5, y: 4 });
    engine.place({ type: 'machine', kind: 'map' }, { x: 5, y: 4 });
    tools.selectCell(pos);
    expect(onboarding.active()?.id).toBe('operator-hallmark');
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();

    onboarding.dismiss('operator-hallmark');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).not.toBeNull();
  });

  it('renders nothing for a from observable, which has no argument to set', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    engine.state().economy.cash = 5000;
    engine.place({ type: 'observable', kind: 'from' }, PURE_MINE_POS);
    tools.selectCell(PURE_MINE_POS);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
  });

  it('offers one priced chip per available period on an interval, and no slot-buy button', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    placeInterval(engine);
    tools.selectCell(PURE_MINE_POS);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    const chips: HTMLButtonElement[] = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ];
    expect(chips).toHaveLength(PERIODS.length);
    for (const [i, ticks] of PERIODS.entries()) {
      expect(chips[i].textContent).toContain(`${ticksToMs(ticks)}ms`);
      expect(chips[i].textContent).toContain(`Ƶ${intervalPeriodCost(ticks)}`);
      expect(chips[i].getAttribute('aria-pressed')).toBe('false');
    }
  });

  it('charges the period and marks the chosen chip pressed', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    placeInterval(engine);
    tools.selectCell(PURE_MINE_POS);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();
    const cashBefore = engine.state().economy.cash;

    const chips: HTMLButtonElement[] = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ];
    chips[1].click();
    fixture.detectChanges();

    expect(engine.state().economy.cash).toBeCloseTo(
      cashBefore - intervalPeriodCost(PERIODS[1]),
      10,
    );
    expect(Object.values(engine.state().observables)[0].periodTicks).toBe(PERIODS[1]);
    const pressed = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    expect(pressed[1].getAttribute('aria-pressed')).toBe('true');
  });

  it('disables a faster period the player cannot afford the upgrade to', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    placeInterval(engine);
    engine.setObservablePeriod(PURE_MINE_POS, Math.max(...PERIODS));
    engine.state().economy.cash = 0;
    tools.selectCell(PURE_MINE_POS);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    const chips: HTMLButtonElement[] = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ];
    const fastest = chips[PERIODS.indexOf(Math.min(...PERIODS))];
    const slowest = chips[PERIODS.indexOf(Math.max(...PERIODS))];
    expect(fastest.disabled).toBe(true);
    expect(slowest.disabled).toBe(false); // already paid for; re-picking it costs nothing
  });

  describe('wiring completion to a channel', () => {
    function placeSubject(engine: SimEngineService, pos = { x: 5, y: 4 }) {
      engine.state().economy.cash = 5000;
      engine.place({ type: 'subject' }, pos);
      return Object.values(engine.state().subjects)[0];
    }

    function chipNamed(fixture: { nativeElement: HTMLElement }, name: string): HTMLButtonElement {
      const chips = [
        ...fixture.nativeElement.querySelectorAll<HTMLButtonElement>('[role="group"] button'),
      ];
      const match = chips.find((c) => c.textContent?.trim() === name);
      if (!match) throw new Error(`no chip named "${name}"`);
      return match;
    }

    it('offers a chip per channel on the board, none of them pressed to begin with', () => {
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      placeSubject(engine);
      placeSubject(engine, { x: 6, y: 4 });
      placeOfObservable(engine);
      tools.selectCell(PURE_MINE_POS);
      const fixture = TestBed.createComponent(ObservableArgPickerComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('completes to');
      expect(chipNamed(fixture, 'a$').getAttribute('aria-pressed')).toBe('false');
      expect(chipNamed(fixture, 'b$').getAttribute('aria-pressed')).toBe('false');
    });

    it('wires the observable to the chip it is given, free of charge', () => {
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      const subject = placeSubject(engine);
      placeOfObservable(engine);
      tools.selectCell(PURE_MINE_POS);
      const fixture = TestBed.createComponent(ObservableArgPickerComponent);
      fixture.detectChanges();
      const cashBefore = engine.state().economy.cash;

      chipNamed(fixture, 'a$').click();
      fixture.detectChanges();

      expect(Object.values(engine.state().observables)[0].completesTo).toBe(subject.id);
      expect(engine.state().economy.cash).toBe(cashBefore);
      expect(chipNamed(fixture, 'a$').getAttribute('aria-pressed')).toBe('true');
    });

    it('unwires when the pressed chip is clicked again', () => {
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      placeSubject(engine);
      placeOfObservable(engine);
      tools.selectCell(PURE_MINE_POS);
      const fixture = TestBed.createComponent(ObservableArgPickerComponent);
      fixture.detectChanges();

      chipNamed(fixture, 'a$').click();
      fixture.detectChanges();
      chipNamed(fixture, 'a$').click();
      fixture.detectChanges();

      expect(Object.values(engine.state().observables)[0].completesTo).toBeNull();
    });

    it('opens for a from observable — which has no arguments of its own — once a channel exists', () => {
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      engine.state().economy.cash = 5000;
      engine.place({ type: 'observable', kind: 'from' }, PURE_MINE_POS);
      tools.selectCell(PURE_MINE_POS);
      const fixture = TestBed.createComponent(ObservableArgPickerComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();

      placeSubject(engine);
      fixture.detectChanges();

      expect(chipNamed(fixture, 'a$')).toBeTruthy();
    });
  });

  it('positions itself just to the right of the observable cell, once the viewport is ready', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const viewport = TestBed.inject(GameViewportService);
    const pos = placeOfObservable(engine);
    const rect = new DOMRect(100, 200, 40, 40);
    viewport.register({ gridCellRect: () => rect } as unknown as PixiGameApp);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(ObservableArgPickerComponent);
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('[role="group"]');
    expect(parseFloat(panel.style.top)).toBe(rect.top);
    expect(parseFloat(panel.style.left)).toBe(rect.right + 4);
  });
});
