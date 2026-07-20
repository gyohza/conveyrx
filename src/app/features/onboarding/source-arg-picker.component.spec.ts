import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SourceArgPickerComponent } from './source-arg-picker.component';
import { BuildToolService } from '../../core/services/build-tool.service';
import { GameViewportService } from '../../core/services/game-viewport.service';
import { SimEngineService } from '../../core/services/sim-engine.service';
import { STAGE1_MINES } from '@sim/content/stage1-layout';
import type { PixiGameApp } from '@render/pixi-app';
import type { MaterialId } from '@sim/content/materials';

/**
 * The picker's test fixtures need a mine with more than one material to exercise
 * duplicate/varied-tile behavior — stage 1's real mines are all single-material (see
 * `stage1-layout.ts`), so this overwrites the copied mine spec `createStage1State` produces
 * (a deep copy, not the shared `STAGE1_MINES` export) rather than relying on real stage data.
 */
const MIXED_YIELD: MaterialId[] = ['carbon', 'carbon', 'iron', 'iron'];

function placeOfSource(engine: SimEngineService): { x: number; y: number } {
  engine.state().economy.cash = 500;
  const pos = STAGE1_MINES[0].position;
  engine.state().mines[0].sequence = [...MIXED_YIELD];
  engine.place({ type: 'source', kind: 'of' }, pos);
  return pos;
}

describe('SourceArgPickerComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders nothing while no source is selected', () => {
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
  });

  it('renders nothing when the selected cell is a machine, not a source', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    engine.state().economy.cash = 500;
    const pos = { x: 5, y: 4 };
    engine.place({ type: 'conveyor', direction: 'east' }, pos);
    engine.place({ type: 'machine', kind: 'map' }, pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
  });

  it('lists one tile per unit the mine yields, including duplicates', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]');
    expect(tiles).toHaveLength(MIXED_YIELD.length);
  });

  it('renders a full-screen backdrop behind the panel while open', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button.fixed.inset-0')).toBeTruthy();
  });

  it('clicking the backdrop closes the picker and keeps the chosen args', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    engine.reconfigureSource(pos, ['carbon', 'iron']);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const backdrop: HTMLButtonElement = fixture.nativeElement.querySelector('button.fixed.inset-0');
    backdrop.click();
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
    expect(Object.values(engine.state().sources)[0].sequence).toEqual(['carbon', 'iron']);
  });

  it('pressing Escape closes the picker', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
  });

  it('appends a clicked tile as the next argument, in click order, once saved', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]'),
    ] as HTMLButtonElement[];
    tiles[0].click(); // carbon
    fixture.detectChanges();
    tiles[2].click(); // iron
    fixture.detectChanges();

    // Toggling alone is a local draft — nothing is committed until Save.
    expect(Object.values(engine.state().sources)[0].sequence).toEqual([]);

    (
      fixture.nativeElement.querySelector('[aria-label="Save values"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    const source = Object.values(engine.state().sources)[0];
    expect(source.sequence).toEqual(['carbon', 'iron']);
    expect(tools.selectedCell()).toBeNull();
  });

  it('clicking a selected tile again removes it, and Save shifts later args down', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    engine.reconfigureSource(pos, ['carbon', 'iron']);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]'),
    ] as HTMLButtonElement[];
    tiles[0].click(); // untoggle the first carbon (index 0)
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('[aria-label="Save values"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    const source = Object.values(engine.state().sources)[0];
    expect(source.sequence).toEqual(['iron']);
  });

  it('discards an in-progress toggle when the cross button is clicked instead of Save', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    engine.reconfigureSource(pos, ['carbon']);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]'),
    ] as HTMLButtonElement[];
    tiles[2].click(); // add iron to the draft, but never save
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('[aria-label="Discard changes"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
    expect(Object.values(engine.state().sources)[0].sequence).toEqual(['carbon']);
  });

  it('discards an in-progress toggle on Escape, same as the cross button', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]'),
    ] as HTMLButtonElement[];
    tiles[0].click();
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
    expect(Object.values(engine.state().sources)[0].sequence).toEqual([]);
  });

  it('discards an in-progress toggle when the backdrop is clicked, same as the cross button', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]'),
    ] as HTMLButtonElement[];
    tiles[0].click();
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button.fixed.inset-0') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
    expect(Object.values(engine.state().sources)[0].sequence).toEqual([]);
  });

  it('starts a fresh draft from the already-saved args each time the picker reopens on the same cell', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    engine.reconfigureSource(pos, ['carbon']);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    let tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]'),
    ] as HTMLButtonElement[];
    tiles[2].click(); // draft iron in, but cancel instead of saving
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('[aria-label="Discard changes"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    tools.selectCell(pos);
    fixture.detectChanges();
    tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]'),
    ] as HTMLButtonElement[];
    expect(tiles[0].getAttribute('aria-pressed')).toBe('true');
    expect(tiles[2].getAttribute('aria-pressed')).toBe('false');
  });

  it('marks selected tiles as pressed, with a badge for their argument position', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    engine.reconfigureSource(pos, ['iron', 'carbon']);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button[aria-pressed]'),
    ] as HTMLButtonElement[];
    // sequence is [carbon, carbon, iron, iron]; ['iron', 'carbon'] greedily matches iron@2, carbon@0
    expect(tiles[2].getAttribute('aria-pressed')).toBe('true');
    expect(tiles[2].textContent).toContain('1');
    expect(tiles[0].getAttribute('aria-pressed')).toBe('true');
    expect(tiles[0].textContent).toContain('2');
    expect(tiles[1].getAttribute('aria-pressed')).toBe('false');
  });

  it('positions itself just to the right of the source cell, once the viewport is ready', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const viewport = TestBed.inject(GameViewportService);
    const pos = placeOfSource(engine);
    const rect = new DOMRect(100, 200, 40, 40);
    viewport.register({ gridCellRect: () => rect } as unknown as PixiGameApp);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('[role="group"]');
    expect(parseFloat(panel.style.top)).toBe(rect.top);
    expect(parseFloat(panel.style.left)).toBe(rect.right + 4);
  });

  it('keeps the save and discard buttons in one non-wrapping group, so they can never split apart across rows', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const actions: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="picker-actions"]',
    );
    expect(actions.querySelector('[aria-label="Save values"]')).not.toBeNull();
    expect(actions.querySelector('[aria-label="Discard changes"]')).not.toBeNull();
  });
});
