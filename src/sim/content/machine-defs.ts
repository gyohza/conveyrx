import type {
  DebounceTimeMachineEntity,
  JoinMachineEntity,
  MachineEntity,
  MachineKind,
  ThrottleTimeMachineEntity,
} from '../core/entities';
import {
  COMBINE_LATEST_COST,
  DEBOUNCE_TIME_COST,
  FILTER_COST,
  THROTTLE_TIME_COST,
  ZIP_COST,
} from './economy';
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
  /** Quiet-window lengths, in ticks, a time-windowed operator can be configured with. */
  availableTicks?: number[];
  /** Defaults to 1 — see {@link machineInputCount}. */
  inputs?: number;
  /**
   * Both rows of tile text, spelled out rather than derived — for an operator with no arguments to
   * put on the second row, which spends it on a hint instead. Only `zip` needs this.
   */
  tileRows?: readonly [string, string];
  /**
   * Where the name breaks when it is too long for one legible row of a 48px tile. The tail keeps the
   * parens, so the argument rides inside them and the two rows still read as one exact call —
   * `debounce` / `Time(600)`. Abbreviating is not an option: an RxJS name is borrowed, not coined,
   * and has to be spelled the way RxJS spells it.
   */
  nameSplit?: readonly [head: string, tail: string];
}

export const MACHINE_DEFS: Record<MachineKind, MachineDef> = {
  map: {
    kind: 'map',
    label: 'map()',
    description: 'transforms packets in a stream',
    expandedDescription:
      "Applies a function to every packet as it passes through, producing a new one from each using the machine's chosen recipe. Some recipes take a lone packet, others destructure the tuple a zip() packed. The observable stream is untouched — map always produces a new one.",
    docsUrl: 'https://rxjs.dev/api/index/function/map',
    availableRecipes: ['makeGlass', 'makeSilicon', 'makeSteel'],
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
  zip: {
    kind: 'zip',
    label: 'zip()',
    cost: ZIP_COST,
    description: 'packs two streams into pairs',
    expandedDescription:
      'Waits until both of its inputs have a packet, then emits the two of them as one tuple and consumes both. Its arguments are the streams wired into its sides, so there is nothing to configure — and it transforms nothing: a tuple is a pair of materials, not a product, so put a map() behind it to turn the pair into something a Subscriber can sell.',
    docsUrl: 'https://rxjs.dev/api/index/function/zip',
    inputs: 2,
    tileRows: ['zip()', 'pairs'],
  },
  combineLatest: {
    kind: 'combineLatest',
    label: 'combineLatest()',
    cost: COMBINE_LATEST_COST,
    description: 'pairs each packet with the last of the other',
    expandedDescription:
      'Emits every time either input delivers a packet, pairing it with whatever the other input delivered last — and consuming nothing, so the same remembered packet pairs again and again. That makes it the wrong tool for a recipe: one carbon arriving once turns every iron after it into steel, out of nothing. Its honest use is an input that should not be spent.',
    docsUrl: 'https://rxjs.dev/api/index/function/combineLatest',
    inputs: 2,
    nameSplit: ['combine', 'Latest'],
  },
  debounceTime: {
    kind: 'debounceTime',
    label: 'debounceTime()',
    cost: DEBOUNCE_TIME_COST,
    description: 'emits only after the stream goes quiet',
    expandedDescription:
      'Holds each packet back and waits. Every new arrival replaces the one it was holding and restarts the wait, so only the last packet of a burst ever gets out — everything before it is dropped. A stream that never pauses never gives it the silence it is waiting for, and nothing comes out at all.',
    docsUrl: 'https://rxjs.dev/api/index/function/debounceTime',
    availableTicks: [2, 4, 6, 8, 12],
    nameSplit: ['debounce', 'Time'],
  },
  throttleTime: {
    kind: 'throttleTime',
    label: 'throttleTime()',
    cost: THROTTLE_TIME_COST,
    description: 'lets one packet through, then shuts for a while',
    expandedDescription:
      'Passes the packet that arrives when it is open, then closes for the configured window and drops everything that arrives behind it. The opposite edge to debounceTime(): that one waits for a pause and emits the last of a burst, this one emits the first and ignores the rest. A stream that never pauses still pays out here — one packet per window, forever.',
    docsUrl: 'https://rxjs.dev/api/index/function/throttleTime',
    availableTicks: [2, 4, 6, 8, 12],
    nameSplit: ['throttle', 'Time'],
  },
};

/**
 * How many input ports a machine of this kind gets. Every port is capacity-1 regardless, so this is
 * only ever about how many distinct streams may feed the tile — see {@link ZipMachineEntity}.
 */
export function machineInputCount(kind: MachineKind): number {
  return MACHINE_DEFS[kind].inputs ?? 1;
}

/**
 * A join's arguments are the streams wired into its sides, so it is the one shape of operator with
 * nothing to pick off a menu: no arg picker, no "set args" prompt, and it reads as configured from
 * the moment it is placed. Kept as one predicate so the toolbar, renderer, status strip, arg picker
 * and codegen can never disagree about which kinds those are.
 */
export function isJoinKind(kind: MachineKind): boolean {
  return machineInputCount(kind) > 1;
}

export function isJoinMachine(machine: MachineEntity): machine is JoinMachineEntity {
  return isJoinKind(machine.kind);
}

/** An operator configured by a span of ticks rather than by a recipe, a material or a count. */
export type WindowedMachineEntity = DebounceTimeMachineEntity | ThrottleTimeMachineEntity;

/**
 * Derived from the def offering tick windows, not hand-listed, for the same reason as
 * {@link isJoinKind}: the arg picker, the tile label and the codegen all have to agree on which
 * kinds take a window, and a hand-kept list is what lets them drift.
 */
export function isWindowedKind(kind: MachineKind): boolean {
  return MACHINE_DEFS[kind].availableTicks !== undefined;
}

export function isWindowedMachine(machine: MachineEntity): machine is WindowedMachineEntity {
  return isWindowedKind(machine.kind);
}
