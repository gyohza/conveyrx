import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import type { Subscription } from 'rxjs';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { PixiAppFactory } from '@app/core/services/pixi-app-factory.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { TileThumbnailService } from '@app/core/services/tile-thumbnail.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import type { PixiGameApp } from '@render/pixi-app';
import type { Preview } from '@render/sync/world-renderer';
import { findBaseEntryConveyor } from '@sim/core/base';
import { findEntityAt } from '@sim/core/grid';
import { feederDirection, inferConveyorDirection } from '@sim/core/routing';
import type { Direction, GridPos } from '@sim/core/types';

@Component({
  selector: 'app-game-canvas',
  template: `<div
    #host
    class="h-full w-full"
    role="img"
    aria-label="Factory simulation view"
  ></div>`,
})
export class GameCanvasComponent {
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly engine = inject(SimEngineService);
  private readonly tools = inject(BuildToolService);
  private readonly onboarding = inject(OnboardingService);
  private readonly pixiAppFactory = inject(PixiAppFactory);
  private readonly viewport = inject(GameViewportService);
  private readonly thumbnails = inject(TileThumbnailService);
  private readonly ui = inject(UiStateService);
  private pixiApp?: PixiGameApp;
  private readonly subscriptions: Subscription[] = [];
  private hoveredCell: GridPos | null = null;
  private activeDragDirection: Direction | null = null;
  private layingPipe = false;
  private destroyed = false;

  constructor() {
    afterNextRender(() => void this.mount());
    inject(DestroyRef).onDestroy(() => this.teardown());
    effect(() => {
      this.tools.tool();
      this.engine.state();
      this.refreshPreview();
    });
    // Read `selectedCell()` unconditionally before the `pixiApp?.` check: gating it behind the
    // optional chain would let the very first run (pixiApp still undefined pre-mount)
    // short-circuit past the signal read entirely, so the effect would never re-fire on change.
    effect(() => {
      const pos = this.tools.selectedCell();
      this.pixiApp?.setSelection(pos);
    });
  }

  private async mount(): Promise<void> {
    const app = await this.pixiAppFactory.create(this.host().nativeElement, this.engine.state());
    if (this.destroyed) {
      app.destroy();
      return;
    }
    this.pixiApp = app;
    this.viewport.register(app);
    app.setInteractionHandlers({
      onHover: (pos) => {
        this.hoveredCell = pos;
        this.ui.hoveredPos.set(pos);
        this.refreshPreview();
      },
      onPaint: (pos, dragDirection, previousCell) => {
        if (dragDirection) this.activeDragDirection = dragDirection;
        this.applyTool(pos, dragDirection, previousCell);
      },
      onPaintEnd: () => {
        this.activeDragDirection = null;
        this.layingPipe = false;
        this.refreshPreview();
      },
      canStartPipeDrag: (pos) => this.canStartPipeDrag(pos),
      onPipeDragArmed: () => {
        // Closes an open config picker (e.g. `of`'s value picker) anchored to this cell before the
        // drag has a chance to move underneath it — see `InteractionHandlers.onPipeDragArmed`.
        this.tools.selectCell(null);
      },
      onPipeDragStart: () => {
        this.layingPipe = true;
      },
      onSourceClick: (sourceId) => {
        const position = this.engine.state().sources[sourceId]?.position;
        if (!position) return;
        if (this.tools.tool() === 'erase') {
          if (this.canEraseAt(position)) this.engine.erase(position);
        } else if (this.tools.tool() === null) {
          this.tools.selectCell(position);
        }
      },
      onSubscriberClick: (pos) => {
        if (this.tools.tool() === 'erase') return;
        if (this.engine.state().base === null) {
          this.engine.place({ type: 'subscriber' }, pos);
          return;
        }
        const entry = findBaseEntryConveyor(this.engine.state());
        if (entry && entry.position.x === pos.x && entry.position.y === pos.y) {
          if (this.onboarding.canSubscribe()) this.engine.toggleSubscribe();
          return;
        }
        const slot = this.engine.subscriberSlotInfo(pos);
        if (slot?.state === 'next-empty') {
          this.ui.functionPicker.set({ column: slot.column, pos });
          return;
        }
        if (this.onboarding.canSubscribe()) this.engine.toggleSubscribe();
      },
      onSubscriberEdgeDrag: (edge, direction) => {
        if (edge === 'east') {
          if (direction < 0) return; // no "un-reveal a column" gesture is defined
          const column = this.engine.nextRevealableColumn();
          if (column) this.engine.revealSubscriberColumn(column);
          return;
        }
        this.engine.growSubscriberBox(edge, direction);
      },
      isSubscriberRegion: (pos) => this.engine.isSubscriberRegion(pos),
      isClickable: (pos) => this.isClickable(pos),
      isInteractionAllowed: (pos) => this.onboarding.isMapInteractionAllowed(pos),
    });
    this.subscriptions.push(
      this.engine.events.subscribe((events) => app.applyEvents(this.engine.state(), events)),
      this.engine.layoutChanged.subscribe(() => {
        app.rebuildStatic(this.engine.state());
        app.refreshCursor();
      }),
      this.engine.sourceSubscriptionChanged.subscribe(({ subscribed }) =>
        app.setSubscribed(this.engine.state(), subscribed),
      ),
      this.engine.historyRestored.subscribe(() => app.clearPackets()),
      this.ui.resetRequested.subscribe(() => void this.playResetTransition()),
    );
    const tileThumbnails = await app.extractThumbnails();
    this.thumbnails.set('map', tileThumbnails.map);
    this.thumbnails.set('filter', tileThumbnails.filter);
    this.thumbnails.set('take', tileThumbnails.take);
    this.thumbnails.set('of', tileThumbnails.of);
    this.thumbnails.set('from', tileThumbnails.from);
  }

