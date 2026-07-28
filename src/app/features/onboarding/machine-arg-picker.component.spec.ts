import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MachineArgPickerComponent } from './machine-arg-picker.component';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { skipMilestonesBefore } from '@app/testing/onboarding';
import { STAGE1_SOURCES } from '@sim/content/stage1-layout';
import { JOIN_RECIPES, RECIPES } from '@sim/content/recipes';
import type { PixiGameApp } from '@render/pixi-app';

function placeMachine(
  engine: SimEngineService,
  kind: 'map' | 'filter' | 'take' | 'zip',
  pos = { x: 5, y: 4 },
): { x: number; y: number } {
  engine.state().economy.cash = 1000;
  engine.place({ type: 'conveyor', direction: 'east' }, pos);
  engine.place({ type: 'machine', kind }, pos);
  return pos;
}

describe('MachineArgPickerComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.inject(OnboardingService).dismiss('welcome');
  });

  it('renders nothing while no machine is selected', () => {
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
  });

  it('renders nothing when the selected cell is an observable, not a machine', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    engine.state().economy.cash = 500;
    const pos = STAGE1_SOURCES[0].position;
    engine.place({ type: 'observable', kind: 'of' }, pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
  });

  it('shows a recipe chip per available option for a map machine, none selected while unconfigured', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'map');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const chips = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLElement[];
    expect(chips).toHaveLength(2);
    expect(chips.every((c) => c.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('clicking a recipe chip configures the map machine and marks it selected', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'map');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const chips = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    const glassChip = chips.find((c) => c.textContent?.includes('sd'))!;
    glassChip.click();
    fixture.detectChanges();

    const machine = Object.values(engine.state().machines)[0];
    expect(machine.kind).toBe('map');
    if (machine.kind === 'map') expect(machine.config?.recipeId).toBe('makeGlass');
    expect(glassChip.getAttribute('aria-pressed')).toBe('true');
  });

  it('charges nothing extra for the cheapest recipe — already paid for at placement', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'map');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();
    const cashBefore = engine.state().economy.cash;

    const chips = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    chips.find((c) => c.textContent?.includes('sd'))!.click();

    expect(engine.state().economy.cash).toBe(cashBefore);
  });

  it('charges the extra delta for a pricier recipe', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'map');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();
    const cashBefore = engine.state().economy.cash;

    const chips = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    chips.find((c) => c.textContent?.includes('Si'))!.click();

    expect(engine.state().economy.cash).toBe(
      cashBefore - (RECIPES.makeSilicon.cost - RECIPES.makeGlass.cost),
    );
  });

  it('toggles filter materials on click, allowing more than one at once', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'filter');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const buttons = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    const ironButton = buttons.find((b) => b.textContent?.includes('Iron'))!;
    const carbonButton = buttons.find((b) => b.textContent?.includes('Carbon'))!;
    ironButton.click();
    fixture.detectChanges();
    carbonButton.click();
    fixture.detectChanges();

    const machine = Object.values(engine.state().machines)[0];
    expect(machine.kind).toBe('filter');
    if (machine.kind === 'filter') expect(machine.config?.allow).toEqual(['iron', 'carbon']);
  });

  it('shows a count chip per available option for a take machine and configures on click', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'take');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const chips = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    expect(chips).toHaveLength(9);
    chips.find((c) => c.textContent?.trim().startsWith('5'))!.click();
    fixture.detectChanges();

    const machine = Object.values(engine.state().machines)[0];
    expect(machine.kind).toBe('take');
    if (machine.kind === 'take') expect(machine.config?.count).toBe(5);
  });

  it('disables a recipe chip the player cannot afford the delta for', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'map');
    engine.state().economy.cash = RECIPES.makeSilicon.cost - RECIPES.makeGlass.cost - 1; // short of the upgrade delta
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const chips = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    const siliconChip = chips.find((c) => c.textContent?.includes('Si'))!;
    expect(siliconChip.disabled).toBe(true);
  });

  it('renders a full-screen backdrop and closes on click, without discarding the config', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'map');
    engine.reconfigureMachine(pos, { kind: 'map', recipeId: 'makeGlass' });
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const backdrop: HTMLButtonElement = fixture.nativeElement.querySelector('button.fixed.inset-0');
    backdrop.click();
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
    const machine = Object.values(engine.state().machines)[0];
    if (machine.kind === 'map') expect(machine.config?.recipeId).toBe('makeGlass');
  });

  it('pressing Escape closes the picker', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'map');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
  });

  it('stays hidden behind a blocking onboarding splash, then reopens once the splash is dismissed', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const onboarding = TestBed.inject(OnboardingService);
    skipMilestonesBefore(onboarding, 'operator-hallmark');
    const pos = placeMachine(engine, 'map');
    tools.selectCell(pos);
    expect(onboarding.active()?.id).toBe('operator-hallmark');
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();

    onboarding.dismiss('operator-hallmark');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).not.toBeNull();
  });

  it('positions itself just to the right of the machine cell, once the viewport is ready', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const viewport = TestBed.inject(GameViewportService);
    const pos = placeMachine(engine, 'map');
    const rect = new DOMRect(100, 200, 40, 40);
    viewport.register({ gridCellRect: () => rect } as unknown as PixiGameApp);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('[role="group"]');
    expect(parseFloat(panel.style.top)).toBe(rect.top);
    expect(parseFloat(panel.style.left)).toBe(rect.right + 4);
  });
});

describe('MachineArgPickerComponent, join recipes', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.inject(OnboardingService).dismiss('welcome');
  });

  it('shows a chip per join recipe for a zip machine, none selected while unconfigured', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'zip');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const chips = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLElement[];
    expect(chips).toHaveLength(Object.keys(JOIN_RECIPES).length);
    expect(chips.every((c) => c.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('clicking a join chip configures the zip machine and marks it selected', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'zip');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    const chip = fixture.nativeElement.querySelector('[role="group"] button') as HTMLButtonElement;
    chip.click();
    fixture.detectChanges();

    const machine = Object.values(engine.state().machines)[0];
    expect(machine.kind).toBe('zip');
    if (machine.kind === 'zip') expect(machine.config?.recipeId).toBe('makeSteel');
    expect(chip.getAttribute('aria-pressed')).toBe('true');
  });

  it('labels the popover as the join operator’s arguments', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeMachine(engine, 'zip');
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(MachineArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]').getAttribute('aria-label')).toBe(
      'zip() arguments',
    );
  });
});
