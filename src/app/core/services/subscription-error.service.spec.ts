import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SubscriptionErrorService } from './subscription-error.service';
import { SimEngineService } from './sim-engine.service';

const THROWN = 'sellIron cannot sell a sand packet';

function raise(engine: SimEngineService, message = THROWN): void {
  engine.events.next([
    { type: 'subscriptionErrored', packetId: 1, material: 'sand', message, report: message },
  ]);
}

function raiseUnhandled(engine: SimEngineService): void {
  engine.events.next([
    { type: 'subscriptionErrored', packetId: 1, material: 'sand', message: THROWN, report: null },
  ]);
}

describe('SubscriptionErrorService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('reports no fault on a board that has never thrown', () => {
    const errors = TestBed.inject(SubscriptionErrorService);

    expect(errors.message()).toBeNull();
    expect(errors.bannerVisible()).toBe(false);
  });

  it('holds on to the message an unhandled throw tore the subscription down with', () => {
    const engine = TestBed.inject(SimEngineService);
    const errors = TestBed.inject(SubscriptionErrorService);

    raise(engine);

    expect(errors.message()).toBe(THROWN);
    expect(errors.bannerVisible()).toBe(true);
  });

  it('ignores the teardown its own error announces, rather than clearing on it', () => {
    const engine = TestBed.inject(SimEngineService);
    const errors = TestBed.inject(SubscriptionErrorService);

    raise(engine);
    engine.subscriptionChanged.next({ subscribed: false });

    expect(errors.message()).toBe(THROWN);
  });

  it('clears once the player subscribes again', () => {
    const engine = TestBed.inject(SimEngineService);
    const errors = TestBed.inject(SubscriptionErrorService);
    raise(engine);

    engine.subscriptionChanged.next({ subscribed: true });

    expect(errors.message()).toBeNull();
  });

  it('clears once the player changes the layout to fix the cause', () => {
    const engine = TestBed.inject(SimEngineService);
    const errors = TestBed.inject(SubscriptionErrorService);
    raise(engine);

    engine.layoutChanged.next();

    expect(errors.message()).toBeNull();
  });

  it('keeps the fault standing after the banner is dismissed', () => {
    const engine = TestBed.inject(SimEngineService);
    const errors = TestBed.inject(SubscriptionErrorService);
    raise(engine);

    errors.dismiss();

    expect(errors.bannerVisible()).toBe(false);
    expect(errors.message()).toBe(THROWN);
  });

  it('shows the banner again for a fresh error after an earlier one was dismissed', () => {
    const engine = TestBed.inject(SimEngineService);
    const errors = TestBed.inject(SubscriptionErrorService);
    raise(engine);
    errors.dismiss();

    engine.subscriptionChanged.next({ subscribed: true });
    raise(engine, 'sellSand cannot sell an iron packet');

    expect(errors.bannerVisible()).toBe(true);
    expect(errors.message()).toBe('sellSand cannot sell an iron packet');
  });

  it('stays silent for a failure nothing was installed to report', () => {
    const engine = TestBed.inject(SimEngineService);
    const errors = TestBed.inject(SubscriptionErrorService);

    raiseUnhandled(engine);

    expect(errors.message()).toBeNull();
    expect(errors.bannerVisible()).toBe(false);
  });
});
