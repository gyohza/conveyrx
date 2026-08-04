import { Application, Container, Graphics } from 'pixi.js';
import type { FederatedPointerEvent } from 'pixi.js';
import type { BuildKind } from '@sim/content/subject-kind';
import { samePos } from '@sim/core/types';
import type { Direction, EntityId, GridRect } from '@sim/core/types';
import type { SimEvent } from '@sim/core/events';
import type { SimState } from '@sim/core/state';
import type { GridPos } from '@sim/core/types';
import { warmGameTextures } from './sprites/game-textures';
import {
  drawConveyorTile,
  drawMachineTile,
  drawObservableTile,
  drawSubjectTile,
} from './sprites/shapes';
import { TILE_MACHINE_KINDS, TILE_CREATION_KINDS } from './sprites/tile-registry';
import { CELL_SIZE, WorldRenderer } from './sync/world-renderer';
import type { Preview } from './sync/world-renderer';
import { edgeAxis } from '@sim/core/base';
import {
  DRAG_THRESHOLD_PX,
  cellAtLocalPoint,
  directionBetween,
  edgeValue,
  exceedsDragThreshold,
  hitWallAt,
  targetCellFromPoint,
} from './pixi-app-geometry';
import {
  DEFAULT_CAMERA_VIEW,
  ZOOM_STEP,
  cameraOrigin,
  clampCamera,
  fitCamera,
  fitZoom,
  isFitted,
  panCamera,
  zoomCameraAt,
  zoomCameraBy,
} from './camera';
import type { Camera, CameraView, Size } from './camera';

export interface InteractionHandlers {
  onHover(pos: GridPos | null): void;
  /**
   * `previousCell` is the cell painted immediately before this one during the same drag (null on
   * the first cell of a gesture), used to retroactively re-aim that cell once a turn reveals it
   * was a corner (see game-canvas.component.ts's `applyTool`).
   */
  onPaint(pos: GridPos, dragDirection: Direction | null, previousCell: GridPos | null): void;
  onPaintEnd(): void;
  /** Fires on a right-click over `pos`, erasing whatever is placed there if erasing it is allowed. */
  onEraseClick(pos: GridPos): void;
  /**
   * Whether a press starting on `pos` may grow into a pipe-laying drag instead of resolving as a
   * plain click (see {@link onPipeDragStart}) — true for a placed observable or an existing conveyor
   * cell, but only while no tool is armed (armed tools keep today's click-first behavior).
   */
  canStartPipeDrag(pos: GridPos): boolean;
  /**
   * Fires once, synchronously at `pointerdown`, whenever a press arms a possible pipe-lay drag
   * (see {@link canStartPipeDrag}) — before it's known whether the gesture will resolve into an
   * actual drag or just a plain click. Its job is to close any open DOM overlay anchored to this
   * cell (e.g. an `of` observable's config picker) that could otherwise sit on top of the canvas and
   * swallow the pointer mid-drag, well before the pointer has moved anywhere near it.
   */
  onPipeDragArmed(): void;
  /**
   * Fires exactly once, the instant a press on a {@link canStartPipeDrag} cell crosses into a new
   * cell — i.e. the moment an ambiguous press resolves into a real drag rather than a plain click.
   * Fired immediately before the `onPaint` call for that same cell.
   */
  onPipeDragStart(): void;
  /** Fires instead of `onPaint` when the press lands on an observable tile, so dragging across it can't toggle it. */
  onObservableClick(observableId: EntityId): void;
  /** Fires instead of `onPaint` for any press inside {@link isSubscriberRegion} — the placed Subscriber's box, or either subscription CTA. */
  onSubscriberClick(pos: GridPos): void;
  /** Fires once per grid-line the pointer crosses while dragging one of the box's walls, instead of `onPaint`. */
  onSubscriberEdgeDrag(edge: Direction, direction: 1 | -1): void;
  /** Whether `edge` may currently grow — false shows a `not-allowed` cursor instead of the resize cursor when hovering that wall. */
  canGrowSubscriberEdge(edge: Direction): boolean;
  /** Whether `pos` belongs to the Subscriber (box cell or either CTA), so it skips the normal build/paint flow the same way an observable tile does. */
  isSubscriberRegion(pos: GridPos): boolean;
  isClickable(pos: GridPos): boolean;
  /**
   * Whether `pos` has no placed entity, so a press-and-drag starting there pans the camera the same
   * way a Space-held drag does, instead of falling into the generic build/paint flow.
   */
  isEmptyCell(pos: GridPos): boolean;
  /**
   * Whether a click on `pos` would be deliberately rejected rather than simply landing on nothing —
   * shows a `not-allowed` cursor, so a refusal is never mistaken for a dead click.
   */
  isRefused(pos: GridPos): boolean;
  /**
   * A spotlighted onboarding coach-mark darkens everything outside its anchor. The darkened
   * backdrop is a DOM overlay, so it naturally blocks `pointerdown` — but Pixi's own hover tracking
   * listens on `document` at the capture phase (so drags can continue past the canvas edge),
   * bypassing normal DOM stacking entirely. Without this check, the hover highlight/cursor — and a
   * drag that started inside the spotlight — would keep reacting right through the backdrop.
   */
  isInteractionAllowed(pos: GridPos): boolean;
}

