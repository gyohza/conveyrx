import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SourceArgPickerComponent } from './source-arg-picker.component';
import { BuildToolService } from '../../core/services/build-tool.service';
import { GameViewportService } from '../../core/services/game-viewport.service';
import { SimEngineService } from '../../core/services/sim-engine.service';
import { STAGE1_MINES } from '@sim/content/stage1-layout';
import type { PixiGameApp } from '@render/pixi-app';

function placeOfSource(engine: SimEngineService): { x: number; y: number } {
  engine.state().economy.cash = 500;
  const pos = STAGE1_MINES[0].position;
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

    const tiles = fixture.nativeElement.querySelectorAll('[role="group"] button');
    expect(tiles).toHaveLength(STAGE1_MINES[0].sequence.length);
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
    engine.reconfigureSource(pos, ['carbon', 'ice']);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const backdrop: HTMLButtonElement = fixture.nativeElement.querySelector('button.fixed.inset-0');
    backdrop.click();
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="group"]')).toBeNull();
    expect(Object.values(engine.state().sources)[0].sequence).toEqual(['carbon', 'ice']);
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

  it('appends a clicked tile as the next argument, in click order', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    tiles[0].click(); // carbon
    fixture.detectChanges();
    tiles[2].click(); // ice
    fixture.detectChanges();

    const source = Object.values(engine.state().sources)[0];
    expect(source.sequence).toEqual(['carbon', 'ice']);
  });

  it('clicking a selected tile again removes it and shifts later args down', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    engine.reconfigureSource(pos, ['carbon', 'ice']);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    tiles[0].click(); // untoggle the first carbon (index 0)
    fixture.detectChanges();

    const source = Object.values(engine.state().sources)[0];
    expect(source.sequence).toEqual(['ice']);
  });

  it('marks selected tiles as pressed, with a badge for their argument position', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    const pos = placeOfSource(engine);
    engine.reconfigureSource(pos, ['ice', 'carbon']);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(SourceArgPickerComponent);
    fixture.detectChanges();

    const tiles = [
      ...fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ] as HTMLButtonElement[];
    // sequence is [carbon, carbon, ice, ice]; ['ice', 'carbon'] greedily matches ice@2, carbon@0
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
});
