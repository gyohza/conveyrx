import { Component, computed, inject } from '@angular/core';
import { MACHINE_DEFS } from '@sim/content/machine-defs';
import { MATERIALS, materialColorHex } from '@sim/content/materials';
import type { MachineEntity, MineSpec } from '@sim/core/entities';
import { findEntityAt } from '@sim/core/grid';
import { BuildToolService } from '@app/core/services/build-tool.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import { SimEngineService } from '@app/core/services/sim-engine.service';

@Component({
  selector: 'app-status-strip',
  template: `
    <div
      class="flex min-h-9 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-800 bg-slate-900 px-4 py-1.5 text-xs text-slate-400"
    >
      @if (selectedMachine(); as machine) {
        <span class="font-semibold text-sky-300">{{ MACHINE_DEFS[machine.kind].label }}</span>
        <span>{{ MACHINE_DEFS[machine.kind].description }}</span>
        @if (!machine.config) {
          <span class="font-semibold text-amber-400"
            >configure it on the map to start the flow</span
          >
        }
      } @else if (hoveredMine(); as mine) {
        <span
          class="font-semibold"
          [class.text-teal-300]="!hasByproduct(mine)"
          [class.text-purple-300]="hasByproduct(mine)"
        >
          Mine
        </span>
        <span>{{ summary(mine) }}</span>
        <span class="flex gap-1">
          @for (yield of mine.yields; track yield.material) {
            <span
              class="flex shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[9px] font-bold text-slate-950"
              [style.background-color]="materialColorHex(yield.material)"
            >
              {{ MATERIALS[yield.material].shortLabel }}
            </span>
          }
        </span>
      } @else {
        <span>Hover a mine to preview its yield, or select a built operator to configure it</span>
      }
    </div>
  `,
})
export class StatusStripComponent {
  private readonly ui = inject(UiStateService);
  private readonly engine = inject(SimEngineService);
  private readonly tools = inject(BuildToolService);
  protected readonly materialColorHex = materialColorHex;
  protected readonly MATERIALS = MATERIALS;
  protected readonly MACHINE_DEFS = MACHINE_DEFS;

  protected readonly selectedMachine = computed<MachineEntity | null>(() => {
    const pos = this.tools.selectedCell();
    if (!pos) return null;
    const entity = findEntityAt(this.engine.state(), pos);
    if (!entity || entity.kind !== 'machine') return null;
    return this.engine.state().machines[entity.id];
  });

  protected readonly hoveredMine = computed(() => {
    const pos = this.ui.hoveredPos();
    if (!pos) return null;
    return (
      this.engine
        .state()
        .mines.find((mine) => mine.position.x === pos.x && mine.position.y === pos.y) ?? null
    );
  });

  protected hasByproduct(mine: MineSpec): boolean {
    return mine.yields.length > 1;
  }

  protected summary(mine: MineSpec): string {
    const total = mine.yields.reduce((sum, y) => sum + y.weight, 0);
    return mine.yields
      .map((y) =>
        this.hasByproduct(mine)
          ? `${Math.round((y.weight / total) * 100)}% ${MATERIALS[y.material].label}`
          : MATERIALS[y.material].label,
      )
      .join(', ');
  }
}
