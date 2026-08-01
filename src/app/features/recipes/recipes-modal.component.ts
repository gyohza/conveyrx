import { Component, ElementRef, computed, inject, signal, viewChildren } from '@angular/core';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import { ModalDialogComponent } from '@app/shared/modal-dialog.component';
import { buildRecipeGraph } from '@sim/content/recipe-graph';
import { RecipeChartComponent } from './recipe-chart.component';
import { RecipeListComponent } from './recipe-list.component';

const TABS = [
  { id: 'formulas', label: 'Formulas' },
  { id: 'chart', label: 'Materials diagram' },
] as const;

type TabId = (typeof TABS)[number]['id'];

@Component({
  selector: 'app-recipes-modal',
  imports: [ModalDialogComponent, RecipeChartComponent, RecipeListComponent],
  template: `
    <app-modal-dialog heading="Recipes" size="xl" (dismissed)="ui.recipesModalOpen.set(false)">
      <div
        role="tablist"
        aria-label="Recipe views"
        class="mb-4 flex gap-1 border-b border-slate-800"
      >
        @for (tab of TABS; track tab.id) {
          <button
            #tab
            type="button"
            role="tab"
            [id]="tabId(tab.id)"
            [attr.aria-selected]="selected() === tab.id"
            [attr.aria-controls]="PANEL_ID"
            [tabIndex]="selected() === tab.id ? 0 : -1"
            class="cursor-pointer rounded-t-md px-4 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none"
            [class]="selected() === tab.id ? SELECTED_CLASS : UNSELECTED_CLASS"
            (click)="select(tab.id)"
            (keydown)="onKeydown($event)"
          >
            {{ tab.label }}
          </button>
        }
      </div>

      <div [id]="PANEL_ID" role="tabpanel" [attr.aria-labelledby]="tabId(selected())" tabindex="0">
        @if (selected() === 'formulas') {
          <app-recipe-list [graph]="graph()" />
        } @else {
          <app-recipe-chart [graph]="graph()" />
        }
      </div>
    </app-modal-dialog>
  `,
})
export class RecipesModalComponent {
  protected readonly TABS = TABS;
  protected readonly PANEL_ID = 'recipes-modal-panel';
  protected readonly SELECTED_CLASS = 'border-b-2 border-sky-400 text-sky-200';
  protected readonly UNSELECTED_CLASS = 'text-slate-400 hover:text-slate-200';

  protected readonly ui = inject(UiStateService);
  private readonly engine = inject(SimEngineService);
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tab');

  protected readonly selected = signal<TabId>('formulas');
  protected readonly graph = computed(() => buildRecipeGraph(this.engine.state()));

  protected tabId(tab: TabId): string {
    return `recipes-modal-tab-${tab}`;
  }

  protected select(tab: TabId): void {
    this.selected.set(tab);
  }

  /** Roving arrow keys, per the WAI-ARIA tabs pattern: selection follows focus and wraps. */
  protected onKeydown(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;

    event.preventDefault();
    const current = TABS.findIndex((tab) => tab.id === this.selected());
    const next = (current + step + TABS.length) % TABS.length;
    this.select(TABS[next].id);
    this.tabButtons()[next]?.nativeElement.focus();
  }
}
