import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { OnboardingService } from './onboarding.service';
import { BuildToolService } from './build-tool.service';
import { SimEngineService } from './sim-engine.service';
import { STAGE1_GRID, STAGE1_MINES, STAGE1_SINK_POS } from '@sim/content/stage1-layout';
import { loadSeenIds } from './onboarding-save';

const SOURCE_POS = STAGE1_MINES[0].position;
/** Where the Subscriber gets dropped once its pipe run reaches this far — same row as the source. */
const SUBSCRIBER_POS = { x: STAGE1_SINK_POS.x, y: SOURCE_POS.y };
/** Further along the same row — reachable by extending the same straight pipe run. */
const STRAY_SUBSCRIBER_POS = { x: SUBSCRIBER_POS.x + 2, y: SOURCE_POS.y };

/** Lays a straight run of pipes from the mine up to (default: one cell short of the Subscriber's target, leaving it empty and fed by the last segment). */
function connectSourceToSink(engine: SimEngineService, endX: number = SUBSCRIBER_POS.x - 1): void {
  for (let x = SOURCE_POS.x + 1; x <= endX; x++) {
    engine.place({ type: 'conveyor', direction: 'east' }, { x, y: SOURCE_POS.y });
  }
}

/** Drops the Subscriber onto the empty cell an already-laid pipe run points into, and wires up sell. */
function placeSubscriber(engine: SimEngineService): void {
  engine.place({ type: 'subscriber' }, SUBSCRIBER_POS);
  TestBed.flushEffects();
  engine.addSubscriberFunction('next', 'sellSand');
  TestBed.flushEffects();
}

/**
 * Places a source, lays a stray pipe stub that never actually reaches the source, then drops the
 * Subscriber onto the empty cell it points into — placed, but not yet wired up, so "wire it up"
 * lingers instead of auto-completing. Connectable afterward by calling `connectSourceToSink(engine,
 * STRAY_SUBSCRIBER_POS.x)`.
 */
function placeDisconnectedSubscriber(engine: SimEngineService, tools: BuildToolService): void {
  const onboarding = TestBed.inject(OnboardingService);
  engine.state().economy.cash = 90;
  onboarding.dismiss('welcome');
  tools.select('of');
  TestBed.flushEffects();
  engine.place({ type: 'source', kind: 'of' }, SOURCE_POS);
  engine.buySourceSlot(SOURCE_POS);
  engine.buySourceSlot(SOURCE_POS);
  TestBed.flushEffects();
  engine.place(
    { type: 'conveyor', direction: 'east' },
    { x: STRAY_SUBSCRIBER_POS.x - 1, y: STRAY_SUBSCRIBER_POS.y },
  );
  TestBed.flushEffects();
  engine.place({ type: 'subscriber' }, STRAY_SUBSCRIBER_POS);
  TestBed.flushEffects();
  engine.addSubscriberFunction('next', 'sellSand');
  TestBed.flushEffects();
}

/** Runs every step of the scripted setup arc up to (not including) subscribing. */
function runUpToSubscribing(): void {
  const onboarding = TestBed.inject(OnboardingService);
  const tools = TestBed.inject(BuildToolService);
  const engine = TestBed.inject(SimEngineService);
  engine.state().economy.cash = 40;
  onboarding.dismiss('welcome');
  tools.select('of');
  TestBed.flushEffects();
  engine.place({ type: 'source', kind: 'of' }, SOURCE_POS);
  engine.buySourceSlot(SOURCE_POS);
  engine.buySourceSlot(SOURCE_POS);
  TestBed.flushEffects();
  connectSourceToSink(engine);
  TestBed.flushEffects();
  placeSubscriber(engine);
}

