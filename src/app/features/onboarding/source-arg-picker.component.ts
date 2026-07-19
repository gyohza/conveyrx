import { Component, computed, effect, inject, signal } from '@angular/core';
import { MATERIALS, materialColorHex } from '@sim/content/materials';
import type { MaterialId } from '@sim/content/materials';
import type { SourceEntity } from '@sim/core/entities';
import { findEntityAt } from '@sim/core/grid';
import type { GridPos } from '@sim/core/types';
import { BuildToolService } from '../../core/services/build-tool.service';
import { GameViewportService } from '../../core/services/game-viewport.service';
import { SimEngineService } from '../../core/services/sim-engine.service';

interface PickerTarget {
  pos: GridPos;
  source: SourceEntity;
  yields: MaterialId[];
}

@Component({
  selector: 'app-source-arg-picker',
  template: `
    @if (target(); as t) {
      <button
        type="button"
        class="pointer-events-auto fixed inset-0 z-40 cursor-default"
        aria-label="Discard and close"
        (click)="cancel()"
      ></button>
      <div
        class="pointer-events-auto fixed z-50 flex max-w-80 flex-wrap items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/95 p-2 shadow-xl"
        role="group"
        aria-label="Pick values for of"
        [style.top.px]="placement().top"
        [style.left.px]="placement().left"
      >
        @for (material of t.yields; track $index) {
          <button
            type="button"
            class="relative flex size-7 cursor-pointer items-center justify-center rounded-full text-[10px] font-bold text-slate-950 ring-2 ring-offset-2 ring-offset-slate-900 transition-shadow"
            [class.ring-sky-400]="isSelected($index)"
            [class.ring-transparent]="!isSelected($index)"
            [style.background-color]="materialColorHex(material)"
            [attr.aria-pressed]="isSelected($index)"
            [attr.aria-label]="MATERIALS[material].label"
            (click)="toggle($index)"
          >
            {{ MATERIALS[material].shortLabel }}
            @if (argNumber($index); as n) {
              <span
                class="absolute -top-1.5 -right-1.5 flex size-3.5 items-center justify-center rounded-full bg-sky-500 text-[8px] font-bold text-sky-950"
                >{{ n }}</span
              >
            }
          </button>
        }
        <!-- Grouped so the save/discard pair always wraps as one unit — the discard button must
             never end up alone on its own row, separated from the checkmark beside it. -->
        <div class="flex shrink-0 items-center gap-1.5" data-testid="picker-actions">
          <span class="mx-0.5 h-6 w-px shrink-0 bg-slate-700" aria-hidden="true"></span>
          <button
            type="button"
            class="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-600 text-emerald-50 hover:bg-emerald-500"
            aria-label="Save values"
            (click)="save()"
          >
            <svg
              viewBox="0 0 24 24"
              class="size-4"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M4 12l5 5L20 6" />
            </svg>
          </button>
          <button
            type="button"
            class="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-red-950/60 text-red-300 hover:bg-red-900/60"
            aria-label="Discard changes"
            (click)="cancel()"
          >
            <svg
              viewBox="0 0 24 24"
              class="size-4"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>
    }
  `,
  host: {
    '(document:keydown.escape)': 'cancel()',
  },
})
export class SourceArgPickerComponent {
  private readonly tools = inject(BuildToolService);
  private readonly engine = inject(SimEngineService);
  private readonly viewport = inject(GameViewportService);
  protected readonly MATERIALS = MATERIALS;
  protected readonly materialColorHex = materialColorHex;

  protected readonly target = computed<PickerTarget | null>(() => {
    const pos = this.tools.selectedCell();
    if (!pos) return null;
    const entity = findEntityAt(this.engine.state(), pos);
    if (!entity || entity.kind !== 'source') return null;
    const source = this.engine.state().sources[entity.id];
    if (source.kind !== 'of') return null;
    const mine = this.engine
      .state()
      .mines.find((m) => m.position.x === pos.x && m.position.y === pos.y);
    if (!mine) return null;
    return { pos, source, yields: mine.sequence };
  });

  /**
   * Args are stored as plain materials with no index, so duplicate yields (e.g. two carbon tiles)
   * are only distinguishable by *which* tile the player clicked — reconstructed here by greedily
   * matching each already-chosen material to the first not-yet-claimed tile of that material.
   */
  private readonly committedIndices = computed<number[]>(() => {
    const t = this.target();
    if (!t) return [];
    const used = new Set<number>();
    const indices: number[] = [];
    for (const material of t.source.sequence) {
      const idx = t.yields.findIndex((m, i) => m === material && !used.has(i));
      if (idx === -1) continue;
      used.add(idx);
      indices.push(idx);
    }
    return indices;
  });

  /**
   * Edits are a local draft, not written to the engine until `save()` — so opening the picker,
   * toggling tiles, then dismissing any way *other* than the checkmark (backdrop click, Escape, the
   * cross) leaves the source's actually-committed args untouched. `null` means "no draft open,"
   * distinct from `[]` ("open, currently zero args picked").
   */
  private readonly draft = signal<number[] | null>(null);
  private draftSessionKey: string | null = null;

  constructor() {
    effect(() => {
      const t = this.target();
      const key = t ? `${t.pos.x},${t.pos.y}` : null;
      if (key === this.draftSessionKey) return;
      this.draftSessionKey = key;
      this.draft.set(t ? this.committedIndices() : null);
    });
  }

  private readonly selectedIndices = computed<number[]>(() => this.draft() ?? []);

  /**
   * To the cell's right, not below it — the "configure-source" coach-mark anchors its own bubble
   * below this same cell, and a shared offset would stack the two on top of each other.
   */
  protected readonly placement = computed(() => {
    const t = this.target();
    const rect = t ? this.viewport.gridCellRect(t.pos) : null;
    return rect ? { top: rect.top, left: rect.right + 4 } : { top: 0, left: 0 };
  });

  protected isSelected(index: number): boolean {
    return this.selectedIndices().includes(index);
  }

  protected argNumber(index: number): number | null {
    const position = this.selectedIndices().indexOf(index);
    return position === -1 ? null : position + 1;
  }

  protected toggle(index: number): void {
    const current = this.draft() ?? [];
    const next = current.includes(index) ? current.filter((i) => i !== index) : [...current, index];
    this.draft.set(next);
  }

  protected save(): void {
    const t = this.target();
    if (t) {
      this.engine.reconfigureSource(
        t.pos,
        (this.draft() ?? []).map((i) => t.yields[i]),
      );
    }
    this.tools.selectCell(null);
  }

  protected cancel(): void {
    this.tools.selectCell(null);
  }
}
