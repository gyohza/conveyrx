import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { RxLogService } from './rx-log.service';
import { SimEngineService } from './sim-engine.service';
import { STAGE1_SINK_POS, STAGE1_SOURCES } from '@sim/content/stage1-layout';
import type { SubscriberErrorMethodName } from '@sim/content/market';
import { createPort } from '@sim/core/port';

describe('RxLogService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('invites building an observable when the board is empty', () => {
    const log = TestBed.inject(RxLogService);

    expect(log.code()).toContain('of');
  });

  it('shows the fresh declaration for a placed observable, with no activity yet', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    const log = TestBed.inject(RxLogService);

    expect(log.code()).toContain('const sand$ = from(');
    expect(log.code()).not.toContain('.subscribe(');
  });

  it("declares an 'of' observable with the of() operator, not from()", () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    const pos = STAGE1_SOURCES[0].position;
    engine.place({ type: 'observable', kind: 'of' }, pos);
    engine.buyObservableSlot(pos);
    engine.buyObservableSlot(pos);
    const log = TestBed.inject(RxLogService);

    expect(log.code()).toContain('const sand$ = of(');
    expect(log.code()).not.toContain('from(');
  });

  it('appends a `let sub = ...subscribe(...)` line the first time an observable is switched on', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    const log = TestBed.inject(RxLogService);

    engine.toggleSubscribe();

    expect(log.code()).toContain('let sub = sand$.subscribe(');
  });

  it('appends an unsubscribe() line when the observable is switched back off', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    const log = TestBed.inject(RxLogService);

    engine.toggleSubscribe(); // on
    engine.toggleSubscribe(); // off

    expect(log.code()).toContain('sub.unsubscribe();');
  });

  it('fans one shared subscribe/unsubscribe out to every observable on the board', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    const log = TestBed.inject(RxLogService);

    const state = engine.state();
    const secondId = state.nextEntityId++;
    state.observables[secondId] = {
      id: secondId,
      position: { x: 5, y: 5 },
      kind: 'from',
      sequence: [],
      slotCosts: [],
      yields: [{ material: 'iron', weight: 1 }],
      periodTicks: null,
      cursor: 0,
      ticksSinceLastSpawn: 0,
      completed: false,
      completesTo: null,
      output: createPort(1),
    };

    engine.toggleSubscribe();
    const subscribedLines = log
      .code()
      .split('\n')
      .filter((l) => l.includes('.subscribe('));
    expect(subscribedLines).toHaveLength(2);

    engine.toggleSubscribe();
    const unsubscribedLines = log
      .code()
      .split('\n')
      .filter((l) => l.includes('.unsubscribe()'));
    expect(unsubscribedLines).toHaveLength(2);
  });

  it('reassigns without `let` on a second subscription, keeping the first line intact too', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    const log = TestBed.inject(RxLogService);

    engine.toggleSubscribe(); // on (let)
    engine.toggleSubscribe(); // off
    engine.toggleSubscribe(); // on again (reassign)

    const lines = log.code().split('\n');
    expect(lines).toContain('let sub = sand$.subscribe();');
    expect(lines).toContain('sub = sand$.subscribe();');
  });

  it('clears the activity log — but keeps the fresh declaration — once the layout changes', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    const log = TestBed.inject(RxLogService);
    engine.toggleSubscribe();
    expect(log.code()).toContain('.subscribe(');

    engine.place({ type: 'conveyor', direction: 'east' }, { x: 5, y: 1 });

    expect(log.code()).not.toContain('.subscribe(');
    expect(log.code()).toContain('const sand$ = from(');
  });

  it('resets the first-subscribe `let` behavior for an observable built again after a layout change', () => {
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    const sourcePos = STAGE1_SOURCES[0].position;
    engine.place({ type: 'observable', kind: 'from' }, sourcePos);
    const log = TestBed.inject(RxLogService);
    engine.toggleSubscribe(); // on
    engine.toggleSubscribe(); // off, before tearing the observable down

    engine.erase(sourcePos);
    engine.place({ type: 'observable', kind: 'from' }, sourcePos);
    engine.toggleSubscribe(); // on again, for the newly built observable

    expect(log.code()).toContain('let sub = sand$.subscribe(');
  });

  describe('an errored subscription', () => {
    function buildErroringRig(
      engine: SimEngineService,
      errorColumn: SubscriberErrorMethodName[] = [],
    ): void {
      engine.state().economy.cash = 1000;
      engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
      engine.place(
        { type: 'conveyor', direction: 'east' },
        { x: STAGE1_SINK_POS.x - 1, y: STAGE1_SINK_POS.y },
      );
      engine.place({ type: 'subscriber' }, STAGE1_SINK_POS);
      engine.addSubscriberFunction('next', 'deposit');
      engine.state().subscriber!.functions.error = [...errorColumn];
      engine.toggleSubscribe();

      const state = engine.state();
      const sink = Object.values(state.sinks)[0];
      const packetId = state.nextPacketId++;
      state.packets[packetId] = { id: packetId, material: 'sand', bornTick: 0 };
      sink.input.queue.push(packetId);
    }

    it('logs the error that tore it down, not an unsubscribe() that never happened', () => {
      const engine = TestBed.inject(SimEngineService);
      const log = TestBed.inject(RxLogService);
      buildErroringRig(engine);

      engine.tick();

      expect(log.code()).toContain('deposit cannot accept a sand packet');
      expect(log.code()).not.toContain('sub.unsubscribe();');
    });

    it('calls a failure nobody was listening for uncaught, which is what it is', () => {
      const engine = TestBed.inject(SimEngineService);
      const log = TestBed.inject(RxLogService);
      buildErroringRig(engine);

      engine.tick();

      expect(log.code()).toContain('// Uncaught Error: deposit cannot accept a sand packet');
    });

    it('credits the installed handler instead, once the error column has one', () => {
      const engine = TestBed.inject(SimEngineService);
      const log = TestBed.inject(RxLogService);
      buildErroringRig(engine, ['report']);

      engine.tick();

      expect(log.code()).toContain('// error: deposit cannot accept a sand packet');
      expect(log.code()).toContain('AuditService.report(err)');
      expect(log.code()).not.toContain('Uncaught');
    });

    it('logs a plain unsubscribe again once the player restarts the stream by hand', () => {
      const engine = TestBed.inject(SimEngineService);
      const log = TestBed.inject(RxLogService);
      buildErroringRig(engine);
      engine.tick();

      engine.toggleSubscribe(); // on again, after the error
      engine.toggleSubscribe(); // off, by hand this time

      expect(log.code()).toContain('sub.unsubscribe();');
    });
  });
});
