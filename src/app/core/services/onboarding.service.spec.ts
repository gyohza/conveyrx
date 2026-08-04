import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { DebugModeService } from './debug-mode.service';
import { OnboardingService } from './onboarding.service';
import { SimEngineService } from './sim-engine.service';
import { STAGE1_GRID, STAGE1_SOURCES, STAGE1_SINK_POS } from '@sim/content/stage1-layout';
import { loadSeenIds } from './onboarding-save';

/** Clears whatever notices the run's earnings happen to open, down to the one under test. */
function dismissUntil(onboarding: OnboardingService, id: string): void {
  for (let i = 0; i < 20; i++) {
    const active = onboarding.active();
    if (!active || active.id === id) return;
    onboarding.dismiss(active.id);
    TestBed.flushEffects();
  }
}

const SOURCE_POS = STAGE1_SOURCES[0].position;
/** Where the Subscriber gets dropped once its pipe run reaches this far — same row as the observable. */
const SUBSCRIBER_POS = { x: STAGE1_SINK_POS.x, y: SOURCE_POS.y };
/** Further along the same row — reachable by extending the same straight pipe run. */
const STRAY_SUBSCRIBER_POS = { x: SUBSCRIBER_POS.x + 1, y: SOURCE_POS.y };

/** Lays a straight run of pipes from the source up to (default: one cell short of the Subscriber's target, leaving it empty and fed by the last segment). */
function connectObservableToSink(
  engine: SimEngineService,
  endX: number = SUBSCRIBER_POS.x - 1,
): void {
  for (let x = SOURCE_POS.x + 1; x <= endX; x++) {
    engine.place({ type: 'conveyor', direction: 'east' }, { x, y: SOURCE_POS.y });
  }
}

/** The tile that turns goods into proceeds — without one in the line nothing ever sells. */
function placeSellingOperator(engine: SimEngineService): void {
  const pos = { x: SOURCE_POS.x + 1, y: SOURCE_POS.y };
  engine.place({ type: 'machine', kind: 'switchMap' }, pos);
  engine.reconfigureMachine(pos, { kind: 'switchMap', method: 'sellSand' });
  TestBed.flushEffects();
}

/** Drops the Subscriber onto the empty cell an already-laid pipe run points into, and wires up sell. */
function placeSubscriber(engine: SimEngineService): void {
  engine.place({ type: 'subscriber' }, SUBSCRIBER_POS);
  TestBed.flushEffects();
  engine.addSubscriberFunction('next', 'deposit');
  TestBed.flushEffects();
  placeSellingOperator(engine);
}

/**
 * Places an observable, lays a stray pipe stub that never actually reaches the observable, then drops the
 * Subscriber onto the empty cell it points into — placed, but not yet wired up, so "wire it up"
 * lingers instead of auto-completing. Connectable afterward by calling `connectObservableToSink(engine,
 * STRAY_SUBSCRIBER_POS.x)`.
 */
function placeDisconnectedSubscriber(engine: SimEngineService): void {
  const onboarding = TestBed.inject(OnboardingService);
  engine.state().economy.cash = 90;
  onboarding.dismiss('welcome');
  engine.place({ type: 'observable', kind: 'of' }, SOURCE_POS);
  engine.buyObservableSlot(SOURCE_POS);
  engine.buyObservableSlot(SOURCE_POS);
  TestBed.flushEffects();
  engine.place(
    { type: 'conveyor', direction: 'east' },
    { x: STRAY_SUBSCRIBER_POS.x - 1, y: STRAY_SUBSCRIBER_POS.y },
  );
  TestBed.flushEffects();
  engine.place({ type: 'subscriber' }, STRAY_SUBSCRIBER_POS);
  TestBed.flushEffects();
  engine.addSubscriberFunction('next', 'deposit');
  TestBed.flushEffects();
}

/** Runs every step of the scripted setup arc up to (not including) subscribing. */
function runUpToSubscribing(): void {
  const onboarding = TestBed.inject(OnboardingService);
  const engine = TestBed.inject(SimEngineService);
  // Enough for the arc's own build plus the selling operator, and still under map()'s price so the
  // operator unlocks stay shut.
  engine.state().economy.cash = 55;
  onboarding.dismiss('welcome');
  engine.place({ type: 'observable', kind: 'of' }, SOURCE_POS);
  engine.buyObservableSlot(SOURCE_POS);
  engine.buyObservableSlot(SOURCE_POS);
  TestBed.flushEffects();
  connectObservableToSink(engine);
  TestBed.flushEffects();
  placeSubscriber(engine);
}

