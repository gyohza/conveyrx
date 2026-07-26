import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ToolbarComponent } from './toolbar.component';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import type { PixiGameApp } from '@render/pixi-app';
import type { GridPos } from '@sim/core/types';
import { SETUP_HALLMARK_ID } from '@app/content/milestones';
import { MACHINE_DEFS } from '@sim/content/machine-defs';
import { OF_PLACEMENT_COST } from '@sim/content/economy';
import { RECIPES } from '@sim/content/recipes';
import { SOURCE_KINDS } from '@sim/content/source-kinds';
import { STAGE1_MINES } from '@sim/content/stage1-layout';
import { FILTER_UNLOCK_SLAG_SALE_COUNT } from '@sim/content/unlock-gates';

function pressKey(key: string): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

function findButton(fixture: ComponentFixture<ToolbarComponent>, text: string): HTMLButtonElement {
  const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
  const match = [...buttons].find((b) => b.textContent?.includes(text));
  if (!match) throw new Error(`no button containing "${text}"`);
  return match;
}

function findToolButtonHost(
  fixture: ComponentFixture<ToolbarComponent>,
  text: string,
): HTMLElement {
  const hosts = [...(fixture.nativeElement as HTMLElement).querySelectorAll('app-tool-button')];
  const match = hosts.find((h) => h.textContent?.includes(text));
  if (!match) throw new Error(`no tool button containing "${text}"`);
  return match as HTMLElement;
}

