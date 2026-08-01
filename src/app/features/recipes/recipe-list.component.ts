import { Component, computed, input } from '@angular/core';
import { MACHINE_DEFS } from '@sim/content/machine-defs';
import { MATERIALS } from '@sim/content/materials';
import type { Availability, MaterialNode, RecipeGraph } from '@sim/content/recipe-graph';

interface Chip {
  label: string;
  colorHex: string;
  sellPrice: number;
}

interface MaterialCard extends Chip {
  id: string;
  source?: string;
  availability: Availability;
  note?: string;
}

interface RecipeCard {
  id: string;
  inputs: Chip[];
  output: Chip;
  operator?: string;
  operatorDescription?: string;
  cost?: number;
  margin: number;
  sentence: string;
  availability: Availability;
  note?: string;
}

const BLOCKED_CLASS = 'border-slate-800 bg-slate-900/40 opacity-60';
const OPEN_CLASS = 'border-slate-700 bg-slate-800/50';
const STATUS_GLYPH: Record<Availability, string> = {
  available: '',
  locked: '🔒',
  planned: '⋯',
};

/**
 * Recipe cards, one per conversion. Deliberately not laid out by the graph engine: a recipe is
 * always inputs → operator → output, so a fixed three-slot template can never cross a line and
 * reads far better than a two-column chart would.
 */
@Component({
  selector: 'app-recipe-list',
  template: `
    <section class="mb-8">
      <h3 class="mb-1 text-sm font-bold tracking-wide text-slate-300 uppercase">Raw materials</h3>
      <p class="mb-3 text-sm text-slate-500">
        What the terrain gives you. Sell them as they are, or feed them into a recipe below.
      </p>
      <ul class="flex flex-wrap gap-2">
        @for (material of rawMaterials(); track material.id) {
          <li
            [attr.data-material]="material.id"
            [attr.data-availability]="material.availability"
            class="flex items-center gap-2 rounded-lg border px-3 py-2"
            [class]="material.availability === 'available' ? OPEN_CLASS : BLOCKED_CLASS"
          >
            <span
              aria-hidden="true"
              class="size-3 shrink-0 rounded-full"
              [style.background-color]="material.colorHex"
            ></span>
            <span class="text-sm font-semibold text-slate-100">{{ material.label }}</span>
            @if (material.source) {
              <span class="text-xs text-slate-400">from {{ material.source }}</span>
            }
            <span class="font-mono text-xs text-emerald-300">Ƶ{{ material.sellPrice }}</span>
            @if (material.note) {
              <span class="text-xs text-amber-300/80"
                >{{ STATUS_GLYPH[material.availability] }} {{ material.note }}</span
              >
            }
          </li>
        }
      </ul>
    </section>

    <section>
      <h3 class="mb-1 text-sm font-bold tracking-wide text-slate-300 uppercase">Recipes</h3>
      <p class="mb-3 text-sm text-slate-500">
        Each one needs its operator placed on the grid and configured with that recipe.
      </p>
      <ul class="grid gap-3 sm:grid-cols-2">
        @for (recipe of recipes(); track recipe.id) {
          <li
            [attr.data-recipe]="recipe.id"
            [attr.data-availability]="recipe.availability"
            class="rounded-xl border p-4"
            [class]="recipe.availability === 'available' ? OPEN_CLASS : BLOCKED_CLASS"
          >
            <p data-testid="formula" aria-hidden="true" class="flex flex-wrap items-center gap-2">
              @for (input of recipe.inputs; track input.label; let last = $last) {
                <span
                  class="rounded-md border px-2 py-1 text-sm font-semibold text-slate-100"
                  [style.border-color]="input.colorHex"
                  >{{ input.label }}</span
                >
                @if (!last) {
                  <span class="text-slate-500">+</span>
                }
              }
              <span class="text-sky-400">→</span>
              <span
                class="rounded-full border border-sky-500/60 bg-sky-950/60 px-3 py-1 font-mono text-sm text-sky-200"
                >{{ recipe.operator ?? 'no operator yet' }}</span
              >
              <span class="text-sky-400">→</span>
              <span
                class="rounded-md border px-2 py-1 text-sm font-semibold text-slate-100"
                [style.border-color]="recipe.output.colorHex"
                >{{ recipe.output.label }}</span
              >
            </p>
            <p data-testid="formula-text" class="sr-only">{{ recipe.sentence }}</p>

            <dl class="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt class="text-slate-500">Operator</dt>
                <dd class="font-mono text-slate-300">
                  {{ recipe.cost === undefined ? '—' : 'Ƶ' + recipe.cost }}
                </dd>
              </div>
              <div>
                <dt class="text-slate-500">Sells for</dt>
                <dd class="font-mono text-emerald-300">Ƶ{{ recipe.output.sellPrice }}</dd>
              </div>
              <div>
                <dt class="text-slate-500">Gain per packet</dt>
                <dd
                  class="font-mono"
                  [class]="recipe.margin >= 0 ? 'text-emerald-300' : 'text-red-300'"
                >
                  {{ recipe.margin >= 0 ? '+' : '' }}Ƶ{{ recipe.margin }}
                </dd>
              </div>
            </dl>

            @if (recipe.operatorDescription) {
              <p class="mt-2 text-xs text-slate-500">{{ recipe.operatorDescription }}</p>
            }

            @if (recipe.note) {
              <p class="mt-2 text-xs font-semibold text-amber-300/90">
                {{ STATUS_GLYPH[recipe.availability] }} {{ recipe.note }}
              </p>
            }
          </li>
        }
      </ul>
    </section>
  `,
})
export class RecipeListComponent {
  readonly graph = input.required<RecipeGraph>();