function subscribeSource(): void {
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
    expect(onboarding.active()?.id).toBe('place-source');

    engine.place({ type: 'source', kind: 'of' }, SOURCE_POS);
    engine.buySourceSlot(SOURCE_POS);
    engine.buySourceSlot(SOURCE_POS);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('lay-pipe');

    connectSourceToSink(engine);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('place-subscriber'); // laying pipe alone doesn't advance it

    engine.place({ type: 'subscriber' }, SUBSCRIBER_POS);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('add-sell-function');

    engine.addSubscriberFunction('next', 'sellSand');
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('source-subscribed');

    expect(onboarding.isSetupComplete()).toBe(false);
    subscribeSource();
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
    expect(onboarding.active()?.id).toBe('place-source');
    expect(onboarding.isBlockingSplashActive()).toBe(false);
  });

  it('unpauses the sim once no milestone is active, post-setup', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.dismiss('flowing');

    expect(onboarding.active()).toBeNull();
    expect(onboarding.shouldPauseSim()).toBe(false);
  });

  it('pauses the sim for a default, read-and-dismiss milestone even after setup', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    engine.state().economy.saleCount += 1;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 0 });
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('first-cash');
    expect(onboarding.shouldPauseSim()).toBe(true);
  });

  it('pauses the sim for "flowing", "source-exhausted", and "force-unsubscribe" too', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);

    expect(onboarding.active()?.id).toBe('flowing');
    expect(onboarding.shouldPauseSim()).toBe(true);

    onboarding.dismiss('flowing');
    const sourceId = Object.values(engine.state().sources)[0].id;
    engine.state().sources[sourceId].cursor = engine.state().sources[sourceId].sequence.length;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 1 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('source-exhausted');
    expect(onboarding.shouldPauseSim()).toBe(true);

    onboarding.dismiss('source-exhausted');
    expect(onboarding.active()?.id).toBe('force-unsubscribe');
    expect(onboarding.shouldPauseSim()).toBe(true);
  });

  it('does not darken the path so the player can actually watch packets flow', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.active()?.id).toBe('flowing');

    expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(true);
    expect(onboarding.isMapInteractionAllowed(STAGE1_SINK_POS)).toBe(true);
  });

  it('shows first-cash once a sale happens, then source-exhausted once the batch runs dry', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    engine.state().economy.saleCount += 1;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 0 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('first-cash');

    onboarding.dismiss('first-cash');
    const sourceId = Object.values(engine.state().sources)[0].id;
    engine.state().sources[sourceId].cursor = engine.state().sources[sourceId].sequence.length;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 1 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('source-exhausted');

    onboarding.dismiss('source-exhausted');
    expect(onboarding.active()?.id).toBe('force-unsubscribe');

    engine.toggleSubscribe();
    TestBed.flushEffects();
    expect(onboarding.active()?.id).not.toBe('force-unsubscribe');
  });

  it('withholds source-exhausted until the last in-flight packet reaches the subscriber', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    const sourceId = Object.values(engine.state().sources)[0].id;
    engine.state().sources[sourceId].cursor = engine.state().sources[sourceId].sequence.length;
    const packetId = engine.state().nextPacketId++;
    engine.state().packets[packetId] = { id: packetId, material: 'carbon', bornTick: 0 };
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 1 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).not.toBe('source-exhausted');

    delete engine.state().packets[packetId];
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('source-exhausted');
  });

  it('shows the slag notice once a slag packet is sold, and never again after dismissal', () => {
    runUpToSubscribing();
    subscribeSource();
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

  it('congratulates the player the first time they ever unsubscribe', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');

    engine.toggleSubscribe();
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('unsubscribe-hallmark');
  });

  it('forgets a prior unsubscribe after reset, so a fresh playthrough must earn the hallmark again', () => {
    runUpToSubscribing();
    subscribeSource();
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
    subscribeSource();
    onboarding.dismiss('flowing');
    TestBed.flushEffects();

    expect(onboarding.active()?.id).not.toBe('unsubscribe-hallmark');
  });

  it('shows "unsubscribe it" only once, even if the same drained source leaks again later', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    const sourceId = Object.values(engine.state().sources)[0].id;
    engine.state().sources[sourceId].cursor = engine.state().sources[sourceId].sequence.length;
    // An arbitrary placement elsewhere, just to force a fresh state signal — the corner is always
    // empty and clear of any machine/source ports, regardless of the mine/sink layout.
    engine.place(
      { type: 'conveyor', direction: 'east' },
      { x: STAGE1_GRID.width - 1, y: STAGE1_GRID.height - 1 },
    );
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('source-exhausted');
    onboarding.dismiss('source-exhausted');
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
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const tools = TestBed.inject(BuildToolService);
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

    engine.place({ type: 'machine', kind: 'map' }, { x: SOURCE_POS.x + 1, y: SOURCE_POS.y });
    TestBed.flushEffects();

    expect(tools.tool()).toBeNull();
    expect(onboarding.active()?.id).not.toBe('map-unlocked');
    expect(loadSeenIds().has('map-unlocked')).toBe(true);
  });

  it('congratulates the player on placing their first operator', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    // Real players see unsubscribe-hallmark earlier, well before operators unlock.
    onboarding.dismiss('unsubscribe-hallmark');
    engine.state().economy.cash = 500;
    engine.state().economy.peakCash = 500;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();

    engine.place({ type: 'machine', kind: 'map' }, { x: SOURCE_POS.x + 1, y: SOURCE_POS.y });
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('operator-hallmark');
  });

  it('suggests map as soon as it is affordable, even while a source is still actively subscribed', () => {
    runUpToSubscribing();
    subscribeSource();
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
    subscribeSource();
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
    expect(ids).not.toContain('source-exhausted');
  });

  it('keeps a milestone in the log once seen, even if it stops being triggered', () => {
    runUpToSubscribing();
    subscribeSource();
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
    engine.place({ type: 'source', kind: 'of' }, SOURCE_POS);
    engine.buySourceSlot(SOURCE_POS);
    engine.buySourceSlot(SOURCE_POS);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('lay-pipe');
    expect(loadSeenIds().has('place-source')).toBe(false);

    TestBed.resetTestingModule();
    const onboardingAfterReload = TestBed.inject(OnboardingService);

    expect(onboardingAfterReload.active()?.id).toBe('place-source');
  });

  it("persists the whole group once its hallmark completes, so a later reload doesn't repeat it", () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.active()?.id).toBe('flowing');

    TestBed.resetTestingModule();
    const onboardingAfterReload = TestBed.inject(OnboardingService);

    expect(onboardingAfterReload.active()?.id).toBe('flowing');
    expect(onboardingAfterReload.isSetupComplete()).toBe(true);
    for (const id of [
      'place-source',
      'lay-pipe',
      'place-subscriber',
      'connect-source-to-subscriber',
      'source-subscribed',
    ]) {
      expect(loadSeenIds().has(id)).toBe(true);
    }
  });

  it('does not skip "wire it up" just because the player subscribed before actually connecting a pipe', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const tools = TestBed.inject(BuildToolService);
    const engine = TestBed.inject(SimEngineService);
    placeDisconnectedSubscriber(engine, tools);

    expect(onboarding.active()?.id).toBe('connect-source-to-subscriber');

    // Subscribe early, with the Subscriber placed but no pipe actually reaching it — the engine
    // allows this even though nothing can flow. "Wire it up" must still block; it is not an
    // ephemeral step, so a later step's condition being true must never supersede it.
    subscribeSource();
    expect(onboarding.active()?.id).toBe('connect-source-to-subscriber');

    connectSourceToSink(engine, STRAY_SUBSCRIBER_POS.x);
    TestBed.flushEffects();

    expect(onboarding.active()?.id).toBe('flowing');
  });

  it('skips re-requiring earlier scripted steps once later ones are already satisfied by saved game state', () => {
    runUpToSubscribing();
    // Reload happens right after the Subscriber is placed but before subscribing: the group's
    // hallmark (source-subscribed) hasn't completed, so nothing persisted — yet every earlier
    // step is already implied by the saved game state and must not be re-requested.
    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.active()?.id).toBe('source-subscribed');

    TestBed.resetTestingModule();
    const onboardingAfterReload = TestBed.inject(OnboardingService);
    TestBed.flushEffects();

    expect(onboardingAfterReload.active()?.id).toBe('source-subscribed');
  });

  it('refuses to let the source be erased before onboarding setup completes', () => {
    const onboarding = TestBed.inject(OnboardingService);

    expect(onboarding.canEraseSource()).toBe(false);

    runUpToSubscribing();
    subscribeSource();
    expect(onboarding.canEraseSource()).toBe(true);
  });

  it('refuses to let the source be subscribed until the Subscriber is placed and wired up', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 40;
    onboarding.dismiss('welcome');
    engine.place({ type: 'source', kind: 'of' }, SOURCE_POS);
    TestBed.flushEffects();

    expect(onboarding.canSubscribe()).toBe(false);

    connectSourceToSink(engine);
    TestBed.flushEffects();
    expect(onboarding.canSubscribe()).toBe(false); // pipe run exists, but no Subscriber yet

    placeSubscriber(engine);
    expect(onboarding.canSubscribe()).toBe(true);
  });

  it('lets subscribing happen freely once onboarding setup has completed', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);

    expect(onboarding.canSubscribe()).toBe(true);
  });

  it("locks map interaction to the active milestone's grid anchor", () => {
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 40;
    onboarding.dismiss('welcome');
    engine.place({ type: 'source', kind: 'of' }, SOURCE_POS);
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('configure-source');

    expect(onboarding.isMapInteractionAllowed(SOURCE_POS)).toBe(true);
    expect(onboarding.isMapInteractionAllowed({ x: 9, y: 9 })).toBe(false);
  });

  it('locks out the whole map for a milestone anchored to a DOM element instead of a grid cell', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    engine.state().economy.saleCount += 1;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 0 });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('first-cash');

    expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(false);
    expect(onboarding.isMapInteractionAllowed(STAGE1_MINES[0].position)).toBe(false);
  });

  it('never locks the map for a notice-intensity milestone, even one anchored to a DOM element', () => {
    runUpToSubscribing();
    subscribeSource();
    const onboarding = TestBed.inject(OnboardingService);
    const engine = TestBed.inject(SimEngineService);
    onboarding.dismiss('flowing');
    // Real players see unsubscribe-hallmark earlier, well before operators unlock.
    onboarding.dismiss('unsubscribe-hallmark');
    engine.state().economy.cash = 500;
    engine.state().economy.peakCash = 500;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 0, y: 2 });
    TestBed.flushEffects();
    engine.place({ type: 'machine', kind: 'map' }, { x: SOURCE_POS.x + 1, y: SOURCE_POS.y });
    TestBed.flushEffects();
    onboarding.dismiss('operator-hallmark');

    engine.place({ type: 'machine', kind: 'filter' }, { x: SOURCE_POS.x + 2, y: SOURCE_POS.y });
    TestBed.flushEffects();
    expect(onboarding.active()?.id).toBe('filter-placed');
    expect(onboarding.active()?.intensity).toBe('notice');

    expect(onboarding.isMapInteractionAllowed({ x: 0, y: 0 })).toBe(true);
    expect(onboarding.isMapInteractionAllowed(STAGE1_MINES[0].position)).toBe(true);
  });

  it('does not pause the sim for a notice-intensity milestone', () => {
    runUpToSubscribing();
    subscribeSource();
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
    const tools = TestBed.inject(BuildToolService);
    const engine = TestBed.inject(SimEngineService);
    placeDisconnectedSubscriber(engine, tools);
    expect(onboarding.active()?.id).toBe('connect-source-to-subscriber');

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
});