const WALL_HIT_TOLERANCE = 8;

/** Turns a wheel notch into a zoom factor; line-mode deltas are normalised to pixels first. */
function wheelZoomFactor(event: WheelEvent): number {
  const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
  return Math.exp(-pixels * 0.0015);
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element?.tagName) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) || element.isContentEditable;
}

export class PixiGameApp {
  private handlers?: InteractionHandlers;
  private gridSize = { width: 0, height: 0 };
  private observablePositions = new Map<string, EntityId>();
  private baseRect: GridRect | null = null;
  private painting = false;
  private lastPaintedCell: GridPos | null = null;
  private pendingPipeStart: { pos: GridPos; observableId?: EntityId } | null = null;
  /**
   * A press on an empty cell, ambiguous until it either travels past {@link DRAG_THRESHOLD_PX} —
   * resolving into the same drag-to-pan as a Space-held press (see the `pointermove` handler
   * below) — or is released short of it, resolving as a plain click (see `stopPainting`).
   */
  private pendingPan: { x: number; y: number; pos: GridPos } | null = null;
  private lastHoveredCell: GridPos | null = null;
  private resizingEdge: Direction | null = null;
  private readonly backdrop = new Graphics();
  private resizeObserver: ResizeObserver | null = null;
  private camera: Camera = DEFAULT_CAMERA_VIEW.camera;
  /** Grid size in unscaled world pixels — what the camera's absolute zoom multiplies. */
  private gridPixels: Size = { width: 0, height: 0 };
  /**
   * Whether the view is still tracking "show me everything". Stays true until the player zooms or
   * pans, so a landing expansion pulls the camera back to reveal the new ground, and stays false
   * afterwards so the same expansion never yanks a player out of the corner they were working in.
   */
  private followingFit = true;
  private spaceHeld = false;
  private pointerOverCanvas = false;
  private panFrom: { x: number; y: number } | null = null;
  private readonly windowListeners: (() => void)[] = [];

  /** Notified after every camera move, so grid-anchored DOM overlays can re-place themselves. */
  onCameraChange?: (view: CameraView) => void;

  private constructor(
    private readonly app: Application,
    private readonly world: Container,
    private readonly renderer: WorldRenderer,
  ) {}

