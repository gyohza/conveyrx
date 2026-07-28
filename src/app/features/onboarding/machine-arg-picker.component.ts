import { Component, computed, inject } from '@angular/core';
import { takeCost } from '@sim/content/economy';
import { MACHINE_DEFS } from '@sim/content/machine-defs';
import { MATERIALS } from '@sim/content/materials';
import type { MaterialId } from '@sim/content/materials';
import { JOIN_RECIPES, RECIPES } from '@sim/content/recipes';
import type { JoinRecipeId, RecipeId } from '@sim/content/recipes';
import { machineCost } from '@sim/core/editing';
import type { MachineEntity } from '@sim/core/entities';
import { findEntityAt } from '@sim/core/grid';
import type { GridPos } from '@sim/core/types';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { GameViewportService } from '@app/core/services/game-viewport.service';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';
import { MaterialIconComponent } from '@app/shared/material-icon.component';
import { CHIP_BASE } from './arg-picker-chip';

interface PickerTarget {
  pos: GridPos;
  machine: MachineEntity;
}

@Component({
  selector: 'app-machine-arg-picker',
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
        [attr.aria-label]="MACHINE_DEFS[t.machine.kind].label + ' arguments'"
        [style.top.px]="placement().top"
        [style.left.px]="placement().left"
      >
        @if (t.machine.kind === 'map') {
          @for (id of MACHINE_DEFS.map.availableRecipes; track id) {
            <button
              type="button"
              [class]="CHIP_BASE"
              [class.border-emerald-500]="isSelectedRecipe(t.machine, id)"
              [class.bg-emerald-950]="isSelectedRecipe(t.machine, id)"
              [class.text-emerald-300]="isSelectedRecipe(t.machine, id)"
              [class.border-slate-700]="!isSelectedRecipe(t.machine, id)"
              [class.text-slate-300]="!isSelectedRecipe(t.machine, id)"
              [attr.aria-pressed]="isSelectedRecipe(t.machine, id)"
              [disabled]="!canAfford(recipeCostDelta(t.machine, id))"
              (click)="pickRecipe(t.pos, id)"
            >
              <span class="inline-flex items-center gap-1 align-middle">
                <app-material-icon [material]="RECIPES[id].from" [size]="16" />
                →
                <app-material-icon [material]="RECIPES[id].to" [size]="16" />
              </span>
              (Ƶ{{ RECIPES[id].cost }})
            </button>
          }
        }
        @if (t.machine.kind === 'filter') {
          @for (material of MACHINE_DEFS.filter.filterableMaterials; track material) {
            <button
              type="button"
              [class]="CHIP_BASE"
              [class.border-emerald-500]="isAllowed(t.machine, material)"
              [class.bg-emerald-950]="isAllowed(t.machine, material)"
              [class.text-emerald-300]="isAllowed(t.machine, material)"
              [class.border-slate-700]="!isAllowed(t.machine, material)"
              [class.text-slate-300]="!isAllowed(t.machine, material)"
              [attr.aria-pressed]="isAllowed(t.machine, material)"
              (click)="toggleMaterial(t.pos, t.machine, material)"
            >
              <app-material-icon [material]="material" [size]="16" />
              {{ MATERIALS[material].label }}
              {{ isAllowed(t.machine, material) ? '· pass' : '· block' }}
            </button>
          }
        }
        @if (t.machine.kind === 'zip') {
          @for (id of MACHINE_DEFS.zip.availableJoinRecipes; track id) {
            <button
              type="button"
              [class]="CHIP_BASE"
              [class.border-emerald-500]="isSelectedJoin(t.machine, id)"
              [class.bg-emerald-950]="isSelectedJoin(t.machine, id)"
              [class.text-emerald-300]="isSelectedJoin(t.machine, id)"
              [class.border-slate-700]="!isSelectedJoin(t.machine, id)"
              [class.text-slate-300]="!isSelectedJoin(t.machine, id)"
              [attr.aria-pressed]="isSelectedJoin(t.machine, id)"
              [disabled]="!canAfford(joinCostDelta(t.machine, id))"
              (click)="pickJoinRecipe(t.pos, id)"
            >
              <span class="inline-flex items-center gap-1 align-middle">
                <app-material-icon [material]="JOIN_RECIPES[id].from[0]" [size]="16" />
                +
                <app-material-icon [material]="JOIN_RECIPES[id].from[1]" [size]="16" />
                →
                <app-material-icon [material]="JOIN_RECIPES[id].to" [size]="16" />
              </span>
              (Ƶ{{ JOIN_RECIPES[id].cost }})
            </button>
          }
        }
        @if (t.machine.kind === 'take') {
          @for (n of MACHINE_DEFS.take.availableCounts; track n) {
            <button
              type="button"
              [class]="CHIP_BASE"
              [class.border-emerald-500]="isSelectedCount(t.machine, n)"
              [class.bg-emerald-950]="isSelectedCount(t.machine, n)"
              [class.text-emerald-300]="isSelectedCount(t.machine, n)"
              [class.border-slate-700]="!isSelectedCount(t.machine, n)"
              [class.text-slate-300]="!isSelectedCount(t.machine, n)"
              [attr.aria-pressed]="isSelectedCount(t.machine, n)"
              [disabled]="!canAfford(countCostDelta(t.machine, n))"
              (click)="pickCount(t.pos, n)"
            >
              {{ n }} (Ƶ{{ takeCost(n) }})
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
export class MachineArgPickerComponent {
  private readonly tools = inject(BuildToolService);
  private readonly engine = inject(SimEngineService);
  private readonly viewport = inject(GameViewportService);
  private readonly onboarding = inject(OnboardingService);
  protected readonly MACHINE_DEFS = MACHINE_DEFS;
  protected readonly MATERIALS = MATERIALS;
  protected readonly RECIPES = RECIPES;
  protected readonly JOIN_RECIPES = JOIN_RECIPES;
  protected readonly takeCost = takeCost;
  protected readonly CHIP_BASE = CHIP_BASE;

  /** A blocking onboarding splash takes precedence over this popover — see `isBlockingSplashActive`. */
  protected readonly target = computed<PickerTarget | null>(() => {
    if (this.onboarding.isBlockingSplashActive()) return null;
    const pos = this.tools.selectedCell();
    if (!pos) return null;
    const entity = findEntityAt(this.engine.state(), pos);
    if (!entity || entity.kind !== 'machine') return null;
    return { pos, machine: this.engine.state().machines[entity.id] };
  });

  /** To the cell's right, matching the `of` observable arg picker's placement. */
  protected readonly placement = computed(() => {
    const t = this.target();
    const rect = t ? this.viewport.gridCellRect(t.pos) : null;
    return rect ? { top: rect.top, left: rect.right + 4 } : { top: 0, left: 0 };
  });

  protected isSelectedRecipe(machine: MachineEntity, id: RecipeId): boolean {
    return machine.kind === 'map' && machine.config?.recipeId === id;
  }

  protected isAllowed(machine: MachineEntity, material: MaterialId): boolean {
    return machine.kind === 'filter' && (machine.config?.allow.includes(material) ?? false);
  }

  protected isSelectedJoin(machine: MachineEntity, id: JoinRecipeId): boolean {
    return machine.kind === 'zip' && machine.config?.recipeId === id;
  }

  protected joinCostDelta(machine: MachineEntity, id: JoinRecipeId): number {
    return JOIN_RECIPES[id].cost - machineCost(machine);
  }

  protected pickJoinRecipe(pos: GridPos, recipeId: JoinRecipeId): void {
    this.engine.reconfigureMachine(pos, { kind: 'zip', recipeId });
  }

  protected isSelectedCount(machine: MachineEntity, count: number): boolean {
    return machine.kind === 'take' && machine.config?.count === count;
  }

  protected recipeCostDelta(machine: MachineEntity, id: RecipeId): number {
    return RECIPES[id].cost - machineCost(machine);
  }

  protected countCostDelta(machine: MachineEntity, count: number): number {
    return takeCost(count) - machineCost(machine);
  }

  protected canAfford(costDelta: number): boolean {
    return costDelta <= 0 || this.engine.state().economy.cash >= costDelta;
  }

  protected pickRecipe(pos: GridPos, recipeId: RecipeId): void {
    this.engine.reconfigureMachine(pos, { kind: 'map', recipeId });
  }

  protected toggleMaterial(pos: GridPos, machine: MachineEntity, material: MaterialId): void {
    if (machine.kind !== 'filter') return;
    const current = machine.config?.allow ?? [];
    const allow = current.includes(material)
      ? current.filter((m) => m !== material)
      : [...current, material];
    this.engine.reconfigureMachine(pos, { kind: 'filter', allow });
  }

  protected pickCount(pos: GridPos, count: number): void {
    this.engine.reconfigureMachine(pos, { kind: 'take', count });
  }

  protected close(): void {
    this.tools.selectCell(null);
  }
}