function subscribeObservable(): void {
  const engine = TestBed.inject(SimEngineService);
  engine.toggleSubscribe();
  TestBed.flushEffects();
}

describe('OnboardingService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows welcome as the active milestone on a fresh game', () => {
    const onboarding = TestBed.inject(OnboardingService);

    expect(onboarding.active()?.id).toBe('welcome');
  });

  it('walks the full scripted setup arc in order, with no manual dismiss for action steps', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 40;

    onboarding.dismiss('welcome');
    expect(onboarding.active()?.id).toBe('place-observable');

    engine.place({ type: 'observable', kind: 'of' }, SOURCE_POS);
    engine.buyObservableSlot(SOURCE_POS);
    engine.buyObservableSlot(SOURCE_POS);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('lay-pipe');

    connectObservableToSink(engine);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('place-subscriber'); // laying pipe alone doesn't advance it

    engine.place({ type: 'subscriber' }, SUBSCRIBER_POS);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('add-sell-function');

    engine.addSubscriberFunction('next', 'deposit');
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('place-selling-operator');

    placeSellingOperator(engine);
    expect(onboarding.active()?.id).toBe('observable-subscribed');

    expect(onboarding.isSetupComplete()).toBe(false);
    subscribeObservable();
    expect(onboarding.active()?.id).toBe('flowing');
    expect(onboarding.isSetupComplete()).toBe(true);
  });

  it('keeps the sim paused for the entire scripted setup arc', () => {
    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.shouldPauseSim()).toBe(true);
  });

  it('flags a blocking splash only for a walkthrough milestone with no anchor', () => {
    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.active()?.id).toBe('welcome');
    expect(onboarding.isBlockingSplashActive()).toBe(true);

    onboarding.dismiss('welcome');
    expect(onboarding.active()?.id).toBe('place-observable');
    expect(onboarding.isBlockingSplashActive()).toBe(false);
  });

  it('unpauses the sim once no milestone is active, post-setup', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.dismiss('flowing');

    expect(onboarding.active()).toBeNull();
    expect(onboarding.shouldPauseSim()).toBe(false);
  });

  it('pauses the sim for a default, read-and-dismiss milestone even after setup', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    engine.state().economy.saleCount += 1;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 0 });
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('first-cash');
    expect(onboarding.shouldPauseSim()).toBe(true);
  });

  it('pauses the sim for "flowing", "observable-exhausted", and "force-unsubscribe" too', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);

    expect(onboarding.active()?.id).toBe('flowing');
    expect(onboarding.shouldPauseSim()).toBe(true);

    onboarding.dismiss('flowing');
    const observableId = Object.values(engine.state().observables)[0].id;
    engine.state().observables[observableId].cursor =
      engine.state().observables[observableId].slotCosts.length;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 1 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('observable-exhausted');
    expect(onboarding.shouldPauseSim()).toBe(true);

    onboarding.dismiss('observable-exhausted');
    expect(onboarding.active()?.id).toBe('force-unsubscribe');
    expect(onboarding.shouldPauseSim()).toBe(true);
  });

  it('does not darken the path so the player can actually watch packets flow', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.active()?.id).toBe('flowing');

    expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(true);
    expect(onboarding.isMapInteractionAllowed(STAGE1_SINK_POS)).toBe(true);
  });

  it('shows first-cash once a sale happens, then observable-exhausted once the batch runs dry', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    engine.state().economy.saleCount += 1;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 0 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('first-cash');

    onboarding.dismiss('first-cash');
    const observableId = Object.values(engine.state().observables)[0].id;
    engine.state().observables[observableId].cursor =
      engine.state().observables[observableId].slotCosts.length;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 1 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('observable-exhausted');

    onboarding.dismiss('observable-exhausted');
    expect(onboarding.active()?.id).toBe('force-unsubscribe');

    engine.toggleSubscribe();
    TestBed.flushEffects();
    expect(onboarding.active()?.id).not.toBe('force-unsubscribe');
  });

  it('withholds observable-exhausted until the last in-flight packet reaches the subscriber', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    const observableId = Object.values(engine.state().observables)[0].id;
    engine.state().observables[observableId].cursor =
      engine.state().observables[observableId].slotCosts.length;
    const packetId = engine.state().nextPacketId++;
    engine.state().packets[packetId] = { id: packetId, material: 'carbon', bornTick: 0 };
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 1 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).not.toBe('observable-exhausted');

    delete engine.state().packets[packetId];
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('observable-exhausted');
  });

  it('shows the slag notice once a slag packet is sold, and never again after dismissal', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    onboarding.dismiss('unsubscribe-hallmark');

    engine.events.next([{ type: 'packetSold', packetId: 1, material: 'iron' }]);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).not.toBe('slag-reaches-subscriber');

    engine.events.next([{ type: 'packetSold', packetId: 2, material: 'slag' }]);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('slag-reaches-subscriber');

    onboarding.dismiss('slag-reaches-subscriber');
    TestBed.flushEffects();
    expect(onboarding.active()?.id).not.toBe('slag-reaches-subscriber');
  });

  it('raises the error walkthrough as soon as a sell method rejects a packet', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);

    expect(onboarding.active()?.id).not.toBe('subscription-errored');

    engine.events.next([
      {
        type: 'subscriptionErrored',
        packetId: 1,
        material: 'sand',
        message: 'sellIron cannot sell a sand packet',
        report: null,
      },
    ]);
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('subscription-errored');

    onboarding.dismiss('subscription-errored');
    TestBed.flushEffects();
    expect(onboarding.active()?.id).not.toBe('subscription-errored');
  });

  it('congratulates the player the first time they ever unsubscribe', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    engine.toggleSubscribe();
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('unsubscribe-hallmark');
  });

  it('forgets a prior unsubscribe after reset, so a fresh playthrough must earn the hallmark again', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    engine.toggleSubscribe();
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('unsubscribe-hallmark');
    onboarding.dismiss('unsubscribe-hallmark');

    engine.resetGame();
    onboarding.reset();
    runUpToSubscribing();
    subscribeObservable();
    onboarding.dismiss('flowing');
    TestBed.flushEffects();

    expect(onboarding.active()?.id).not.toBe('unsubscribe-hallmark');
  });

  it('shows "unsubscribe it" only once, even if the same drained observable leaks again later', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    const observableId = Object.values(engine.state().observables)[0].id;
    engine.state().observables[observableId].cursor =
      engine.state().observables[observableId].slotCosts.length;
    // An arbitrary placement elsewhere, just to force a fresh state signal — the corner is always
    // empty and clear of any machine/observable ports, regardless of the source/sink layout.
    engine.place(
      { type: 'conveyor', direction: 'east' },
      { x: STAGE1_GRID.width - 1, y: STAGE1_GRID.height - 1 },
    );
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('observable-exhausted');
    onboarding.dismiss('observable-exhausted');
    expect(onboarding.active()?.id).toBe('force-unsubscribe');

    engine.toggleSubscribe();
    TestBed.flushEffects();
    expect(loadSeenIds().has('force-unsubscribe')).toBe(true);

    engine.toggleSubscribe();
    TestBed.flushEffects();

    expect(onboarding.active()?.id).not.toBe('force-unsubscribe');
  });

  it('completes map-unlocked once map is dragged straight onto a pipe', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    engine.toggleSubscribe();
    TestBed.flushEffects();
    onboarding.dismiss('unsubscribe-hallmark');
    engine.state().economy.cash = 500;
    engine.state().economy.peakCash = 500;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('map-unlocked');

    engine.place({ type: 'machine', kind: 'map' }, { x: SOURCE_POS.x + 2, y: SOURCE_POS.y });
    TestBed.flushEffects();

    expect(onboarding.active()?.id).not.toBe('map-unlocked');
    expect(loadSeenIds().has('map-unlocked')).toBe(true);
  });

  it('congratulates the player on placing their first operator', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    // Real players see unsubscribe-hallmark earlier, well before operators unlock.
    onboarding.dismiss('unsubscribe-hallmark');
    engine.state().economy.cash = 500;
    engine.state().economy.peakCash = 500;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();

    engine.place({ type: 'machine', kind: 'map' }, { x: SOURCE_POS.x + 2, y: SOURCE_POS.y });
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('operator-hallmark');
  });

  it('suggests map as soon as it is affordable, even while an observable is still actively subscribed', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    engine.state().economy.cash = 500;
    engine.state().economy.peakCash = 500;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('map-unlocked');
  });

  it('keeps pointing at map once peak cash has reached its cost, even if live cash drops back down', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    engine.state().economy.cash = 500;
    engine.state().economy.peakCash = 500;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('map-unlocked');

    engine.state().economy.cash = 0;
    engine.tick();
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('map-unlocked');
  });

  it("omits milestones that haven't triggered yet from the log", () => {
    const onboarding = TestBed.inject(OnboardingService);

    const ids = onboarding.log().map((m) => m.id);

    expect(ids).toContain('welcome');
    expect(ids).not.toContain('observable-exhausted');
  });

  it('keeps a milestone in the log once seen, even if it stops being triggered', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    engine.toggleSubscribe();
    engine.toggleSubscribe();

    const entry = onboarding.log().find((m) => m.id === 'flowing');
    expect(entry).toBeDefined();
    expect(entry?.seen).toBe(true);
  });

  it('does not persist a mid-group step, so a reload restarts the whole group from its first step', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 40;
    onboarding.dismiss('welcome');
    engine.place({ type: 'observable', kind: 'of' }, SOURCE_POS);
    engine.buyObservableSlot(SOURCE_POS);
    engine.buyObservableSlot(SOURCE_POS);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('lay-pipe');
    expect(loadSeenIds().has('place-observable')).toBe(false);

    TestBed.resetTestingModule();
    const onboardingAfterReload = TestBed.inject(OnboardingService);

    expect(onboardingAfterReload.active()?.id).toBe('place-observable');
  });

  it("persists the whole group once its hallmark completes, so a later reload doesn't repeat it", () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.active()?.id).toBe('flowing');

    TestBed.resetTestingModule();
    const onboardingAfterReload = TestBed.inject(OnboardingService);

    expect(onboardingAfterReload.active()?.id).toBe('flowing');
    expect(onboardingAfterReload.isSetupComplete()).toBe(true);
    for (const id of [
      'place-observable',
      'lay-pipe',
      'place-subscriber',
      'connect-observable-to-subscriber',
      'observable-subscribed',
    ]) {
      expect(loadSeenIds().has(id)).toBe(true);
    }
  });

  it('does not skip "wire it up" just because the player subscribed before actually connecting a pipe', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    placeDisconnectedSubscriber(engine);

    expect(onboarding.active()?.id).toBe('connect-observable-to-subscriber');

    // Subscribe early, with the Subscriber placed but no pipe actually reaching it — the engine
    // allows this even though nothing can flow. "Wire it up" must still block; it is not an
    // ephemeral step, so a later step's condition being true must never supersede it.
    subscribeObservable();
    expect(onboarding.active()?.id).toBe('connect-observable-to-subscriber');

    connectObservableToSink(engine, STRAY_SUBSCRIBER_POS.x);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('place-selling-operator');

    placeSellingOperator(engine);

    expect(onboarding.active()?.id).toBe('flowing');
  });

  it('skips re-requiring earlier scripted steps once later ones are already satisfied by saved game state', () => {
    runUpToSubscribing();
    // Reload happens right after the Subscriber is placed but before subscribing: the group's
    // hallmark (observable-subscribed) hasn't completed, so nothing persisted — yet every earlier
    // step is already implied by the saved game state and must not be re-requested.
    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.active()?.id).toBe('observable-subscribed');

    TestBed.resetTestingModule();
    const onboardingAfterReload = TestBed.inject(OnboardingService);
    TestBed.flushEffects();

    expect(onboardingAfterReload.active()?.id).toBe('observable-subscribed');
  });

  it('refuses to let the observable be erased before onboarding setup completes', () => {
    const onboarding = TestBed.inject(OnboardingService);

    expect(onboarding.canEraseObservable()).toBe(false);

    runUpToSubscribing();
    subscribeObservable();
    expect(onboarding.canEraseObservable()).toBe(true);
  });

  it('refuses to let the observable be subscribed until the Subscriber is placed and wired up', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 40;
    onboarding.dismiss('welcome');
    engine.place({ type: 'observable', kind: 'of' }, SOURCE_POS);
    TestBed.flushEffects();

    expect(onboarding.canSubscribe()).toBe(false);

    connectObservableToSink(engine);
    TestBed.flushEffects();
    expect(onboarding.canSubscribe()).toBe(false); // pipe run exists, but no Subscriber yet

    placeSubscriber(engine);
    expect(onboarding.canSubscribe()).toBe(true);
  });

  it('lets subscribing happen freely once onboarding setup has completed', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);

    expect(onboarding.canSubscribe()).toBe(true);
  });

  it("locks map interaction to the active milestone's grid anchor", () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 40;
    onboarding.dismiss('welcome');
    engine.place({ type: 'observable', kind: 'of' }, SOURCE_POS);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('configure-observable');

    expect(onboarding.isMapInteractionAllowed(SOURCE_POS)).toBe(true);
    expect(onboarding.isMapInteractionAllowed({ x: 9, y: 9 })).toBe(false);
  });

  it('locks out the whole map for a milestone anchored to a DOM element instead of a grid cell', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    engine.state().economy.saleCount += 1;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 0 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('first-cash');

    expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(false);
    expect(onboarding.isMapInteractionAllowed(STAGE1_SOURCES[0].position)).toBe(false);
  });

  it('never locks the map for a notice-intensity milestone, even one anchored to a DOM element', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    // Real players see unsubscribe-hallmark earlier, well before operators unlock.
    onboarding.dismiss('unsubscribe-hallmark');
    engine.state().economy.cash = 500;
    engine.state().economy.peakCash = 500;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();
    onboarding.dismiss('operator-hallmark');
    engine.place({ type: 'machine', kind: 'filter' }, { x: SOURCE_POS.x + 2, y: SOURCE_POS.y });
    TestBed.flushEffects();
    // Selling happens in the pipe now, so this run actually earns — which opens several unlock
    // notices that are not what this test is about.
    dismissUntil(onboarding, 'filter-placed');
    expect(onboarding.active()?.id).toBe('filter-placed');
    expect(onboarding.active()?.intensity).toBe('notice');

    expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(true);
    expect(onboarding.isMapInteractionAllowed(STAGE1_SOURCES[0].position)).toBe(true);
  });

  it('does not pause the sim for a notice-intensity milestone', () => {
    runUpToSubscribing();
    subscribeObservable();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    onboarding.dismiss('unsubscribe-hallmark');

    engine.events.next([{ type: 'packetSold', packetId: 1, material: 'slag' }]);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('slag-reaches-subscriber');

    expect(onboarding.shouldPauseSim()).toBe(false);
  });

  it('allows interaction everywhere for a milestone that opts out of spotlighting', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    placeDisconnectedSubscriber(engine);
    expect(onboarding.active()?.id).toBe('connect-observable-to-subscriber');

    expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(true);
    expect(onboarding.isMapInteractionAllowed({ x: 9, y: 9 })).toBe(true);
  });

  it('allows interaction everywhere once no milestone is active', () => {
    const onboarding = TestBed.inject(OnboardingService);
    for (const m of onboarding.log()) onboarding.dismiss(m.id);

    expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(true);
  });

  it('persists dismissal to storage', () => {
    const onboarding = TestBed.inject(OnboardingService);

    onboarding.dismiss('welcome');

    expect(loadSeenIds().has('welcome')).toBe(true);
  });

  it('reset clears seen milestones so welcome becomes active again', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.dismiss('welcome');

    onboarding.reset();

    expect(onboarding.active()?.id).toBe('welcome');
    expect(loadSeenIds()).toEqual(new Set());
  });

  describe('under debug mode', () => {
    it('surfaces no milestone at all', () => {
      const onboarding = TestBed.inject(OnboardingService);
      expect(onboarding.active()?.id).toBe('welcome');

      TestBed.inject(DebugModeService).toggle();

      expect(onboarding.active()).toBeNull();
      expect(onboarding.shouldPauseSim()).toBe(false);
      expect(onboarding.isBlockingSplashActive()).toBe(false);
    });

    it('lifts the scripted-arc restrictions on erasing and subscribing', () => {
      const onboarding = TestBed.inject(OnboardingService);

      TestBed.inject(DebugModeService).toggle();

      expect(onboarding.isSetupComplete()).toBe(true);
      expect(onboarding.canEraseObservable()).toBe(true);
      expect(onboarding.canSubscribe()).toBe(true);
      expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(true);
    });

    it('does not burn through the real onboarding progress on the unlocked state', () => {
      TestBed.inject(OnboardingService);

      TestBed.inject(DebugModeService).toggle();
      TestBed.flushEffects();

      expect(loadSeenIds()).toEqual(new Set());
    });

    it('restores the real onboarding position on the way out', () => {
      const onboarding = TestBed.inject(OnboardingService);
      const debug = TestBed.inject(DebugModeService);

      debug.toggle();
      TestBed.flushEffects();
      debug.toggle();
      TestBed.flushEffects();

      expect(onboarding.active()?.id).toBe('welcome');
    });
  });
});