  static async create(host: HTMLElement, initialState: SimState): Promise<PixiGameApp> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: 0x0a0a12,
      antialias: true,
      resolution: Math.min(2, globalThis.devicePixelRatio || 1),
      autoDensity: true,
    });
    host.appendChild(app.canvas);

    const world = new Container();
    const renderer = new WorldRenderer(world, warmGameTextures(app.renderer));

    const game = new PixiGameApp(app, world, renderer);
    app.stage.addChild(game.backdrop, world);
    game.rebuildStatic(initialState);
    game.bindPointerEvents();
    game.bindCameraEvents();
    app.ticker.add((ticker) => renderer.update(ticker.deltaMS));
    app.renderer.on('resize', () => game.layout());
    game.resizeObserver = new ResizeObserver(() => {
      app.resize();
      game.layout();
    });
    game.resizeObserver.observe(host);
    game.layout();
    return game;
  }

  setInteractionHandlers(handlers: InteractionHandlers): void {
    this.handlers = handlers;
  }

  rebuildStatic(state: SimState): void {
    this.gridSize = { ...state.grid };
    this.observablePositions = new Map(
      Object.values(state.observables).map((s) => [cellKey(s.position), s.id]),
    );
    this.baseRect = state.base;
    this.renderer.buildStatic(state);
    this.layout();
  }

  applyEvents(state: SimState, events: SimEvent[]): void {
    this.renderer.applyEvents(state, events);
  }

  clearPackets(): void {
    this.renderer.clearPackets();
  }

  setPreview(preview: Preview | null): void {
    this.renderer.setPreview(preview);
  }

  setSubscribed(state: SimState, subscribed: boolean): void {
    this.renderer.setSubscribed(state, subscribed);
  }

  setSelection(pos: GridPos | null): void {
    this.renderer.setSelection(pos);
  }

  gridCellRect(pos: GridPos): DOMRect | null {
    if (pos.x < 0 || pos.y < 0 || pos.x >= this.gridSize.width || pos.y >= this.gridSize.height) {
      return null;
    }
    const topLeft = this.world.toGlobal({ x: pos.x * CELL_SIZE, y: pos.y * CELL_SIZE });
    const bottomRight = this.world.toGlobal({
      x: (pos.x + 1) * CELL_SIZE,
      y: (pos.y + 1) * CELL_SIZE,
    });
    const canvasRect = this.app.canvas.getBoundingClientRect();
    return new DOMRect(
      canvasRect.left + topLeft.x,
      canvasRect.top + topLeft.y,
      bottomRight.x - topLeft.x,
      bottomRight.y - topLeft.y,
    );
  }

  /**
   * Inverse of {@link gridCellRect} — resolves a raw client-space point (e.g. from a native DOM
   * pointer event, not routed through Pixi's own event system) to the grid cell under it, if any.
   */
  cellAtClientPoint(clientX: number, clientY: number): GridPos | null {
    const canvasRect = this.app.canvas.getBoundingClientRect();
    const local = this.world.toLocal({ x: clientX - canvasRect.left, y: clientY - canvasRect.top });
    return cellAtLocalPoint(local, this.gridSize, CELL_SIZE);
  }

  /**
   * A grid edit (e.g. a Delete-key erase, which fires with no pointer event of its own) can
   * change what's clickable under an unmoved cursor — recompute against the last hovered cell.
   */
  refreshCursor(): void {
    this.updateCursor(this.lastHoveredCell, null);
  }

  async extractThumbnails(): Promise<Record<BuildKind | 'conveyor', string>> {
    const extract = async (draw: () => Graphics, clearColor?: string) => {
      const g = draw();
      const dataUrl = await this.app.renderer.extract.base64(
        clearColor ? { target: g, clearColor } : g,
      );
      g.destroy();
      return dataUrl;
    };
    const [conveyor, subject, machineEntries, observableEntries] = await Promise.all([
      extract(drawConveyorTile, '#76767c'),
      extract(drawSubjectTile),
      Promise.all(
        TILE_MACHINE_KINDS.map(
          async (kind) => [kind, await extract(() => drawMachineTile(kind))] as const,
        ),
      ),
      Promise.all(
        TILE_CREATION_KINDS.map(
          async (kind) => [kind, await extract(() => drawObservableTile(kind))] as const,
        ),
      ),
    ]);
    return {
      conveyor,
      subject,
      ...Object.fromEntries(machineEntries),
      ...Object.fromEntries(observableEntries),
    } as Record<BuildKind | 'conveyor', string>;
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.windowListeners.forEach((remove) => remove());
    this.app.destroy(true, { children: true });
  }

  private layout(): void {
    const { width, height } = this.app.screen;
    this.drawBackdrop(width, height);

    const gridW = this.gridSize.width * CELL_SIZE;
    const gridH = this.gridSize.height * CELL_SIZE;
    if (gridW === 0 || gridH === 0) return;
    this.gridPixels = { width: gridW, height: gridH };
    this.applyCamera(this.followingFit ? this.fitCamera() : this.camera);
    this.app.stage.hitArea = this.app.screen;
  }

  private fitCamera(): Camera {
    return fitCamera(this.gridPixels, this.app.screen);
  }

  private cameraView(): CameraView {
    return { camera: this.camera, fitZoom: fitZoom(this.gridPixels, this.app.screen) };
  }

  /** Clamps against the current viewport, moves the world to match, and announces the result. */
  private applyCamera(camera: Camera): void {
    this.camera = clampCamera(camera, this.gridPixels, this.app.screen);
    this.world.scale.set(this.worldScale);
    const origin = cameraOrigin(this.camera, this.gridPixels, this.app.screen);
    this.world.position.set(origin.x, origin.y);
    const view = this.cameraView();
    this.followingFit = isFitted(view);
    this.onCameraChange?.(view);
  }

  private get worldScale(): number {
    return this.camera.zoom;
  }

  zoomIn(): void {
    this.applyCamera(zoomCameraBy(this.camera, ZOOM_STEP, this.gridPixels, this.app.screen));
  }

  zoomOut(): void {
    this.applyCamera(zoomCameraBy(this.camera, 1 / ZOOM_STEP, this.gridPixels, this.app.screen));
  }

  /** Back to the whole grid, centred — the view a player starts every session on. */
  resetView(): void {
    this.applyCamera(this.fitCamera());
  }

  /**
   * Animates the world's alpha and a scale multiplier of the camera's current zoom over
   * `durationMs`, resolving once it reaches the target. Reads the starting point from the world's
   * current alpha/scale, so callers set that up beforehand.
   */
  private animateWorld(
    alphaTo: number,
    scaleMultiplierTo: number,
    durationMs: number,
  ): Promise<void> {
    return new Promise((resolve) => {
      const alphaFrom = this.world.alpha;
      const scaleMultiplierFrom = this.worldScale > 0 ? this.world.scale.x / this.worldScale : 1;
      let elapsed = 0;
      const tick = (ticker: { deltaMS: number }) => {
        elapsed += ticker.deltaMS;
        const t = Math.min(1, elapsed / durationMs);
        const eased = 1 - (1 - t) * (1 - t);
        this.world.alpha = alphaFrom + (alphaTo - alphaFrom) * eased;
        const scaleMultiplier =
          scaleMultiplierFrom + (scaleMultiplierTo - scaleMultiplierFrom) * eased;
        this.world.scale.set(this.worldScale * scaleMultiplier);
        if (t >= 1) {
          this.app.ticker.remove(tick);
          resolve();
        }
      };
      this.app.ticker.add(tick);
    });
  }

  /** Dissolves the current layout away — the old world shrinks and fades before a reset swaps it out. */
  async playDissolveOut(): Promise<void> {
    await this.animateWorld(0, 0.85, 550);
  }

  /** Reverses {@link playDissolveOut}, bringing the freshly-reset world back into view. */
  async playDissolveIn(): Promise<void> {
    this.world.alpha = 0;
    this.world.scale.set(this.worldScale * 0.85);
    await this.animateWorld(1, 1, 350);
  }

  private drawBackdrop(width: number, height: number): void {
    const g = this.backdrop;
    g.clear();
    const spacing = 28;
    for (let y = spacing / 2; y < height; y += spacing) {
      for (let x = spacing / 2; x < width; x += spacing) {
        g.circle(x, y, 1.1).fill({ color: 0x2a2a3f, alpha: 0.6 });
      }
    }
  }

  private toLocalPoint(event: FederatedPointerEvent): { x: number; y: number } {
    return this.world.toLocal(event.global);
  }

  private toGrid(event: FederatedPointerEvent): GridPos | null {
    return cellAtLocalPoint(this.toLocalPoint(event), this.gridSize, CELL_SIZE);
  }

  private hitWall(point: { x: number; y: number }): Direction | null {
    return hitWallAt(point, this.baseRect, CELL_SIZE, WALL_HIT_TOLERANCE);
  }

  /**
   * Steps the dragged edge, one grid-line at a time, from its current (live-updated by
   * `rebuildStatic` after each successful step) position toward the pointer — creeping to a stop
   * at the first refused step rather than jumping straight to the target.
   */
  private updateBaseDrag(point: { x: number; y: number }): void {
    const edge = this.resizingEdge;
    if (!edge) return;
    const axis = edgeAxis(edge);
    const target = targetCellFromPoint(point, axis, CELL_SIZE);
    for (let guard = 0; guard < 64; guard++) {
      const rect = this.baseRect;
      if (!rect) return;
      const current = edgeValue(rect, edge);
      if (current === target) return;
      this.handlers?.onSubscriberEdgeDrag(edge, target > current ? 1 : -1);
      const rectAfter = this.baseRect;
      if (!rectAfter) return;
      const after = edgeValue(rectAfter, edge);
      if (after === current) return; // the step was refused; stop retrying this move
    }
  }

  /**
   * Wheel zooms about the cursor, and holding space turns any drag into a pan — the two gestures a
   * player already expects from every canvas tool, and the only way to reach a grid that has grown
   * past what the viewport can usefully show at once.
   */
  private bindCameraEvents(): void {
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = this.app.canvas.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      this.applyCamera(
        zoomCameraAt(this.camera, wheelZoomFactor(event), anchor, this.gridPixels, this.app.screen),
      );
    };
    this.app.canvas.addEventListener('wheel', onWheel, { passive: false });
    this.windowListeners.push(() => this.app.canvas.removeEventListener('wheel', onWheel));

    // Right-click erases (see the `rightclick` handler in bindPointerEvents) instead of opening
    // the browser's own context menu.
    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    this.app.canvas.addEventListener('contextmenu', onContextMenu);
    this.windowListeners.push(() =>
      this.app.canvas.removeEventListener('contextmenu', onContextMenu),
    );

    const onPointerEnter = () => (this.pointerOverCanvas = true);
    const onPointerLeave = () => {
      this.pointerOverCanvas = false;
    };
    this.app.canvas.addEventListener('pointerenter', onPointerEnter);
    this.app.canvas.addEventListener('pointerleave', onPointerLeave);
    this.windowListeners.push(
      () => this.app.canvas.removeEventListener('pointerenter', onPointerEnter),
      () => this.app.canvas.removeEventListener('pointerleave', onPointerLeave),
    );

    // Space only belongs to the camera while the pointer is actually over the map. Clicking a
    // toolbar button leaves it focused, and a focused button owns Space as its activation key —
    // without the pointer test, panning would silently stop working after every tool click.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      if (!this.pointerOverCanvas || isTypingTarget(event.target)) return;
      event.preventDefault();
      this.spaceHeld = true;
      this.updateCursor(this.lastHoveredCell, null);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      this.spaceHeld = false;
      this.panFrom = null;
      this.updateCursor(this.lastHoveredCell, null);
    };
    // A drag that leaves the window (or an alt-tab away) never delivers its keyup, which would
    // otherwise strand the canvas in pan mode until space is pressed and released again.
    const onBlur = () => onKeyUp(new KeyboardEvent('keyup', { code: 'Space' }));
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    this.windowListeners.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('blur', onBlur),
    );
  }

  private bindPointerEvents(): void {
    const stage = this.app.stage;
    stage.eventMode = 'static';

    stage.on('pointermove', (event) => {
      if (
        this.pendingPan &&
        exceedsDragThreshold(this.pendingPan, event.global, DRAG_THRESHOLD_PX)
      ) {
        this.panFrom = { x: this.pendingPan.x, y: this.pendingPan.y };
        this.pendingPan = null;
        this.updateCursor(null, null);
      }
      if (this.panFrom) {
        this.applyCamera(
          panCamera(
            this.camera,
            event.global.x - this.panFrom.x,
            event.global.y - this.panFrom.y,
            this.gridPixels,
            this.app.screen,
          ),
        );
        this.panFrom = { x: event.global.x, y: event.global.y };
        return;
      }
      const point = this.toLocalPoint(event);
      if (this.resizingEdge) {
        this.updateBaseDrag(point);
        return;
      }
      const rawPos = this.toGrid(event);
      const pos = rawPos && (this.handlers?.isInteractionAllowed(rawPos) ?? true) ? rawPos : null;
      this.lastHoveredCell = pos;
      this.handlers?.onHover(pos);
      this.updateCursor(pos, this.hitWall(point));
      if (this.painting && pos && !this.isSameAsLastPainted(pos)) {
        const previousCell = this.lastPaintedCell;
        const dragDirection = previousCell ? directionBetween(previousCell, pos) : null;
        this.lastPaintedCell = pos;
        if (this.pendingPipeStart) {
          this.pendingPipeStart = null;
          this.handlers?.onPipeDragStart();
        }
        this.handlers?.onPaint(pos, dragDirection, previousCell);
      }
    });
    stage.on('rightclick', (event) => {
      const rawPos = this.toGrid(event);
      const pos = rawPos && (this.handlers?.isInteractionAllowed(rawPos) ?? true) ? rawPos : null;
      if (pos) this.handlers?.onEraseClick(pos);
    });
    stage.on('pointerdown', (event) => {
      if (event.button === 2) return; // handled by the `rightclick` listener above instead
      if (this.spaceHeld) {
        this.panFrom = { x: event.global.x, y: event.global.y };
        this.updateCursor(null, null);
        return;
      }
      const point = this.toLocalPoint(event);
      const rawPos = this.toGrid(event);
      const pos = rawPos && (this.handlers?.isInteractionAllowed(rawPos) ?? true) ? rawPos : null;
      if (pos) {
        const observableId = this.observablePositions.get(cellKey(pos));
        if (this.handlers?.canStartPipeDrag(pos)) {
          // Ambiguous until the first cell-crossing: a plain release-in-place resolves as a click
          // (see `stopPainting`), a move to a new cell resolves as a pipe-lay drag (see the
          // `pointermove` handler above).
          this.handlers.onPipeDragArmed();
          this.painting = true;
          this.lastPaintedCell = pos;
          this.pendingPipeStart = { pos, observableId };
          this.updateCursor(pos, null);
          return;
        }
        if (observableId !== undefined) {
          this.handlers?.onObservableClick(observableId);
          return; // never enters the paint-drag flow, so dragging over it can't toggle it
        }
        if (this.handlers?.isSubscriberRegion(pos)) {
          this.handlers.onSubscriberClick(pos);
          return; // never enters the paint-drag flow, so dragging over it can't toggle it
        }
      }
      const wall = this.hitWall(point);
      if (wall) {
        this.resizingEdge = wall;
        this.app.canvas.style.cursor = edgeAxis(wall) === 'x' ? 'ew-resize' : 'ns-resize';
        return; // never enters the paint-drag flow either
      }
      if (!pos) return;
      if (this.handlers?.isEmptyCell(pos)) {
        this.pendingPan = { x: event.global.x, y: event.global.y, pos };
        return;
      }
      this.painting = true;
      this.lastPaintedCell = pos;
      this.handlers?.onPaint(pos, null, null);
      this.updateCursor(pos, null);
    });
    const stopPainting = () => {
      if (this.panFrom) {
        this.panFrom = null;
        this.updateCursor(this.lastHoveredCell, null);
        return;
      }
      if (this.pendingPan) {
        // The press never moved — resolve it as the plain click it turned out to be.
        const { pos } = this.pendingPan;
        this.pendingPan = null;
        this.handlers?.onPaint(pos, null, null);
      }
      if (this.pendingPipeStart) {
        // The press never crossed into a new cell — resolve it as the plain click it turned out to be.
        const { pos, observableId } = this.pendingPipeStart;
        this.pendingPipeStart = null;
        if (observableId !== undefined) this.handlers?.onObservableClick(observableId);
        else this.handlers?.onPaint(pos, null, null);
      }
      this.painting = false;
      this.lastPaintedCell = null;
      this.resizingEdge = null;
      this.updateCursor(this.lastHoveredCell, null);
      this.handlers?.onPaintEnd();
    };
    stage.on('pointerup', stopPainting);
    stage.on('pointerupoutside', stopPainting);
    stage.on('pointerleave', () => {
      stopPainting();
      this.lastHoveredCell = null;
      this.handlers?.onHover(null);
      this.updateCursor(null, null);
    });
  }

  private isSameAsLastPainted(pos: GridPos): boolean {
    return this.lastPaintedCell !== null && samePos(this.lastPaintedCell, pos);
  }

  private updateCursor(pos: GridPos | null, hoveredWall: Direction | null): void {
    if (this.panFrom) {
      this.app.canvas.style.cursor = 'grabbing';
      return;
    }
    if (this.spaceHeld) {
      this.app.canvas.style.cursor = 'grab';
      return;
    }
    if (this.painting) {
      this.app.canvas.style.cursor = 'grabbing';
      return;
    }
    if (this.resizingEdge) return; // set directly at drag-start and left alone until release
    if (hoveredWall) {
      const growable = this.handlers?.canGrowSubscriberEdge(hoveredWall) ?? true;
      this.app.canvas.style.cursor = growable
        ? edgeAxis(hoveredWall) === 'x'
          ? 'ew-resize'
          : 'ns-resize'
        : 'not-allowed';
      return;
    }
    if (pos !== null && (this.handlers?.canStartPipeDrag(pos) ?? false)) {
      this.app.canvas.style.cursor = 'grab';
      return;
    }
    const clickable =
      pos !== null &&
      (this.observablePositions.has(cellKey(pos)) || (this.handlers?.isClickable(pos) ?? false));
    if (clickable) {
      this.app.canvas.style.cursor = 'pointer';
      return;
    }
    const refused = pos !== null && (this.handlers?.isRefused(pos) ?? false);
    this.app.canvas.style.cursor = refused ? 'not-allowed' : 'default';
  }
}

function cellKey(pos: GridPos): string {
  return `${pos.x},${pos.y}`;
}
