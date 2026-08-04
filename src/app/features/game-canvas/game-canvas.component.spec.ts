import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameCanvasComponent } from './game-canvas.component';
import { BuildToolService } from '@app/core/services/build-tool.service';
import type { ToolId } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { PixiAppFactory } from '@app/core/services/pixi-app-factory.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { TileThumbnailService } from '@app/core/services/tile-thumbnail.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import type { InteractionHandlers } from '@render/pixi-app';
import { SETUP_HALLMARK_ID } from '@app/content/milestones';
import { STAGE1_SOURCES } from '@sim/content/stage1-layout';
import type { GridPos } from '@sim/core/types';

/** Fast-forwards past the scripted onboarding arc, as if the player had already completed it. */
function completeOnboardingSetup(): void {
  TestBed.inject(OnboardingService).dismiss(SETUP_HALLMARK_ID);
}

function buildFakeApp() {
  const handlers: { current?: InteractionHandlers } = {};
  return {
    handlers,
    app: {
      applyEvents: vi.fn(),
      rebuildStatic: vi.fn(),
      setPreview: vi.fn(),
      setSelection: vi.fn(),
      setSubscribed: vi.fn(),
      refreshCursor: vi.fn(),
      clearPackets: vi.fn(),
      playDissolveOut: vi.fn().mockResolvedValue(undefined),
      playDissolveIn: vi.fn().mockResolvedValue(undefined),
      resetView: vi.fn(),
      extractThumbnails: vi.fn().mockResolvedValue({
        conveyor: 'data:conveyor',
        map: 'data:map',
        filter: 'data:filter',
        take: 'data:take',
        zip: 'data:zip',
        of: 'data:of',
        from: 'data:from',
        interval: 'data:interval',
        subject: 'data:subject',
      }),
      setInteractionHandlers: vi.fn((h: InteractionHandlers) => (handlers.current = h)),
      gridCellRect: vi.fn().mockReturnValue(null),
      cellAtClientPoint: vi.fn().mockReturnValue(null),
      destroy: vi.fn(),
    },
  };
}

function configure(create: (...args: unknown[]) => unknown) {
  TestBed.configureTestingModule({
    providers: [{ provide: PixiAppFactory, useValue: { create } }],
  });
}

async function mount() {
  const { handlers, app } = buildFakeApp();
  configure(vi.fn().mockResolvedValue(app));
  const fixture = TestBed.createComponent(GameCanvasComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, app, handlers };
}