  private applyTool(
    pos: GridPos,
    dragDirection: Direction | null,
    previousCell: GridPos | null,
  ): void {
    if (this.layingPipe) {
      // previousCell was placed pointing straight on when entered; a turn now reveals it's a
      // corner, so re-aim it toward the cell we're entering.
      if (dragDirection && previousCell) this.engine.redirectConveyor(previousCell, dragDirection);
      const direction = dragDirection ?? inferConveyorDirection(this.engine.state(), pos);
      this.engine.place({ type: 'conveyor', direction }, pos);
      return;
    }
    const tool = this.tools.tool();
    if (tool === null) {
      const selected = this.canEraseAt(pos) ? pos : null;
      this.tools.selectCell(selected);
      this.pixiApp?.setSelection(selected);
      return;
    }
    if (tool === 'erase') {
      if (this.canEraseAt(pos)) this.engine.erase(pos);
      return;
    }
    const request = this.tools.buildRequest();
    if (!request) return;
    const result = this.engine.place(request, pos);
    // `of` starts with an empty argument list — nothing spawns until it's configured, so open its
    // config immediately rather than leaving the player to guess they need to select it themselves.
    if (result.ok && request.type === 'source' && request.kind === 'of') {
      this.tools.selectCell(pos);
    }
  }

  private isClickable(pos: GridPos): boolean {
    return this.tools.tool() === null ? this.canEraseAt(pos) : true;
  }

  private canStartPipeDrag(pos: GridPos): boolean {
    if (this.tools.tool() !== null) return false;
    // The entry conveyor plugged into the Subscriber is where a plain click toggles the
    // subscription — it must never be claimed as a drag-start cell, or that click can never land.
    if (this.engine.isSubscriberRegion(pos)) return false;
    const kind = findEntityAt(this.engine.state(), pos)?.kind;
    return kind === 'source' || kind === 'conveyor';
  }

  /** Dissolves the current layout away, resets underneath it, then brings the fresh grid back in. */
  private async playResetTransition(): Promise<void> {
    if (!this.pixiApp) return;
    await this.pixiApp.playDissolveOut();
    this.engine.resetGame();
    this.onboarding.reset();
    await this.pixiApp.playDissolveIn();
  }

  /**
   * The player must not delete the source out from under themselves mid-way through the scripted
   * onboarding arc — several coach-marks anchor to it and its pipe connection by grid position.
   */
  private canEraseAt(pos: GridPos): boolean {
    if (!this.engine.canErase(pos)) return false;
    const kind = findEntityAt(this.engine.state(), pos)?.kind;
    return kind !== 'source' || this.onboarding.canEraseSource();
  }

  private refreshPreview(): void {
    if (!this.pixiApp) return;
    this.pixiApp.setPreview(this.buildPreview());
  }

  private buildPreview(): Preview | null {
    const pos = this.hoveredCell;
    if (!pos) return null;
    if (this.layingPipe) {
      const state = this.engine.state();
      const feeder = this.activeDragDirection ?? feederDirection(state, pos);
      const direction = feeder ?? inferConveyorDirection(state, pos);
      return {
        kind: 'build',
        pos,
        tool: 'conveyor',
        direction,
        omnidirectional: feeder === null,
        valid: this.engine.canPlace({ type: 'conveyor', direction }, pos),
      };
    }
    const tool = this.tools.tool();
    if (tool === null) return { kind: 'hover', pos };
    if (tool === 'erase') return { kind: 'erase', pos, valid: this.canEraseAt(pos) };
    const request = this.tools.buildRequest();
    if (!request) return { kind: 'hover', pos };
    return {
      kind: 'build',
      pos,
      tool,
      direction: 'east',
      valid: this.engine.canPlace(request, pos),
    };
  }

  private teardown(): void {
    this.destroyed = true;
    this.subscriptions.forEach((s) => s.unsubscribe());
    this.viewport.clear();
    this.pixiApp?.destroy();
  }
}
