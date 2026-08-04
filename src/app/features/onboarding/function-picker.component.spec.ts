import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FunctionPickerComponent } from './function-picker.component';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import type { PixiGameApp } from '@render/pixi-app';
import { menuRowTop, submenuHeight } from './function-picker-placement';

describe('FunctionPickerComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders nothing while no picker target is set', () => {
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="menu"]')).toBeNull();
  });

  it('shows only the treasury, with no methods visible yet', () => {
    const ui = TestBed.inject(UiStateService);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const menu = fixture.nativeElement.querySelector('[role="menu"]');
    expect(menu.textContent).toContain('TreasuryService');
    expect(menu.textContent).not.toContain('MarketService');
    expect(fixture.nativeElement.querySelectorAll('[role="menuitem"]')).toHaveLength(1);
  });

  it('offers the audit rather than the treasury on the error column', () => {
    const ui = TestBed.inject(UiStateService);
    ui.functionPicker.set({ column: 'error', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('[role="menuitem"]');
    expect(trigger.textContent).toContain('AuditService');
    trigger.click();
    fixture.detectChanges();

    const menus = fixture.nativeElement.querySelectorAll('[role="menu"]');
    expect(menus[1].textContent).toContain('report()');
    expect(menus[1].textContent).not.toContain('deposit()');
  });

  it('offers nothing on the complete column, which has no methods yet', () => {
    const ui = TestBed.inject(UiStateService);
    ui.functionPicker.set({ column: 'complete', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('[role="menuitem"]')).toHaveLength(0);
  });

  it('opens a submenu offering deposit when TreasuryService is hovered or clicked', () => {
    const ui = TestBed.inject(UiStateService);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('[role="menuitem"]');
    trigger.click();
    fixture.detectChanges();

    const menus = fixture.nativeElement.querySelectorAll('[role="menu"]');
    expect(menus).toHaveLength(2);
    expect(menus[1].textContent).toContain('deposit()');
    expect(menus[1].textContent).not.toContain('sellSand');
  });

  it('adds the picked method to the target column and closes', () => {
    const ui = TestBed.inject(UiStateService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    ui.functionPicker.set({ column: 'next', pos: { x: 5, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('[role="menuitem"]');
    trigger.click();
    fixture.detectChanges();
    const items: NodeListOf<HTMLButtonElement> =
      fixture.nativeElement.querySelectorAll('[role="menuitem"]');
    items[1].click();

    expect(engine.state().subscriber?.functions.next).toEqual(['deposit']);
    expect(ui.functionPicker()).toBeNull();
  });

  it('swaps the installed method instead of appending when the target names a filled row', () => {
    const ui = TestBed.inject(UiStateService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'deposit');
    ui.functionPicker.set({ column: 'next', row: 0, pos: { x: 5, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('[role="menuitem"]');
    trigger.click();
    fixture.detectChanges();
    const items: NodeListOf<HTMLButtonElement> =
      fixture.nativeElement.querySelectorAll('[role="menuitem"]');
    items[1].click();

    expect(engine.state().subscriber?.functions.next).toEqual(['deposit']);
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

  it('flips above the target cell when there is no room for the menu below it', () => {
    const ui = TestBed.inject(UiStateService);
    const viewport = TestBed.inject(GameViewportService);
    const rect = new DOMRect(100, window.innerHeight - 30, 40, 40);
    viewport.register({ gridCellRect: () => rect } as unknown as PixiGameApp);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const menu: HTMLElement = fixture.nativeElement.querySelector('[role="menu"]');
    expect(parseFloat(menu.style.top)).toBeLessThan(rect.top);
  });

  it('anchors the submenu to its own row and keeps it on screen near the bottom of the map', () => {
    const ui = TestBed.inject(UiStateService);
    const viewport = TestBed.inject(GameViewportService);
    const rect = new DOMRect(100, window.innerHeight - 120, 40, 40);
    viewport.register({ gridCellRect: () => rect } as unknown as PixiGameApp);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('[role="menuitem"]');
    trigger.click();
    fixture.detectChanges();

    const menus: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('[role="menu"]');
    const menuTop = parseFloat(menus[0].style.top);
    const submenuTop = menuRowTop(menuTop, 0) + parseFloat(menus[1].style.top);
    expect(submenuTop).toBeGreaterThanOrEqual(menuTop);
    expect(submenuTop + submenuHeight(1)).toBeLessThanOrEqual(window.innerHeight);
  });

  it('keeps the submenu level with the menu when the whole list fits below', () => {
    const ui = TestBed.inject(UiStateService);
    const viewport = TestBed.inject(GameViewportService);
    viewport.register({
      gridCellRect: () => new DOMRect(100, 40, 40, 40),
    } as unknown as PixiGameApp);
    ui.functionPicker.set({ column: 'next', pos: { x: 2, y: 2 } });
    const fixture = TestBed.createComponent(FunctionPickerComponent);
    fixture.detectChanges();

    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('[role="menuitem"]');
    trigger.click();
    fixture.detectChanges();

    const menus: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('[role="menu"]');
    expect(parseFloat(menus[1].style.top)).toBe(0);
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