describe('ToolbarComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders every tool, grouped into Tools, Creation, and Operators sections', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.peakCash = RECIPES.makeGlass.cost;
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const text = element.textContent ?? '';
    expect(text).toContain('Cursor');
    expect(text).toContain('Erase');
    expect(text).toContain(SOURCE_KINDS.of.label);
    expect(text).toContain(`Ƶ${OF_PLACEMENT_COST}`);
    expect(text).toContain('map');
    expect(text).toContain(`Ƶ${RECIPES.makeGlass.cost}`);

    const headings = [...element.querySelectorAll('h2')].map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Tools', 'Creation', 'Operators']);
  });

  it('explains the "source" RxJS terminology via a tooltip instead of the category name', () => {
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const sourceButton = findButton(fixture, SOURCE_KINDS.of.label);
    expect(sourceButton.title.toLowerCase()).toContain('source');
  });

  it('does not render a rotate control', () => {
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('rotate');
  });

  it('renders above a coach-mark spotlight band (z-30), so its buttons stay reachable mid-tutorial', () => {
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const nav = (fixture.nativeElement as HTMLElement).querySelector('nav');
    expect(nav?.className).toMatch(/\bz-(3[1-9]|[4-9]\d|\d{3,})\b|z-\[3[1-9]\]/);
  });

  it('ignores a click on a build-tool button — placing it is drag-only', () => {
    const tools = TestBed.inject(BuildToolService);
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const ofButton = findButton(fixture, SOURCE_KINDS.of.label);
    ofButton.click();
    fixture.detectChanges();

    expect(tools.tool()).toBeNull();
    expect(ofButton.getAttribute('aria-pressed')).toBe('false');
  });

  it('ignores a click on the erase button — erase is drag-only like build tools', () => {
    const tools = TestBed.inject(BuildToolService);
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const eraseButton = findButton(fixture, 'Erase');
    eraseButton.click();
    fixture.detectChanges();

    expect(tools.tool()).toBeNull();
    expect(eraseButton.getAttribute('aria-pressed')).toBe('false');
  });

  it('the cursor tool is pressed by default and deselects any active selection on click', () => {
    const tools = TestBed.inject(BuildToolService);
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const cursorButton = findButton(fixture, 'Cursor');
    expect(cursorButton.getAttribute('aria-pressed')).toBe('true');

    tools.selectCell({ x: 1, y: 1 });
    fixture.detectChanges();

    cursorButton.click();
    fixture.detectChanges();

    expect(tools.selectedCell()).toBeNull();
    expect(cursorButton.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows a discoverable letter hotkey badge on tools that have one, and a pointer cursor everywhere', () => {
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const cursorButton = findButton(fixture, 'Cursor');
    expect(cursorButton.textContent?.toUpperCase()).toContain('C');
    expect(cursorButton.className).toContain('cursor-pointer');
  });

  it('shows no hotkey badge on a drag-only build tool, since a key press must never arm it', () => {
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const ofHost = findToolButtonHost(fixture, SOURCE_KINDS.of.label);
    expect(ofHost.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('disables tools the player cannot afford', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.peakCash = RECIPES.makeGlass.cost;
    engine.state().economy.cash = 0;
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    const mapButton = [...buttons].find((b) => b.textContent?.includes('map'))!;
    expect(mapButton.disabled).toBe(true);
  });

  describe('progressive operator unlock', () => {
    it('hides an operator the player has never been able to afford', () => {
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      const element = fixture.nativeElement as HTMLElement;
      expect(element.textContent).not.toContain('filter');
      expect(element.textContent).not.toContain('take');
    });

    it('reveals filter once slag has sold enough times, and never hides it again', () => {
      const engine = TestBed.inject(SimEngineService);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      engine.state().economy.materialSaleCounts.slag = FILTER_UNLOCK_SLAG_SALE_COUNT;
      engine.state().economy.cash = 1000;
      engine.tick();
      fixture.detectChanges();
      expect(findButton(fixture, 'filter').disabled).toBe(false);

      engine.state().economy.cash = 0;
      engine.tick();
      fixture.detectChanges();

      expect(findButton(fixture, 'filter').disabled).toBe(true);
    });
  });

  it('shows a docs link for an operator, opening in a new tab without also selecting the tool', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    engine.state().economy.cash = 1000;
    engine.state().economy.peakCash = 1000;
    engine.state().economy.materialSaleCounts.slag = FILTER_UNLOCK_SLAG_SALE_COUNT;
    const fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    const filterHost = findToolButtonHost(fixture, 'filter');
    const link = filterHost.querySelector('a') as HTMLAnchorElement;
    expect(link.href).toContain('rxjs.dev');
    expect(link.target).toBe('_blank');

    link.click();
    expect(tools.tool()).toBeNull();
  });

  describe('keyboard shortcuts', () => {
    it('only cursor responds to hotkeys, case-insensitively — all tools are drag-only', () => {
      const tools = TestBed.inject(BuildToolService);
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000; // enough to afford every tool, including source
      engine.state().economy.peakCash = 100;
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      pressKey('o');
      expect(tools.tool()).toBeNull();
      pressKey('f');
      expect(tools.tool()).toBeNull();
      pressKey('m');
      expect(tools.tool()).toBeNull();
      pressKey('e');
      expect(tools.tool()).toBeNull();

      pressKey('c');
      expect(tools.tool()).toBeNull();
      pressKey('Escape');
      expect(tools.tool()).toBeNull();
    });

    it('erases the selected cell with Delete or Backspace, and clears the selection', () => {
      const tools = TestBed.inject(BuildToolService);
      const engine = TestBed.inject(SimEngineService);
      engine.place({ type: 'conveyor', direction: 'east' }, { x: 2, y: 2 });
      tools.selectCell({ x: 2, y: 2 });
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      pressKey('Delete');

      expect(Object.values(engine.state().conveyors)).toHaveLength(0);
      expect(tools.selectedCell()).toBeNull();
    });

    it('refuses to erase the source with Delete/Backspace while onboarding setup is still in progress', () => {
      const tools = TestBed.inject(BuildToolService);
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      engine.place({ type: 'source', kind: 'from' }, STAGE1_MINES[0].position);
      tools.selectCell(STAGE1_MINES[0].position);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      pressKey('Delete');

      expect(Object.values(engine.state().sources)).toHaveLength(1);
      expect(tools.selectedCell()).toEqual(STAGE1_MINES[0].position);
    });

    it('erases the source with Delete/Backspace once onboarding setup has completed', () => {
      const tools = TestBed.inject(BuildToolService);
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      engine.place({ type: 'source', kind: 'from' }, STAGE1_MINES[0].position);
      TestBed.inject(OnboardingService).dismiss(SETUP_HALLMARK_ID);
      tools.selectCell(STAGE1_MINES[0].position);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      pressKey('Delete');

      expect(Object.values(engine.state().sources)).toHaveLength(0);
      expect(tools.selectedCell()).toBeNull();
    });

    it('does nothing on Delete/Backspace when nothing is selected', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place({ type: 'conveyor', direction: 'east' }, { x: 2, y: 2 });
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      expect(() => pressKey('Backspace')).not.toThrow();
      expect(Object.values(engine.state().conveyors)).toHaveLength(1);
    });

    it('Escape clears an active selection before it would otherwise be a no-op', () => {
      const tools = TestBed.inject(BuildToolService);
      tools.selectCell({ x: 1, y: 1 });
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      pressKey('Escape');

      expect(tools.selectedCell()).toBeNull();
    });
  });

  describe('dragging a creation tool onto the grid', () => {
    function registerViewport(cell: GridPos | null): void {
      TestBed.inject(GameViewportService).register({
        cellAtClientPoint: () => cell,
      } as unknown as PixiGameApp);
    }

    function startDrag(fixture: ComponentFixture<ToolbarComponent>, label: string): void {
      findButton(fixture, label).dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true }),
      );
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 60 }));
      fixture.detectChanges();
    }

    it('a press-and-drag past the threshold starts a drag with a ghost, without selecting the tool', () => {
      const tools = TestBed.inject(BuildToolService);
      const ui = TestBed.inject(UiStateService);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, SOURCE_KINDS.of.label);

      expect(ui.toolbarDrag()?.kind).toBe('of');
      expect(tools.tool()).toBeNull();
      const ghost = (fixture.nativeElement as HTMLElement).querySelector(
        '.pointer-events-none.fixed',
      );
      expect(ghost).toBeTruthy();
    });

    it('a press that never crosses the threshold starts no drag', () => {
      const ui = TestBed.inject(UiStateService);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      findButton(fixture, SOURCE_KINDS.of.label).dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true }),
      );
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 12, clientY: 12 }));
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 12, clientY: 12 }));

      expect(ui.toolbarDrag()).toBeNull();
    });

    it('dropping on the mine builds the source there, still with no tool armed', () => {
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      registerViewport(STAGE1_MINES[0].position);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, SOURCE_KINDS.of.label);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      const sources = Object.values(engine.state().sources);
      expect(sources).toHaveLength(1);
      expect(sources[0].kind).toBe('of');
      expect(tools.tool()).toBeNull();
    });

    it('dropping of opens its value picker on the freshly-placed cell', () => {
      const tools = TestBed.inject(BuildToolService);
      registerViewport(STAGE1_MINES[0].position);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, SOURCE_KINDS.of.label);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      expect(tools.selectedCell()).toEqual(STAGE1_MINES[0].position);
    });

    it('dropping on a cell with no mine builds nothing and clears the drag', () => {
      const engine = TestBed.inject(SimEngineService);
      const ui = TestBed.inject(UiStateService);
      registerViewport({ x: 4, y: 2 });
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, SOURCE_KINDS.of.label);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));
      fixture.detectChanges();

      expect(Object.values(engine.state().sources)).toHaveLength(0);
      expect(ui.toolbarDrag()).toBeNull();
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('.pointer-events-none.fixed'),
      ).toBeNull();
    });

    it('dropping outside the canvas entirely builds nothing', () => {
      const engine = TestBed.inject(SimEngineService);
      const ui = TestBed.inject(UiStateService);
      registerViewport(null);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, SOURCE_KINDS.of.label);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      expect(Object.values(engine.state().sources)).toHaveLength(0);
      expect(ui.toolbarDrag()).toBeNull();
    });

    it('the ghost follows the pointer as it moves', () => {
      const ui = TestBed.inject(UiStateService);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, SOURCE_KINDS.of.label);
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 250 }));

      expect(ui.toolbarDrag()).toEqual({ kind: 'of', x: 300, y: 250 });
    });
  });

  describe('dragging an operator onto the grid', () => {
    const PIPE_POS = { x: STAGE1_MINES[0].position.x + 1, y: STAGE1_MINES[0].position.y };

    function registerViewport(cell: GridPos | null): void {
      TestBed.inject(GameViewportService).register({
        cellAtClientPoint: () => cell,
      } as unknown as PixiGameApp);
    }

    function makeOperatorsAffordable(): void {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 500;
      engine.state().economy.peakCash = 500;
    }

    function layPipe(): void {
      TestBed.inject(SimEngineService).place({ type: 'conveyor', direction: 'east' }, PIPE_POS);
    }

    function startDrag(fixture: ComponentFixture<ToolbarComponent>, label: string): void {
      findButton(fixture, label).dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true }),
      );
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 60 }));
      fixture.detectChanges();
    }

    it('a press-and-drag past the threshold starts a drag with a ghost, without selecting the tool', () => {
      makeOperatorsAffordable();
      const tools = TestBed.inject(BuildToolService);
      const ui = TestBed.inject(UiStateService);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, MACHINE_DEFS.map.label);

      expect(ui.toolbarDrag()?.kind).toBe('map');
      expect(tools.tool()).toBeNull();
      const ghost = (fixture.nativeElement as HTMLElement).querySelector(
        '.pointer-events-none.fixed',
      );
      expect(ghost?.textContent).toContain(MACHINE_DEFS.map.label);
    });

    it('dropping on an existing pipe segment builds the operator there, still with no tool armed', () => {
      makeOperatorsAffordable();
      layPipe();
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      registerViewport(PIPE_POS);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, MACHINE_DEFS.map.label);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      const machines = Object.values(engine.state().machines);
      expect(machines).toHaveLength(1);
      expect(machines[0].kind).toBe('map');
      expect(tools.tool()).toBeNull();
    });

    it('dropping an operator selects the freshly-placed cell, opening its arg picker', () => {
      makeOperatorsAffordable();
      layPipe();
      const tools = TestBed.inject(BuildToolService);
      registerViewport(PIPE_POS);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, MACHINE_DEFS.map.label);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      expect(tools.selectedCell()).toEqual(PIPE_POS);
    });

    it('dropping on a cell with no pipe builds nothing and clears the drag', () => {
      makeOperatorsAffordable();
      const engine = TestBed.inject(SimEngineService);
      const ui = TestBed.inject(UiStateService);
      registerViewport({ x: 4, y: 2 });
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, MACHINE_DEFS.map.label);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));
      fixture.detectChanges();

      expect(Object.values(engine.state().machines)).toHaveLength(0);
      expect(ui.toolbarDrag()).toBeNull();
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('.pointer-events-none.fixed'),
      ).toBeNull();
    });

    it('works for other operator kinds too, e.g. filter', () => {
      makeOperatorsAffordable();
      layPipe();
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.materialSaleCounts.slag = FILTER_UNLOCK_SLAG_SALE_COUNT;
      registerViewport(PIPE_POS);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture, MACHINE_DEFS.filter.label);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      const machines = Object.values(engine.state().machines);
      expect(machines).toHaveLength(1);
      expect(machines[0].kind).toBe('filter');
    });
  });

  describe('dragging erase onto the grid', () => {
    function registerViewport(cell: GridPos | null): void {
      TestBed.inject(GameViewportService).register({
        cellAtClientPoint: () => cell,
      } as unknown as PixiGameApp);
    }

    function startDrag(fixture: ComponentFixture<ToolbarComponent>): void {
      findButton(fixture, 'Erase').dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true }),
      );
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 60 }));
      fixture.detectChanges();
    }

    it('a press-and-drag past the threshold starts a drag with an "Erase" ghost', () => {
      const ui = TestBed.inject(UiStateService);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture);

      expect(ui.toolbarDrag()?.kind).toBe('erase');
      const ghost = (fixture.nativeElement as HTMLElement).querySelector(
        '.pointer-events-none.fixed',
      );
      expect(ghost?.textContent).toContain('Erase');
    });

    it('dropping on an existing conveyor erases it', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 4 });
      registerViewport({ x: 4, y: 4 });
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      expect(Object.values(engine.state().conveyors)).toHaveLength(0);
    });

    it('dropping on an empty cell erases nothing', () => {
      const engine = TestBed.inject(SimEngineService);
      registerViewport({ x: 4, y: 4 });
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      expect(Object.values(engine.state().conveyors)).toHaveLength(0);
      expect(Object.values(engine.state().machines)).toHaveLength(0);
      expect(Object.values(engine.state().sources)).toHaveLength(0);
    });

    it('refuses to erase the source during onboarding setup', () => {
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      engine.place({ type: 'source', kind: 'from' }, STAGE1_MINES[0].position);
      registerViewport(STAGE1_MINES[0].position);
      const fixture = TestBed.createComponent(ToolbarComponent);
      fixture.detectChanges();

      startDrag(fixture);
      document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

      expect(Object.values(engine.state().sources)).toHaveLength(1);
    });
  });
});
