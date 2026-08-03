import { Component, computed, inject } from '@angular/core';
import { SLOT_REFUND_RATE, intervalPeriodCost, ofSlotCost } from '@sim/content/economy';
import { CREATION_KINDS } from '@sim/content/creation-kinds';
import { ticksToMs } from '@sim/content/timing';
import type { ObservableEntity } from '@sim/core/entities';
import { findEntityAt } from '@sim/core/grid';
import type { MaterialId } from '@sim/content/materials';
import type { EntityId, GridPos } from '@sim/core/types';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { MaterialIconComponent } from '@app/shared/material-icon.component';
import { UncertainMaterialIconComponent } from '@app/shared/uncertain-material-icon.component';
import { CHIP_BASE } from './arg-picker-chip';

interface PickerTarget {
  pos: GridPos;
  observable: ObservableEntity;
  nextCost: number;
}

/** `material` is null while the slot is still unrolled — on a single-yield source there is only one
 * outcome, so it settles the moment the slot is bought. */
interface SlotView {
  material: MaterialId | null;
  removable: boolean;
  refund: number;
}

@Component({
  selector: 'app-observable-arg-picker',
  imports: [MaterialIconComponent, UncertainMaterialIconComponent],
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
        [attr.aria-label]="CREATION_KINDS[t.observable.kind].label + ' arguments'"
        [style.top.px]="placement().top"
        [style.left.px]="placement().left"
      >
        @if (t.observable.kind === 'interval') {
          @for (ticks of CREATION_KINDS.interval.availablePeriodTicks; track ticks) {
            <button
              type="button"
              [class]="CHIP_BASE"
              [class.border-emerald-500]="t.observable.periodTicks === ticks"
              [class.bg-emerald-950]="t.observable.periodTicks === ticks"
              [class.text-emerald-300]="t.observable.periodTicks === ticks"
              [class.border-slate-700]="t.observable.periodTicks !== ticks"
              [class.text-slate-300]="t.observable.periodTicks !== ticks"
              [attr.aria-pressed]="t.observable.periodTicks === ticks"
              [disabled]="!canAffordPeriod(t.observable, ticks)"
              (click)="pickPeriod(t.pos, ticks)"
            >
              {{ ticksToMs(ticks) }}ms (Ƶ{{ intervalPeriodCost(ticks) }})
            </button>
          }
        }
        @for (slot of slots(); track $index) {
          <span class="relative">
            @if (slot.material; as material) {
              <app-material-icon [material]="material" [size]="28" />
            } @else {
              <app-uncertain-material-icon [yields]="t.observable.yields" [size]="28" />
            }
            @if (slot.removable) {
              <button
                type="button"
                class="absolute -top-1.5 -right-1.5 flex size-3.5 cursor-pointer items-center justify-center rounded-full bg-red-950 text-red-300 hover:bg-red-900"
                [attr.aria-label]="'Remove (refund Ƶ' + slot.refund.toFixed(2) + ')'"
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
        @if (t.observable.kind === 'of') {
          <button
            type="button"
            class="flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-600 px-2.5 text-[11px] font-bold text-emerald-50 hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
            [disabled]="!canAfford()"
            (click)="buyNextSlot()"
          >
            +Ƶ{{ t.nextCost }}
          </button>
        }
        @if (subjects().length > 0) {
          <span class="w-full text-[11px] text-slate-400">completes to</span>
          @for (subject of subjects(); track subject.id) {
            <button
              type="button"
              [class]="CHIP_BASE"
              [class.border-emerald-500]="t.observable.completesTo === subject.id"
              [class.bg-emerald-950]="t.observable.completesTo === subject.id"
              [class.text-emerald-300]="t.observable.completesTo === subject.id"
              [class.border-slate-700]="t.observable.completesTo !== subject.id"
              [class.text-slate-300]="t.observable.completesTo !== subject.id"
              [attr.aria-pressed]="t.observable.completesTo === subject.id"
              (click)="toggleCompletesTo(t.pos, t.observable, subject.id)"
            >
              {{ subject.name }}
            </button>
          }
        }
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
  protected readonly CREATION_KINDS = CREATION_KINDS;
  protected readonly CHIP_BASE = CHIP_BASE;
  protected readonly ticksToMs = ticksToMs;
  protected readonly intervalPeriodCost = intervalPeriodCost;

  /** A blocking onboarding splash takes precedence over this popover — see `isBlockingSplashActive`. */
  protected readonly target = computed<PickerTarget | null>(() => {
    if (this.onboarding.isBlockingSplashActive()) return null;
    const pos = this.tools.selectedCell();
    if (!pos) return null;
    const entity = findEntityAt(this.engine.state(), pos);
    if (!entity || entity.kind !== 'observable') return null;
    const observable = this.engine.state().observables[entity.id];
    // `from` takes no arguments of its own, so it only earns a popover once there is a channel its
    // completion could be wired to — otherwise it would open empty.
    const hasSubjects = Object.keys(this.engine.state().subjects).length > 0;
    if (observable.kind === 'from' && !hasSubjects) return null;
    return { pos, observable, nextCost: ofSlotCost(observable.slotCosts.length) };
  });

  protected readonly slots = computed<SlotView[]>(() => {
    const observable = this.target()?.observable;
    if (!observable) return [];
    const settled = observable.yields.length === 1 ? observable.yields[0].material : null;
    return observable.slotCosts.map((_, index) => ({
      material: observable.sequence[index] ?? settled,
      removable: index === observable.slotCosts.length - 1 && index >= observable.cursor,
      refund: ofSlotCost(index) * SLOT_REFUND_RATE,
    }));
  });

  protected readonly subjects = computed(() => Object.values(this.engine.state().subjects));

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

  protected canAffordPeriod(observable: ObservableEntity, periodTicks: number): boolean {
    const current = observable.periodTicks;
    const delta =
      intervalPeriodCost(periodTicks) - (current === null ? 0 : intervalPeriodCost(current));
    return delta <= 0 || this.engine.state().economy.cash >= delta;
  }

  protected pickPeriod(pos: GridPos, periodTicks: number): void {
    this.engine.setObservablePeriod(pos, periodTicks);
  }

  /** Clicking the channel it already publishes to unwires it, so the same chip is both on and off. */
  protected toggleCompletesTo(
    pos: GridPos,
    observable: ObservableEntity,
    subjectId: EntityId,
  ): void {
    this.engine.setObservableCompletesTo(
      pos,
      observable.completesTo === subjectId ? null : subjectId,
    );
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
