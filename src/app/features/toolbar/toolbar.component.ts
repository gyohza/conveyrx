import { Component, computed, inject } from '@angular/core';
import { everAffordable } from '@sim/content/economy';
import { MACHINE_DEFS } from '@sim/content/machine-defs';
import { SOURCE_KINDS } from '@sim/content/source-kinds';
import type { SourceKind } from '@sim/content/source-kinds';
import { buildCost } from '@sim/core/editing';
import type { MachineKind } from '@sim/core/entities';
import { findEntityAt } from '@sim/core/grid';
import type { GridPos } from '@sim/core/types';
import { BuildToolService } from '@app/core/services/build-tool.service';
import type { ToolId } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { TileThumbnailService } from '@app/core/services/tile-thumbnail.service';
import type { ThumbnailKey } from '@app/core/services/tile-thumbnail.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import { ToolButtonComponent } from './tool-button.component';

/** Below this, a press-and-release on a creation button resolves as a plain click, not a drag. */
const DRAG_THRESHOLD_PX = 8;

interface ToolButton {
  id: ToolId | null;
  label: string;
  detail: string;
  cost: number | null;
  /** Absent for drag-only build tools — a plain click/hotkey press must never arm them. */
  hotkey?: string;
  thumbnailKey?: ThumbnailKey;
  icon?: 'cursor' | 'erase';
  tooltip?: string;
  docsUrl?: string;
}

function isSourceKind(kind: SourceKind | MachineKind): kind is SourceKind {
  return kind in SOURCE_KINDS;
}

const SECTION_CLASSES =
  'flex flex-row items-center gap-2 landscape:w-full landscape:flex-col landscape:items-stretch';
const DIVIDER_CLASSES =
  'mx-1 h-8 w-px shrink-0 bg-slate-700 landscape:mx-0 landscape:my-1 landscape:h-px landscape:w-full';
const HEADER_CLASSES =
  'hidden px-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase landscape:block';

@Component({
  selector: 'app-toolbar',
  imports: [ToolButtonComponent],
  template: `
    <nav
      class="pointer-events-auto relative z-[35] flex flex-row items-center gap-2 overflow-x-auto border-t border-slate-800 bg-slate-900 px-2 py-2 landscape:h-full landscape:w-60 landscape:flex-col landscape:items-stretch landscape:overflow-x-hidden landscape:overflow-y-auto landscape:border-t-0 landscape:border-r landscape:py-3"
      aria-label="Build tools"
    >
      <h2 [class]="HEADER_CLASSES">Tools</h2>
      <section [class]="SECTION_CLASSES">
        @for (button of toolButtons(); track button.id) {
          <app-tool-button
            [id]="button.id"
            [label]="button.label"
            [detail]="button.detail"
            [cost]="button.cost"
            [hotkey]="button.hotkey"
            [icon]="button.icon"
            [pressed]="button.id === null"
            [affordable]="isAffordable(button)"
            (picked)="onSelectButton(button.id)"
            (pointerdown)="onDragPointerDown($event, button)"
          />
        }
      </section>

      <div [class]="DIVIDER_CLASSES" aria-hidden="true"></div>

      <h2 [class]="HEADER_CLASSES">Creation</h2>
      <section [class]="SECTION_CLASSES">
        @for (button of creationButtons(); track button.id) {
          <app-tool-button
            [id]="button.id"
            [label]="button.label"
            [detail]="button.detail"
            [cost]="button.cost"
            [thumbnailUrl]="thumbnailUrl(button.thumbnailKey)"
            [tooltip]="button.tooltip"
            [docsUrl]="button.docsUrl"
            [affordable]="isAffordable(button)"
            (pointerdown)="onDragPointerDown($event, button)"
          />
        }
      </section>

      <div [class]="DIVIDER_CLASSES" aria-hidden="true"></div>

      <h2 [class]="HEADER_CLASSES">Operators</h2>
      <section [class]="SECTION_CLASSES">
        @for (button of operatorButtons(); track button.id) {
          <app-tool-button
            [id]="button.id"
            [label]="button.label"
            [detail]="button.detail"
            [cost]="button.cost"
            [thumbnailUrl]="thumbnailUrl(button.thumbnailKey)"
            [tooltip]="button.tooltip"
            [docsUrl]="button.docsUrl"
            [affordable]="isAffordable(button)"
            (pointerdown)="onDragPointerDown($event, button)"
          />
        }
      </section>
    </nav>
    @if (ui.toolbarDrag(); as drag) {
      <div
        class="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-sky-400 bg-sky-950/90 px-2.5 py-1.5 text-sm font-semibold text-sky-100 shadow-xl"
        [style.left.px]="drag.x"
        [style.top.px]="drag.y"
      >
        {{ dragLabel(drag.kind) }}
      </div>
    }
  `,
  host: {
    '(document:keydown)': 'onKeydown($event)',
    '(document:pointermove)': 'onDocPointerMove($event)',
    '(document:pointerup)': 'onDocPointerUp($event)',
  },
})
export class ToolbarComponent {
  protected readonly tools = inject(BuildToolService);
  protected readonly ui = inject(UiStateService);
  private readonly thumbnails = inject(TileThumbnailService);
  private readonly engine = inject(SimEngineService);
  private readonly onboarding = inject(OnboardingService);
  private readonly viewport = inject(GameViewportService);
  protected readonly SECTION_CLASSES = SECTION_CLASSES;
  protected readonly DIVIDER_CLASSES = DIVIDER_CLASSES;
  protected readonly HEADER_CLASSES = HEADER_CLASSES;
  private dragStart: { x: number; y: number } | null = null;
  private dragKind: SourceKind | MachineKind | 'erase' | null = null;

