import { Component, computed, inject, signal } from '@angular/core';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import { SELL_METHOD_NAMES, sellMethodLabel, type SellMethodName } from '@sim/content/market';
import { computeMenuPlacement, computeSubmenuOffset } from './function-picker-placement';

@Component({
  selector: 'app-function-picker',
  template: `
    @if (target(); as t) {
      <button
        type="button"
        class="pointer-events-auto fixed inset-0 z-40 cursor-default"
        aria-label="Close function picker"
        (click)="close()"
      ></button>
      <div
        class="pointer-events-auto fixed z-50 w-44 rounded-lg border border-slate-700 bg-slate-900/95 p-1 shadow-xl"
        role="menu"
        aria-label="Add a function"
        [style.top.px]="placement().top"
        [style.left.px]="placement().left"
        (mouseleave)="closeSubmenu()"
      >
        <div role="none">
          <button
            type="button"
            role="menuitem"
            aria-haspopup="true"
            [attr.aria-expanded]="submenuOpen()"
            class="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
            (mouseenter)="openSubmenu()"
            (click)="toggleSubmenu()"
            (keydown.arrowright)="openSubmenu()"
          >
            MarketService
            <span aria-hidden="true">&rsaquo;</span>
          </button>
          @if (submenuOpen()) {
            <div
              class="pointer-events-auto absolute left-full ml-1 max-h-[calc(100vh-1rem)] w-40 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900/95 p-1 shadow-xl"
              role="menu"
              aria-label="MarketService methods"
              [style.top.px]="submenuOffset()"
            >
              @for (fn of methods; track fn) {
                <button
                  type="button"
                  role="menuitem"
                  class="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
                  (click)="pick(fn)"
                >
                  {{ sellMethodLabel(fn) }}
                </button>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
  host: {
    '(document:keydown.escape)': 'close()',
    '(window:resize)': 'viewportTick.update(n => n + 1)',
  },
})
export class FunctionPickerComponent {
  private readonly ui = inject(UiStateService);
  private readonly engine = inject(SimEngineService);
  private readonly viewport = inject(GameViewportService);
  protected readonly methods = SELL_METHOD_NAMES;
  protected readonly sellMethodLabel = sellMethodLabel;
  protected readonly target = this.ui.functionPicker;
  protected readonly submenuOpen = signal(false);
  protected readonly viewportTick = signal(0);

  protected readonly viewportSize = computed(() => {
    this.viewportTick();
    return { width: window.innerWidth, height: window.innerHeight };
  });

  protected readonly placement = computed(() => {
    const t = this.target();
    const rect = t ? this.viewport.gridCellRect(t.pos) : null;
    return computeMenuPlacement(rect, this.viewportSize());
  });

  protected readonly submenuOffset = computed(() =>
    computeSubmenuOffset(this.placement().top, this.methods.length, this.viewportSize()),
  );

  protected openSubmenu(): void {
    this.submenuOpen.set(true);
  }

  protected closeSubmenu(): void {
    this.submenuOpen.set(false);
  }

  protected toggleSubmenu(): void {
    this.submenuOpen.update((open) => !open);
  }

  protected pick(fn: SellMethodName): void {
    const t = this.target();
    if (!t) return;
    if (t.row === undefined) this.engine.addSubscriberFunction(t.column, fn);
    else this.engine.replaceSubscriberFunction(t.column, t.row, fn);
    this.ui.functionPicker.set(null);
  }

  protected close(): void {
    this.ui.functionPicker.set(null);
    this.submenuOpen.set(false);
  }
}
