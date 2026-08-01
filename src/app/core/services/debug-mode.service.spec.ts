import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEBUG_MODE_AVAILABLE, DebugModeService } from './debug-mode.service';
import { SimEngineService } from './sim-engine.service';
import { DEBUG_CASH } from '@sim/content/debug-state';
import { START_CASH } from '@sim/content/economy';
import { FINAL_GRID } from '@sim/content/stage1-layout';

describe('DebugModeService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('is off to begin with', () => {
    expect(TestBed.inject(DebugModeService).enabled()).toBe(false);
  });

  it('hands over a fully-unlocked map when turned on', () => {
    const debug = TestBed.inject(DebugModeService);
    const engine = TestBed.inject(SimEngineService);

    debug.toggle();

    expect(debug.enabled()).toBe(true);
    expect(engine.state().economy.cash).toBe(DEBUG_CASH);
    expect(engine.state().grid).toEqual(FINAL_GRID);
  });

  it('gives the real game back when turned off', () => {
    const debug = TestBed.inject(DebugModeService);
    const engine = TestBed.inject(SimEngineService);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 3, y: 1 });
    const cashBefore = engine.state().economy.cash;

    debug.toggle();
    debug.toggle();

    expect(debug.enabled()).toBe(false);
    expect(engine.state().economy.cash).toBe(cashBefore);
    expect(Object.keys(engine.state().conveyors)).toHaveLength(1);
  });

  it('reports itself available under a dev build', () => {
    expect(TestBed.inject(DebugModeService).available).toBe(true);
  });

  describe('outside a dev build', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [{ provide: DEBUG_MODE_AVAILABLE, useValue: false }],
      });
    });

    it('reports itself unavailable', () => {
      expect(TestBed.inject(DebugModeService).available).toBe(false);
    });

    it('refuses to turn on, so a production bundle can never reach the sandbox', () => {
      const debug = TestBed.inject(DebugModeService);
      const engine = TestBed.inject(SimEngineService);

      debug.toggle();

      expect(debug.enabled()).toBe(false);
      expect(engine.state().economy.cash).toBe(START_CASH);
    });
  });
});
