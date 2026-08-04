import { Component, computed, inject, signal } from '@angular/core';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import { sellMethodLabel, type SubscriberMethodName } from '@sim/content/market';
import { DEPOSIT_METHOD_NAME } from '@sim/content/treasury';
import {
  computeMenuPlacement,
  computeSubmenuOffset,
  menuRowTop,
} from './function-picker-placement';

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
        @for (service of services; track service.name) {
          <div class="relative" role="none">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="true"
              [attr.aria-expanded]="openService() === service.name"
              class="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
              (mouseenter)="openSubmenu(service.name)"
              (click)="toggleSubmenu(service.name)"
              (keydown.arrowright)="openSubmenu(service.name)"
            >
              {{ service.name }}
              <span aria-hidden="true">&rsaquo;</span>
            </button>
            @if (openService() === service.name) {
              <div
                class="pointer-events-auto absolute left-full max-h-[calc(100vh-1rem)] w-40 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900/95 p-1 shadow-xl"
                role="menu"
                [attr.aria-label]="service.name + ' methods'"
                [style.top.px]="submenuOffset($index, service.methods.length)"
              >
                @for (fn of service.methods; track fn) {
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
        }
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
  /**
   * Only the treasury. Selling is an operator's job now — the market is called from inside the pipe,
   * so nothing reaching a Subscriber is still for sale by the time it arrives.
   */
  protected readonly services: readonly {
    name: string;
    methods: readonly SubscriberMethodName[];
  }[] = [{ name: 'TreasuryService', methods: [DEPOSIT_METHOD_NAME] }];
  protected readonly sellMethodLabel = sellMethodLabel;
  protected readonly target = this.ui.functionPicker;
  protected readonly openService = signal<string | null>(null);
  protected readonly viewportTick = signal(0);

  protected readonly viewportSize = computed(() => {
    this.viewportTick();
    return { width: window.innerWidth, height: window.innerHeight };
  });

  protected readonly placement = computed(() => {
    const t = this.target();
    const rect = t ? this.viewport.gridCellRect(t.pos) : null;
    return computeMenuPlacement(rect, this.viewportSize(), this.services.length);
  });

  protected submenuOffset(index: number, methodCount: number): number {
    const rowTop = menuRowTop(this.placement().top, index);
    return computeSubmenuOffset(rowTop, methodCount, this.viewportSize());
  }

  protected openSubmenu(name: string): void {
    this.openService.set(name);
  }

  protected closeSubmenu(): void {
    this.openService.set(null);
  }

  protected toggleSubmenu(name: string): void {
    this.openService.update((open) => (open === name ? null : name));
  }

  protected pick(fn: SubscriberMethodName): void {
    const t = this.target();
    if (!t) return;
    if (t.row === undefined) this.engine.addSubscriberFunction(t.column, fn);
    else this.engine.replaceSubscriberFunction(t.column, t.row, fn);
    this.ui.functionPicker.set(null);
  }

  protected close(): void {
    this.ui.functionPicker.set(null);
    this.openService.set(null);
  }
}
