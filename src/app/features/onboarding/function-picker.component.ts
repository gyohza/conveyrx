import { Component, computed, inject } from '@angular/core';
import { GameViewportService } from '../../core/services/game-viewport.service';
import { SimEngineService } from '../../core/services/sim-engine.service';
import { UiStateService } from '../../core/services/ui-state.service';
import type { SubscriberFunctionKind } from '@sim/core/subscriber';

/** Every function the player can currently drop into a Subscriber column — just `sell` for now. */
const AVAILABLE_FUNCTIONS: readonly SubscriberFunctionKind[] = ['sell'];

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
        class="pointer-events-auto fixed z-50 w-36 rounded-lg border border-slate-700 bg-slate-900/95 p-1 shadow-xl"
        role="menu"
        aria-label="Add a function"
        [style.top.px]="placement().top"
        [style.left.px]="placement().left"
      >
        @for (fn of functions; track fn) {
          <button
            type="button"
            role="menuitem"
            class="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
            (click)="pick(fn)"
          >
            {{ fn }}
          </button>
        }
      </div>
    }
  `,
  host: {
    '(document:keydown.escape)': 'close()',
  },
})
export class FunctionPickerComponent {
  private readonly ui = inject(UiStateService);
  private readonly engine = inject(SimEngineService);
  private readonly viewport = inject(GameViewportService);
  protected readonly functions = AVAILABLE_FUNCTIONS;
  protected readonly target = this.ui.functionPicker;

  protected readonly placement = computed(() => {
    const t = this.target();
    const rect = t ? this.viewport.gridCellRect(t.pos) : null;
    return rect ? { top: rect.bottom + 4, left: rect.left } : { top: 0, left: 0 };
  });

  protected pick(fn: SubscriberFunctionKind): void {
    const t = this.target();
    if (!t) return;
    this.engine.addSubscriberFunction(t.column, fn);
    this.ui.functionPicker.set(null);
  }

  protected close(): void {
    this.ui.functionPicker.set(null);
  }
}