  protected readonly OPEN_CLASS = OPEN_CLASS;
  protected readonly BLOCKED_CLASS = BLOCKED_CLASS;
  protected readonly STATUS_GLYPH = STATUS_GLYPH;

  private readonly produced = computed(
    () => new Set(this.graph().edges.map((edge) => edge.output)),
  );

  private readonly sourceOf = computed(
    () =>
      new Map(
        this.graph().sources.flatMap((source) =>
          source.yields.map((material) => [material.material, source.label] as const),
        ),
      ),
  );

  protected readonly rawMaterials = computed<MaterialCard[]>(() =>
    this.graph()
      .nodes.filter((node) => !this.produced().has(node.id))
      .map((node) => ({
        ...this.chip(node.id),
        id: node.id,
        source: this.sourceOf().get(node.id),
        availability: node.availability,
        note: node.reason,
      })),
  );

  protected readonly recipes = computed<RecipeCard[]>(() =>
    this.graph().edges.map((edge) => {
      const inputs = edge.inputs.map((id) => this.chip(id));
      const output = this.chip(edge.output);
      const operator = edge.operator ? MACHINE_DEFS[edge.operator] : undefined;
      const inputPrice = inputs.reduce((total, input) => total + input.sellPrice, 0);
      const names = inputs.map((input) => input.label).join(' and ');
      return {
        id: edge.id,
        inputs,
        output,
        operator: operator?.label,
        operatorDescription: operator?.description,
        cost: edge.cost,
        margin: output.sellPrice - inputPrice,
        sentence: operator
          ? `${names} through ${operator.label} makes ${output.label}.`
          : `${names} would make ${output.label}, but no operator can perform it yet.`,
        availability: edge.availability,
        note: edge.reason,
      };
    }),
  );

  private chip(id: MaterialNode['id']): Chip {
    const node = this.graph().nodes.find((candidate) => candidate.id === id);
    return {
      label: MATERIALS[id].label,
      colorHex: node?.colorHex ?? '#94a3b8',
      sellPrice: MATERIALS[id].sellPrice,
    };
  }
}