  protected readonly toolButtons = computed<ToolButton[]>(() => [
    {
      id: null,
      label: 'Cursor',
      detail: 'select / inspect / draw pipe',
      cost: null,
      hotkey: 'c',
      icon: 'cursor',
    },
    { id: 'erase', label: 'Erase', detail: 'full refund', cost: null, icon: 'erase' },
  ]);

  protected readonly creationButtons = computed<ToolButton[]>(() => {
    const peakCash = this.engine.state().economy.peakCash;
    return (['of', 'from'] as const)
      .map((kind) => {
        const def = SOURCE_KINDS[kind];
        return {
          id: kind,
          label: def.label,
          detail: def.description,
          cost: def.cost,
          thumbnailKey: kind,
          tooltip: def.expandedDescription,
          docsUrl: def.docsUrl,
        };
      })
      .filter((button) => everAffordable(peakCash, button.cost));
  });

  protected readonly operatorButtons = computed<ToolButton[]>(() => {
    const peakCash = this.engine.state().economy.peakCash;
    return (['map', 'filter', 'take'] as const)
      .map((kind) => {
        const def = MACHINE_DEFS[kind];
        return {
          id: kind,
          label: def.label,
          detail: def.description,
          cost: buildCost({ type: 'machine', kind }),
          thumbnailKey: kind,
          tooltip: def.expandedDescription,
          docsUrl: def.docsUrl,
        };
      })
      .filter((button) => everAffordable(peakCash, button.cost));
  });

  private readonly buttons = computed<ToolButton[]>(() => [
    ...this.toolButtons(),
    ...this.creationButtons(),
    ...this.operatorButtons(),
  ]);

  protected thumbnailUrl(key: ThumbnailKey | undefined): string | undefined {
    return key ? this.thumbnails.thumbnails()[key] : undefined;
  }

  protected isAffordable(button: ToolButton): boolean {
    return button.cost === null || this.engine.state().economy.cash >= button.cost;
  }

  protected onSelectButton(id: ToolId | null): void {
    if (id === null) this.tools.deselect();
    else this.tools.select(id);
  }

  protected dragLabel(kind: SourceKind | MachineKind | 'erase'): string {
    if (kind === 'erase') return 'Erase';
    return isSourceKind(kind) ? SOURCE_KINDS[kind].label : MACHINE_DEFS[kind].label;
  }

  protected onDragPointerDown(event: PointerEvent, button: ToolButton): void {
    if (!this.isAffordable(button) || button.id === null) return;
    this.dragStart = { x: event.clientX, y: event.clientY };
    this.dragKind = button.id;
  }

  protected onDocPointerMove(event: PointerEvent): void {
    if (!this.dragKind || !this.dragStart) return;
    if (!this.ui.toolbarDrag()) {
      const dx = event.clientX - this.dragStart.x;
      const dy = event.clientY - this.dragStart.y;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    }
    this.ui.toolbarDrag.set({ kind: this.dragKind, x: event.clientX, y: event.clientY });
  }

  protected onDocPointerUp(event: PointerEvent): void {
    const drag = this.ui.toolbarDrag();
    this.dragStart = null;
    this.dragKind = null;
    if (!drag) return;
    this.ui.toolbarDrag.set(null);
    const pos = this.viewport.cellAtClientPoint(event.clientX, event.clientY);
    if (!pos) return;
    if (drag.kind === 'erase') {
      if (this.canErase(pos)) this.engine.erase(pos);
      return;
    }
    const request = isSourceKind(drag.kind)
      ? ({ type: 'source', kind: drag.kind } as const)
      : ({ type: 'machine', kind: drag.kind } as const);
    const result = this.engine.place(request, pos);
    if (result.ok && drag.kind === 'of') this.tools.selectCell(pos);
  }

  /** The source is fixed in place while the scripted onboarding setup arc is still in progress. */
  private canErase(pos: GridPos): boolean {
    if (this.engine.isActive(pos)) return false;
    const kind = findEntityAt(this.engine.state(), pos)?.kind;
    return kind !== 'source' || this.onboarding.canEraseSource();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

    const key = event.key.toLowerCase();
    switch (key) {
      case 'escape':
        if (this.tools.selectedCell()) this.tools.selectCell(null);
        else this.tools.deselect();
        break;
      case 'delete':
      case 'backspace': {
        const pos = this.tools.selectedCell();
        if (pos && this.canErase(pos)) {
          event.preventDefault();
          this.engine.erase(pos);
          this.tools.selectCell(null);
        }
        break;
      }
      default: {
        const match = this.buttons().find((b) => b.hotkey === key);
        if (match && this.isAffordable(match)) this.onSelectButton(match.id);
      }
    }
  }
}
