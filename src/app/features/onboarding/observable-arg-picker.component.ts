import { Component, computed, inject } from '@angular/core';
import { SLOT_REFUND_RATE, ofSlotCost } from '@sim/content/economy';
import type { ObservableEntity } from '@sim/core/entities';
import { findEntityAt } from '@sim/core/grid';
import type { GridPos } from '@sim/core/types';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { MaterialIconComponent } from '@app/shared/material-icon.component';

interface PickerTarget {
  pos: GridPos;
  observable: ObservableEntity;
  nextCost: number;
}

@Component({
  selector: 'app-observable-arg-picker',
  imports: [MaterialIconComponent],
  template: `
    @if (target(); as t) {
      <button
        type="button"
        class="pointer-events-auto fixed inset-0 z-40 cursor-default"
        aria-label="Close"
        (click)="close()"
      ></button>
      <div
        class="pointer-events-auto fixed z-50 flex max-w-80 flex-wrap items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/95 p-2 shadow-xl"
        role="group"
        aria-label="of arguments"
        [style.top.px]="placement().top"
        [style.left.px]="placement().left"
      >
        @for (material of t.observable.sequence; track $index) {
          <span class="relative">
            <app-material-icon [material]="material" [size]="28" />
            @if ($index === t.observable.sequence.length - 1) {
              <button
                type="button"
                class="absolute -top-1.5 -right-1.5 flex size-3.5 cursor-pointer items-center justify-center rounded-full bg-red-950 text-red-300 hover:bg-red-900"
                [attr.aria-label]="'Remove (refund Ƶ' + refundFor($index).toFixed(2) + ')'"
                (click)="removeSlot()"
              >
                <svg
                  viewBox="0 0 24 24"
                  class="size-2.5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="4"
                  stroke-linecap="round"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            }
          </span>
        }
        <button
          type="button"
          class="flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-600 px-2.5 text-[11px] font-bold text-emerald-50 hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
          [disabled]="!canAfford()"
          (click)="buyNextSlot()"
        >
          +Ƶ{{ t.nextCost }}
        </button>
      </div>
    }
  `,
  host: {
    '(document:keydown.escape)': 'close()',
  },
})
export class ObservableArgPickerComponent {
  private readonly tools = inject(BuildToolService);
  private readonly engine = inject(SimEngineService);
  private readonly viewport = inject(GameViewportService);
  private readonly onboarding = inject(OnboardingService);

  /** A blocking onboarding splash takes precedence over this popover — see `isBlockingSplashActive`. */
  protected readonly target = computed<PickerTarget | null>(() => {
    if (this.onboarding.isBlockingSplashActive()) return null;
    const pos = this.tools.selectedCell();
    if (!pos) return null;
    const entity = findEntityAt(this.engine.state(), pos);
    if (!entity || entity.kind !== 'observable') return null;
    const observable = this.engine.state().observables[entity.id];
    if (observable.kind !== 'of') return null;
    return { pos, observable, nextCost: ofSlotCost(observable.sequence.length) };
  });

  protected readonly canAfford = computed(() => {
    const t = this.target();
    return t !== null && this.engine.state().economy.cash >= t.nextCost;
  });

  /**
   * To the cell's right, not below it — the "configure-observable" coach-mark anchors its own bubble
   * below this same cell, and a shared offset would stack the two on top of each other.
   */
  protected readonly placement = computed(() => {
    const t = this.target();
    const rect = t ? this.viewport.gridCellRect(t.pos) : null;
    return rect ? { top: rect.top, left: rect.right + 4 } : { top: 0, left: 0 };
  });

  protected refundFor(index: number): number {
    return ofSlotCost(index) * SLOT_REFUND_RATE;
  }

  protected buyNextSlot(): void {
    const t = this.target();
    if (t) this.engine.buyObservableSlot(t.pos);
  }

  protected removeSlot(): void {
    const t = this.target();
    if (t) this.engine.removeObservableSlot(t.pos);
  }

  protected close(): void {
    this.tools.selectCell(null);
  }
}
