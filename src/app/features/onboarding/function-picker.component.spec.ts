import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FunctionPickerComponent } from './function-picker.component';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import type { PixiGameApp } from '@render/pixi-app';

describe('FunctionPickerComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders nothing while no picker target is set', () => {
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="menu"]')).toBeNull();
  });

  it('lists the available functions once a target is set', () => {
    const ui = TestBed.inject(UiStateService);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const menu = fixture.nativeElement.querySelector('[role="menu"]');
    expect(menu.textContent).toContain('sell');
  });

  it('adds the picked function to the target column and closes', () => {
    const ui = TestBed.inject(UiStateService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    ui.functionPicker.set({ column: 'next', pos: { x: 5, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('[role="menuitem"]');
    button.click();

    expect(engine.state().subscriber?.functions.next).toEqual(['sell']);
    expect(ui.functionPicker()).toBeNull();
  });

  it('closes without adding anything on Escape', () => {
    const ui = TestBed.inject(UiStateService);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(ui.functionPicker()).toBeNull();
  });

  it('falls back to the top-left corner when the viewport has no rect for the cell', () => {
    const ui = TestBed.inject(UiStateService);
    const viewport = TestBed.inject(GameViewportService);
    viewport.register({ gridCellRect: () => null } as unknown as PixiGameApp);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const menu: HTMLElement = fixture.nativeElement.querySelector('[role="menu"]');
    expect(parseFloat(menu.style.top)).toBe(0);
    expect(parseFloat(menu.style.left)).toBe(0);
  });

  it('positions itself just below the target cell, once the viewport is ready', () => {
    const ui = TestBed.inject(UiStateService);
    const viewport = TestBed.inject(GameViewportService);
    const rect = new DOMRect(100, 200, 40, 40);
    viewport.register({ gridCellRect: () => rect } as unknown as PixiGameApp);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const menu: HTMLElement = fixture.nativeElement.querySelector('[role="menu"]');
    expect(parseFloat(menu.style.top)).toBe(rect.bottom + 4);
    expect(parseFloat(menu.style.left)).toBe(rect.left);
  });
});
