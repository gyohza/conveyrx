import type { MachineKind } from '../core/entities';
import { FILTER_COST } from './economy';
import { MATERIALS } from './materials';
import type { MaterialId } from './materials';
import type { RecipeId } from './recipes';

export interface MachineDef {
  kind: MachineKind;
  label: string;
  /** Absent when price instead depends on the instance's own config — see {@link RecipeDef.cost} for map, {@link takeCost} for take. */
  cost?: number;
  description: string;
  expandedDescription: string;
  docsUrl: string;
  availableRecipes?: RecipeId[];
  filterableMaterials?: MaterialId[];
  availableCounts?: number[];
}

export const MACHINE_DEFS: Record<MachineKind, MachineDef> = {
  map: {
    kind: 'map',
    label: 'map()',
    description: 'transforms packets in a stream',
    expandedDescription:
      "Applies a function to every packet as it passes through, producing a new one from each using the machine's chosen recipe. The observable stream is untouched — map always produces a new one.",
    docsUrl: 'https://rxjs.dev/api/index/function/map',
    availableRecipes: ['makeGlass', 'makeSilicon'],
  },
  filter: {
    kind: 'filter',
    label: 'filter()',
    cost: FILTER_COST,
    description: 'only lets certain packets through',
    expandedDescription:
      'Tests every packet against a predicate, passing through only the ones that satisfy it. Anything that fails the test is dropped entirely, not delayed or rerouted.',
    docsUrl: 'https://rxjs.dev/api/index/function/filter',
    filterableMaterials: Object.keys(MATERIALS) as MaterialId[],
  },
  take: {
    kind: 'take',
    label: 'take()',
    description: 'unsubscribes after N packets',
    expandedDescription:
      'Takes only the first N packets from the stream, then completes and unsubscribes automatically — the subscription cleans itself up, no manual .unsubscribe() needed.',
    docsUrl: 'https://rxjs.dev/api/index/function/take',
    availableCounts: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  },
};