describe('GameCanvasComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('mounts a PixiGameApp against its host element once the view has rendered', async () => {
    const create = vi.fn().mockResolvedValue(buildFakeApp().app);
    configure(create);

    const fixture = TestBed.createComponent(GameCanvasComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toBeInstanceOf(HTMLElement);
  });

  it('registers the mounted app with GameViewportService, and clears it on destroy', async () => {
    const { fixture, app } = await mount();
    const viewport = TestBed.inject(GameViewportService);
    const rect = new DOMRect(1, 2, 3, 4);
    app.gridCellRect.mockReturnValue(rect);

    expect(viewport.gridCellRect({ x: 0, y: 0 })).toBe(rect);

    fixture.destroy();

    expect(viewport.gridCellRect({ x: 0, y: 0 })).toBeNull();
  });

  it('publishes a thumbnail for every tile kind there is, so no toolbar button renders blank', async () => {
    await mount();
    const thumbnails = TestBed.inject(TileThumbnailService);

    expect(thumbnails.thumbnails()).toEqual({
      map: 'data:map',
      filter: 'data:filter',
      take: 'data:take',
      zip: 'data:zip',
      of: 'data:of',
      from: 'data:from',
      interval: 'data:interval',
      subject: 'data:subject',
    });
  });

  it('forwards simulation events to the mounted PixiGameApp', async () => {
    const { app } = await mount();
    const engine = TestBed.inject(SimEngineService);

    const events = [{ type: 'packetDespawned' as const, packetId: 1 }];
    engine.events.next(events);

    expect(app.applyEvents).toHaveBeenCalledWith(engine.state(), events);
  });

  it('rebuilds the static world and refreshes the cursor when the layout changes', async () => {
    const { app } = await mount();
    const engine = TestBed.inject(SimEngineService);

    engine.place({ type: 'conveyor', direction: 'east' }, { x: 3, y: 3 });

    expect(app.rebuildStatic).toHaveBeenCalledWith(engine.state());
    expect(app.refreshCursor).toHaveBeenCalled();
  });

  it('dissolves the layout out, resets underneath it, then dissolves the fresh grid back in', async () => {
    const { app } = await mount();
    const engine = TestBed.inject(SimEngineService);
    const onboarding = TestBed.inject(OnboardingService);
    const ui = TestBed.inject(UiStateService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 3, y: 3 });
    onboarding.dismiss('welcome');
    const callOrder: string[] = [];
    app.playDissolveOut.mockImplementation(async () => {
      callOrder.push('out');
    });
    app.playDissolveIn.mockImplementation(async () => {
      callOrder.push('in');
    });

    ui.resetRequested.next();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(callOrder).toEqual(['out', 'in']);
    expect(Object.keys(engine.state().conveyors)).toHaveLength(0);
    expect(onboarding.active()?.id).toBe('welcome');
    expect(app.resetView).toHaveBeenCalledOnce();
  });

  it('lays a conveyor when a pipe-lay drag paints a cell', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'east', { x: 3, y: 4 });

    expect(Object.values(engine.state().conveyors)).toHaveLength(1);
  });

  it('starts a pipe-lay drag from a machine and lays the first conveyor in the drag direction', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 500;
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 3, y: 4 });
    engine.place({ type: 'machine', kind: 'map' }, { x: 3, y: 4 });

    expect(handlers.current!.canStartPipeDrag({ x: 3, y: 4 })).toBe(true);

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'east', { x: 3, y: 4 });

    expect(Object.values(engine.state().conveyors)).toHaveLength(1);
  });

  it('does not erase on paint — erase is drag-only from the toolbar', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 4 });

    handlers.current!.onPaint({ x: 4, y: 4 }, null, null);

    expect(Object.values(engine.state().conveyors)).toHaveLength(1);
  });

  it('selects an erasable cell when clicked in cursor mode, and clears selection on an empty cell', async () => {
    const { app, handlers } = await mount();
    const tools = TestBed.inject(BuildToolService);
    const engine = TestBed.inject(SimEngineService);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 2, y: 2 });

    handlers.current!.onPaint({ x: 2, y: 2 }, null, null);
    expect(tools.selectedCell()).toEqual({ x: 2, y: 2 });
    expect(app.setSelection).toHaveBeenCalledWith({ x: 2, y: 2 });

    handlers.current!.onPaint({ x: 5, y: 5 }, null, null);
    expect(tools.selectedCell()).toBeNull();
  });

  it('toggles the subscription when the plug is clicked', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'deposit');
    completeOnboardingSetup();

    handlers.current!.onSubscriberClick({ x: 4, y: 2 });

    expect(engine.state().subscribed).toBe(true);
  });

  it('opens the picker on the clicked function instead of toggling the subscription', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    const ui = TestBed.inject(UiStateService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'deposit');
    completeOnboardingSetup();

    handlers.current!.onSubscriberClick({ x: 5, y: 2 });

    expect(ui.functionPicker()).toEqual({ column: 'next', row: 0, pos: { x: 5, y: 2 } });
    expect(engine.state().subscribed).toBe(false);
  });

  it('leaves a live subscription alone when one of its functions is clicked', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    const ui = TestBed.inject(UiStateService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'deposit');
    completeOnboardingSetup();
    handlers.current!.onSubscriberClick({ x: 4, y: 2 }); // plug in

    handlers.current!.onSubscriberClick({ x: 5, y: 2 });

    expect(ui.functionPicker()).toBeNull();
    expect(engine.state().subscribed).toBe(true);
  });

  it('stops offering a pointer over the functions of a live subscription', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'deposit');
    completeOnboardingSetup();

    expect(handlers.current!.isClickable({ x: 5, y: 2 })).toBe(true);

    handlers.current!.onSubscriberClick({ x: 4, y: 2 }); // plug in

    expect(handlers.current!.isClickable({ x: 5, y: 2 })).toBe(false);
    expect(handlers.current!.isClickable({ x: 4, y: 2 })).toBe(true); // the plug still works
  });

  it('marks a live subscription’s functions as refused, so the cursor can say so', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'deposit');
    completeOnboardingSetup();

    expect(handlers.current!.isRefused({ x: 5, y: 2 })).toBe(false);

    handlers.current!.onSubscriberClick({ x: 4, y: 2 }); // plug in

    expect(handlers.current!.isRefused({ x: 5, y: 2 })).toBe(true);
    expect(handlers.current!.isRefused({ x: 4, y: 2 })).toBe(false); // the plug still works
  });

  it('opens the function picker when an empty "+" slot is clicked', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    const ui = TestBed.inject(UiStateService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });

    handlers.current!.onSubscriberClick({ x: 5, y: 2 });

    expect(ui.functionPicker()).toEqual({ column: 'next', pos: { x: 5, y: 2 } });
  });

  it('opens the picker on the error column once it has been revealed', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    const ui = TestBed.inject(UiStateService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    handlers.current!.onSubscriberEdgeDrag('east', 1);

    handlers.current!.onSubscriberClick({ x: 6, y: 2 });

    expect(ui.functionPicker()).toEqual({ column: 'error', pos: { x: 6, y: 2 } });
  });

  it('leaves the complete column inert, since nothing is installable there yet', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    const ui = TestBed.inject(UiStateService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    handlers.current!.onSubscriberEdgeDrag('east', 1);
    handlers.current!.onSubscriberEdgeDrag('east', 1);

    handlers.current!.onSubscriberClick({ x: 7, y: 2 });

    expect(ui.functionPicker()).toBeNull();
    expect(handlers.current!.isClickable({ x: 7, y: 2 })).toBe(false);
  });

  it('reveals the next column when the east wall is dragged outward', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });

    handlers.current!.onSubscriberEdgeDrag('east', 1);

    expect(engine.state().subscriber?.revealedColumns).toEqual(['next', 'error']);
  });

  it('collapses the box when the committed (east) wall is dragged inward, since the revealed column is empty', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    handlers.current!.onSubscriberEdgeDrag('east', 1); // reveal 'error', commit east

    handlers.current!.onSubscriberEdgeDrag('east', -1);

    expect(engine.state().subscriber?.revealedColumns).toEqual(['next']);
    expect(engine.state().subscriber?.committedDirection).toBeNull();
  });

  it('grows the box south when the south wall is dragged', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    const startMaxY = engine.state().base!.max.y;

    handlers.current!.onSubscriberEdgeDrag('south', 1);

    expect(engine.state().base?.max.y).toBe(startMaxY + 1);
    expect(engine.state().subscriber?.committedDirection).toBe('south');
  });

  it('grows the box north when the north wall is dragged', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    const startMinY = engine.state().base!.min.y;

    handlers.current!.onSubscriberEdgeDrag('north', -1);

    expect(engine.state().base?.min.y).toBe(startMinY - 1);
    expect(engine.state().subscriber?.committedDirection).toBe('north');
  });

  it("closes any open cell selection (e.g. an of observable's config picker) the instant a press arms a pipe-lay drag", async () => {
    const { handlers } = await mount();
    const tools = TestBed.inject(BuildToolService);
    tools.selectCell({ x: 1, y: 2 });

    handlers.current!.onPipeDragArmed();

    expect(tools.selectedCell()).toBeNull();
  });

  it('never arms a pipe-lay drag on the entry conveyor plugged into the Subscriber, so a plain click there still toggles the subscription', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });
    engine.addSubscriberFunction('next', 'deposit');
    completeOnboardingSetup();

    expect(handlers.current!.canStartPipeDrag({ x: 4, y: 2 })).toBe(false);
  });

  it('does not auto-select a conveyor laid via a pipe-lay drag, which starts already configured', async () => {
    const { handlers } = await mount();
    const tools = TestBed.inject(BuildToolService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'east', { x: 3, y: 4 });

    expect(tools.selectedCell()).toBeNull();
    expect(Object.values(engine.state().conveyors)).toHaveLength(1);
  });

  it('selects the observable cell when clicked with no tool active, so its config can be edited', async () => {
    const { handlers } = await mount();
    const tools = TestBed.inject(BuildToolService);
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'of' }, STAGE1_SOURCES[0].position);
    completeOnboardingSetup();
    const observableId = Number(Object.keys(engine.state().observables)[0]);
    const observablePos = engine.state().observables[observableId].position;

    handlers.current!.onObservableClick(observableId);

    expect(tools.selectedCell()).toEqual(observablePos);
  });

  it('places a conveyor facing the drag direction when one is given, ignoring adjacency', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'south', null);

    const placed = Object.values(engine.state().conveyors)[0];
    expect(placed.direction).toBe('south');
  });

  it('retroactively re-aims the previous cell when the drag turns a corner', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 3, y: 3 }); // the pipe-lay drag starts here

    // Drag east then turn south: the corner tile is entered heading east, so it's placed
    // facing east — only once the drag continues south should it be re-aimed.
    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 3 }, 'east', { x: 3, y: 3 });
    handlers.current!.onPaint({ x: 4, y: 4 }, 'south', { x: 4, y: 3 });

    const corner = Object.values(engine.state().conveyors).find(
      (c) => c.position.x === 4 && c.position.y === 3,
    );
    expect(corner?.direction).toBe('south');
  });

  it('falls back to continuing a single feeding neighbor when no drag direction is given', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.place({ type: 'conveyor', direction: 'south' }, { x: 4, y: 3 }); // feeds (4,4) from the north

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, null, null);

    const placed = Object.values(engine.state().conveyors).find(
      (c) => c.position.x === 4 && c.position.y === 4,
    );
    expect(placed?.direction).toBe('south');
  });

  it('keeps the renderer selection in sync when it changes outside this component (e.g. the toolbar Delete-key path)', async () => {
    const { fixture, app } = await mount();
    const tools = TestBed.inject(BuildToolService);

    tools.selectCell({ x: 3, y: 3 });
    await fixture.whenStable();
    expect(app.setSelection).toHaveBeenCalledWith({ x: 3, y: 3 });

    tools.selectCell(null);
    await fixture.whenStable();
    expect(app.setSelection).toHaveBeenLastCalledWith(null);
  });

  it('reports empty cells as unclickable and cells with erasable entities as clickable', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 2, y: 2 });

    expect(handlers.current!.isClickable({ x: 5, y: 5 })).toBe(false);
    expect(handlers.current!.isClickable({ x: 2, y: 2 })).toBe(true);
  });

  it('reports a cell with no entity as empty, so a click-drag there can pan the camera', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 2, y: 2 });

    expect(handlers.current!.isEmptyCell({ x: 5, y: 5 })).toBe(true);
    expect(handlers.current!.isEmptyCell({ x: 2, y: 2 })).toBe(false);
  });

  it('erases an entity on right-click and clears its selection', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    const tools = TestBed.inject(BuildToolService);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 2, y: 2 });
    tools.selectCell({ x: 2, y: 2 });

    handlers.current!.onEraseClick({ x: 2, y: 2 });

    expect(Object.values(engine.state().conveyors)).toHaveLength(0);
    expect(tools.selectedCell()).toBeNull();
  });

  it('does nothing when right-clicking an empty cell', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);

    handlers.current!.onEraseClick({ x: 5, y: 5 });

    expect(Object.values(engine.state().conveyors)).toHaveLength(0);
  });

  it('refuses to erase the observable on right-click while onboarding setup is still in progress', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 1000;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);

    handlers.current!.onEraseClick(STAGE1_SOURCES[0].position);

    expect(Object.values(engine.state().observables)).toHaveLength(1);
  });

  it('shows the omnidirectional ghost with no feeding neighbor, and a specific direction once one exists', async () => {
    const { app, handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    handlers.current!.onPipeDragStart();

    handlers.current!.onHover({ x: 4, y: 4 });
    expect(app.setPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'build', tool: 'conveyor', omnidirectional: true }),
    );

    engine.place({ type: 'conveyor', direction: 'south' }, { x: 4, y: 3 });
    handlers.current!.onHover({ x: 4, y: 4 });
    expect(app.setPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'build',
        tool: 'conveyor',
        direction: 'south',
        omnidirectional: false,
      }),
    );
  });

  it('shows the live drag direction while painting, then reverts to a plain hover once the drag ends', async () => {
    const { app, handlers } = await mount();

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'south', null);
    handlers.current!.onHover({ x: 5, y: 4 });
    expect(app.setPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'build', direction: 'south', omnidirectional: false }),
    );

    handlers.current!.onPaintEnd();
    handlers.current!.onHover({ x: 5, y: 4 });
    expect(app.setPreview).toHaveBeenLastCalledWith({ kind: 'hover', pos: { x: 5, y: 4 } });
  });

  it('publishes the hovered cell to UiStateService, for DOM UI (e.g. the source status strip) to react to', async () => {
    const { handlers } = await mount();
    const ui = TestBed.inject(UiStateService);

    handlers.current!.onHover({ x: 4, y: 4 });
    expect(ui.hoveredPos()).toEqual({ x: 4, y: 4 });

    handlers.current!.onHover(null);
    expect(ui.hoveredPos()).toBeNull();
  });

  it('clears the preview when the pointer leaves the grid', async () => {
    const { app, handlers } = await mount();

    handlers.current!.onHover(null);

    expect(app.setPreview).toHaveBeenCalledWith(null);
  });

  it('destroys the mounted PixiGameApp when the component is destroyed', async () => {
    const { fixture, app } = await mount();

    fixture.destroy();

    expect(app.destroy).toHaveBeenCalledTimes(1);
  });

  it('delegates isInteractionAllowed to OnboardingService, so a spotlighted coach-mark can lock out the rest of the map', async () => {
    const { handlers } = await mount();
    const onboarding = TestBed.inject(OnboardingService);

    expect(handlers.current!.isInteractionAllowed(STAGE1_SOURCES[0].position)).toBe(
      onboarding.isMapInteractionAllowed(STAGE1_SOURCES[0].position),
    );
    expect(handlers.current!.isInteractionAllowed({ x: 9, y: 9 })).toBe(
      onboarding.isMapInteractionAllowed({ x: 9, y: 9 }),
    );
  });

  it('delegates canGrowSubscriberEdge to the engine, so blocked walls can show distinct cursor feedback', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.state().economy.cash = 100;
    engine.place({ type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 4, y: 2 });
    engine.place({ type: 'subscriber' }, { x: 5, y: 2 });

    expect(handlers.current!.canGrowSubscriberEdge('west')).toBe(engine.isEdgeGrowable('west'));
    expect(handlers.current!.canGrowSubscriberEdge('west')).toBe(false); // entry points east
    expect(handlers.current!.canGrowSubscriberEdge('south')).toBe(true);

    engine.growSubscription('south', 1); // commits south

    expect(handlers.current!.canGrowSubscriberEdge('east')).toBe(false); // no longer the committed edge
    expect(handlers.current!.canGrowSubscriberEdge('south')).toBe(true);
  });

  it('destroys a PixiGameApp that resolves only after the component was already destroyed', async () => {
    const { app } = buildFakeApp();
    let resolveCreate!: (value: unknown) => void;
    configure(vi.fn().mockReturnValue(new Promise((resolve) => (resolveCreate = resolve))));

    const fixture = TestBed.createComponent(GameCanvasComponent);
    fixture.detectChanges();
    fixture.destroy();
    resolveCreate(app);
    await Promise.resolve();
    await Promise.resolve();

    expect(app.destroy).toHaveBeenCalledTimes(1);
  });

  it('erases a conveyor when dragging back to it during a pipe-lay drag', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'east', { x: 3, y: 4 });
    handlers.current!.onPaint({ x: 5, y: 4 }, 'east', { x: 4, y: 4 });
    expect(Object.values(engine.state().conveyors)).toHaveLength(2);

    handlers.current!.onPaint({ x: 4, y: 4 }, 'west', { x: 5, y: 4 });

    expect(Object.values(engine.state().conveyors)).toHaveLength(1);
  });

  it('erases multiple conveyors when dragging back further into the pipe path', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'east', { x: 3, y: 4 });
    handlers.current!.onPaint({ x: 5, y: 4 }, 'east', { x: 4, y: 4 });
    handlers.current!.onPaint({ x: 6, y: 4 }, 'east', { x: 5, y: 4 });
    expect(Object.values(engine.state().conveyors)).toHaveLength(3);

    handlers.current!.onPaint({ x: 5, y: 4 }, 'west', { x: 6, y: 4 });
    expect(Object.values(engine.state().conveyors)).toHaveLength(2);

    handlers.current!.onPaint({ x: 4, y: 4 }, 'west', { x: 5, y: 4 });
    expect(Object.values(engine.state().conveyors)).toHaveLength(1);
  });

  it('shows erase preview when hovering over a cell in the drag path during a pipe-lay drag', async () => {
    const { app, handlers } = await mount();

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'east', { x: 3, y: 4 });
    handlers.current!.onHover({ x: 4, y: 4 });
    expect(app.setPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'erase', pos: { x: 4, y: 4 }, valid: true }),
    );
  });

  describe('a tool being dragged over the map from the toolbar', () => {
    const PIPE_CELL = { x: 4, y: 4 };

    async function dragOver(kind: ToolId, cell: GridPos | null) {
      const mounted = await mount();
      const engine = TestBed.inject(SimEngineService);
      engine.state().economy.cash = 1000;
      engine.place({ type: 'conveyor', direction: 'east' }, PIPE_CELL);
      mounted.app.cellAtClientPoint.mockReturnValue(cell);

      TestBed.inject(UiStateService).toolbarDrag.set({ kind, x: 120, y: 240 });
      mounted.fixture.detectChanges();
      return mounted;
    }

    it('ghosts the observable it would build on a free source', async () => {
      const { app } = await dragOver('of', STAGE1_SOURCES[0].position);

      expect(app.setPreview).toHaveBeenLastCalledWith(
        expect.objectContaining({
          kind: 'build',
          tool: 'of',
          pos: STAGE1_SOURCES[0].position,
          valid: true,
        }),
      );
    });

    it('ghosts an observable carried over the pipe stream as disabled, since it cannot land there', async () => {
      const { app } = await dragOver('of', PIPE_CELL);

      expect(app.setPreview).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'build', tool: 'of', pos: PIPE_CELL, valid: false }),
      );
    });

    it('ghosts an operator over that same pipe cell as valid — it is the operator that belongs there', async () => {
      const { app } = await dragOver('filter', PIPE_CELL);

      expect(app.setPreview).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'build', tool: 'filter', valid: true }),
      );
    });

    it('shows no ghost at all once the drag leaves the map', async () => {
      const { app } = await dragOver('of', null);

      expect(app.setPreview).toHaveBeenLastCalledWith(null);
    });

    it('drops the ghost again as soon as the drag ends', async () => {
      const { app, fixture } = await dragOver('of', PIPE_CELL);

      TestBed.inject(UiStateService).toolbarDrag.set(null);
      fixture.detectChanges();

      expect(app.setPreview).not.toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'build' }),
      );
    });
  });

  it('does not erase conveyors that existed before the pipe-lay drag started', async () => {
    const { handlers } = await mount();
    const engine = TestBed.inject(SimEngineService);
    engine.place({ type: 'conveyor', direction: 'east' }, { x: 3, y: 4 });

    handlers.current!.onPipeDragStart();
    handlers.current!.onPaint({ x: 4, y: 4 }, 'east', { x: 3, y: 4 });
    expect(Object.values(engine.state().conveyors)).toHaveLength(2);

    handlers.current!.onPaint({ x: 3, y: 4 }, 'west', { x: 4, y: 4 });

    const remaining = Object.values(engine.state().conveyors);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].position).toEqual({ x: 3, y: 4 });
  });
});
