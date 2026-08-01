import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { StatusStripComponent } from './status-strip.component';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import { STAGE1_SOURCES } from '@sim/content/stage1-layout';
import type { SourceSpec } from '@sim/core/entities';
import { makeSource } from '@sim/content/sources';

function placeMachine(engine: SimEngineService, kind: 'map' | 'filter' | 'take') {
  engine.state().economy.cash = 500;
  const pos = { x: 5, y: 4 };
  engine.place({ type: 'conveyor', direction: 'east' }, pos);
  engine.place({ type: 'machine', kind }, pos);
  return pos;
}

describe('StatusStripComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows a placeholder when nothing is hovered or selected', () => {
    const fixture = TestBed.createComponent(StatusStripComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Hover a source');
  });

  it('shows a placeholder when hovering a non-source cell', () => {
    const ui = TestBed.inject(UiStateService);
    ui.hoveredPos.set({ x: 5, y: 5 });
    const fixture = TestBed.createComponent(StatusStripComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Hover a source');
  });

  it('shows the yield and one badge per distinct material for a pure source', () => {
    const ui = TestBed.inject(UiStateService);
    const engine = TestBed.inject(SimEngineService);
    const source: SourceSpec = makeSource({ x: 3, y: 3 }, [{ material: 'carbon', weight: 3 }]);
    engine.state().sources.push(source);
    ui.hoveredPos.set(source.position);
    const fixture = TestBed.createComponent(StatusStripComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Source');
    expect(text).toContain('Carbon');
    expect(fixture.nativeElement.querySelectorAll('app-material-icon')).toHaveLength(
      source.yields.length,
    );
  });

  it('says how much the source has left to give before the next unsubscribe refills it', () => {
    const ui = TestBed.inject(UiStateService);
    const engine = TestBed.inject(SimEngineService);
    const source: SourceSpec = makeSource({ x: 3, y: 3 }, [{ material: 'carbon', weight: 3 }], 24);
    source.extracted = 4;
    engine.state().sources.push(source);
    ui.hoveredPos.set(source.position);
    const fixture = TestBed.createComponent(StatusStripComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('20 of 24 left this subscription');
  });

  it('breaks a byproduct source down into a percentage per material', () => {
    const ui = TestBed.inject(UiStateService);
    const engine = TestBed.inject(SimEngineService);
    const source: SourceSpec = makeSource({ x: 3, y: 3 }, [
      { material: 'iron', weight: 4 },
      { material: 'slag', weight: 1 },
    ]);
    engine.state().sources.push(source);
    ui.hoveredPos.set(source.position);
    const fixture = TestBed.createComponent(StatusStripComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Source');
    expect(text).toContain('80% Iron');
    expect(text).toContain('20% Slag');
    expect(fixture.nativeElement.querySelectorAll('app-material-icon')).toHaveLength(
      source.yields.length,
    );
  });

  it('still shows the source breakdown once an observable is built there', () => {
    const engine = TestBed.inject(SimEngineService);
    const ui = TestBed.inject(UiStateService);
    const source = STAGE1_SOURCES[0];
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, source.position);
    ui.hoveredPos.set(source.position);
    const fixture = TestBed.createComponent(StatusStripComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Sand');
  });

  describe('selected machine config', () => {
    it('takes priority over a hovered source', () => {
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      const ui = TestBed.inject(UiStateService);
      const pos = placeMachine(engine, 'map');
      tools.selectCell(pos);
      ui.hoveredPos.set(STAGE1_SOURCES[0].position);
      const fixture = TestBed.createComponent(StatusStripComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('map');
      expect(fixture.nativeElement.textContent).not.toContain('Hover a source');
    });

    it('shows a hint to configure an unconfigured operator, with no inline controls — that happens on the map', () => {
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      const pos = placeMachine(engine, 'map');
      tools.selectCell(pos);
      const fixture = TestBed.createComponent(StatusStripComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('configure it on the map');
      expect(fixture.nativeElement.querySelector('select')).toBeNull();
      expect(fixture.nativeElement.querySelector('button')).toBeNull();
    });

    it('drops the configure hint once an operator has been configured', () => {
      const engine = TestBed.inject(SimEngineService);
      const tools = TestBed.inject(BuildToolService);
      const pos = placeMachine(engine, 'map');
      engine.reconfigureMachine(pos, { kind: 'map', recipeId: 'makeGlass' });
      tools.selectCell(pos);
      const fixture = TestBed.createComponent(StatusStripComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).not.toContain('configure it on the map');
    });
  });

  describe('hovering a live subscription’s function', () => {
    function liveSubscription(engine: SimEngineService) {
      const pos = { x: 5, y: 2 };
      engine.state().economy.cash = 500;
      engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
      engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
      engine.place({ type: 'subscriber' }, pos);
      engine.addSubscriberFunction('next', 'sellSand');
      engine.toggleSubscribe();
      return pos;
    }

    it('explains why the click will be refused, rather than letting it be a silent no-op', () => {
      const engine = TestBed.inject(SimEngineService);
      const ui = TestBed.inject(UiStateService);
      ui.hoveredPos.set(liveSubscription(engine));
      const fixture = TestBed.createComponent(StatusStripComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('Pull the plug');
    });

    it('says nothing once the subscription is torn down and the function is editable again', () => {
      const engine = TestBed.inject(SimEngineService);
      const ui = TestBed.inject(UiStateService);
      ui.hoveredPos.set(liveSubscription(engine));
      engine.toggleSubscribe();
      const fixture = TestBed.createComponent(StatusStripComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).not.toContain('Pull the plug');
    });
  });

  it('selecting an of observable shows no controls here — configuring it happens on the map', () => {
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    engine.state().economy.cash = 500;
    const pos = STAGE1_SOURCES[0].position;
    engine.place({ type: 'observable', kind: 'of' }, pos);
    tools.selectCell(pos);
    const fixture = TestBed.createComponent(StatusStripComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('select')).toBeNull();
  });
});
