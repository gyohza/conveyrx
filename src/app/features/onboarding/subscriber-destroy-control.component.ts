import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import type { ElementRef } from '@angular/core';
import { GameViewportService } from '../../core/services/game-viewport.service';
import { OnboardingService } from '../../core/services/onboarding.service';
import { SimEngineService } from '../../core/services/sim-engine.service';

@Component({
  selector: 'app-subscriber-destroy-control',
  template: `
    @if (anchorPlacement(); as placement) {
      <button
        type="button"
        class="pointer-events-auto fixed z-30 flex size-6 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-red-900/60 bg-red-950/90 text-red-300 shadow-lg transition-colors hover:bg-red-900 hover:text-red-100"
        aria-label="Remove Subscriber"
        [style.top.px]="placement.top"
        [style.left.px]="placement.left"
        (click)="requestDestroy()"
      >
        <svg
          viewBox="0 0 24 24"
          class="size-3.5"
          fill="none"
          stroke="currentColor"
          stroke-width="3"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    }
    @if (confirming()) {
      <button
        type="button"
        class="pointer-events-auto fixed inset-0 z-40 cursor-default"
        aria-label="Cancel"
        (click)="cancel()"
      ></button>
      <div
        class="pointer-events-auto fixed z-50 w-72 rounded-lg border border-slate-700 bg-slate-900/95 p-4 shadow-xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="subscriber-destroy-title"
        [style.top.px]="dialogPlacement().top"
        [style.left.px]="dialogPlacement().left"
      >
        <h2 id="subscriber-destroy-title" class="text-sm font-semibold text-slate-100">
          Remove Subscriber?
        </h2>
        <p class="mt-1 text-xs text-slate-400">
          This box has functions configured — removing it discards them, along with any packets in
          flight.
        </p>
        <div class="mt-3 flex justify-end gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-md px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            (click)="cancel()"
          >
            Cancel
          </button>
          <button
            #confirmButton
            type="button"
            class="cursor-pointer rounded-md bg-red-700 px-2.5 py-1.5 text-xs font-medium text-red-50 hover:bg-red-600"
            aria-label="Confirm remove"
            (click)="confirmDestroy()"
          >
            Remove
          </button>
        </div>
      </div>
    }
  `,
  host: {
    '(document:keydown.escape)': 'cancel()',
  },
})
export class SubscriberDestroyControlComponent {
  private readonly engine = inject(SimEngineService);
  private readonly viewport = inject(GameViewportService);
  private readonly onboarding = inject(OnboardingService);
  private readonly confirmButton = viewChild<ElementRef<HTMLButtonElement>>('confirmButton');

  protected readonly confirming = signal(false);

  private readonly anchor = computed(() => this.engine.subscriberDestroyCorner());

  private readonly visible = computed(() => {
    if (this.anchor() === null) return false;
    if (this.engine.state().subscribed) return false;
    return this.onboarding.canEraseObservable();
  });

  protected readonly anchorPlacement = computed(() => {
    if (!this.visible()) return null;
    const anchor = this.anchor();
    if (!anchor) return null;
    const rect = this.viewport.gridCellRect(anchor.pos);
    if (!rect) return null;
    return {
      top: anchor.ySide === 'max' ? rect.bottom : rect.top,
      left: anchor.xSide === 'max' ? rect.right : rect.left,
    };
  });

  protected readonly dialogPlacement = computed(() => {
    const placement = this.anchorPlacement();
    return placement ? { top: placement.top + 12, left: placement.left + 12 } : { top: 0, left: 0 };
  });

  constructor() {
    effect(() => {
      if (this.confirming()) this.confirmButton()?.nativeElement.focus();
    });
  }

  protected requestDestroy(): void {
    if (this.engine.isSubscriptionEmpty()) {
      this.engine.removeBase();
      return;
    }
    this.confirming.set(true);
  }

  protected confirmDestroy(): void {
    this.engine.removeBase();
    this.confirming.set(false);
  }

  protected cancel(): void {
    this.confirming.set(false);
  }
}
