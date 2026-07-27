import { MATERIALS } from '@sim/content/materials';
import type { MaterialId } from '@sim/content/materials';
import { RECIPES } from '@sim/content/recipes';
import type { MachineEntity, SourceYield, SinkEntity, ObservableEntity } from '@sim/core/entities';
import { traceObservableChain } from '@sim/core/routing';
import { observableCap } from '@sim/core/observable';
import type { SimState } from '@sim/core/state';

const LINE_WIDTH = 40;

function materialIdentifier(material: MaterialId): string {
  return MATERIALS[material].label.toLowerCase();
}

/** `a`, `b`, `c`, … — one letter per drawn/bought slot, in order. */
function slotLetter(index: number): string {
  return String.fromCharCode(97 + index);
}

function wrapArray(items: string[]): string {
  const oneLine = `[${items.join(', ')}]`;
  if (oneLine.length <= LINE_WIDTH) return oneLine;
  const inner = items.map((item) => `  ${item},`).join('\n');
  return `[\n${inner}\n]`;
}

/** `of`'s values are individual call arguments, not an array — same line-wrap threshold as `from`. */
function wrapCallArgs(fnName: string, items: string[]): string {
  const oneLine = `${fnName}(${items.join(', ')})`;
  if (oneLine.length <= LINE_WIDTH) return oneLine;
  const inner = items.map((item) => `  ${item},`).join('\n');
  return `${fnName}(\n${inner}\n)`;
}

function operatorFor(machine: MachineEntity): string {
  if (machine.kind === 'map') {
    if (!machine.config) return 'map(/* choose a recipe */)';
    const recipe = RECIPES[machine.config.recipeId];
    const fromLabel = materialIdentifier(recipe.from);
    const toLabel = MATERIALS[recipe.to].label;
    return `map(${fromLabel} => new ${toLabel}(${fromLabel}))`;
  }
  if (machine.kind === 'filter') {
    if (!machine.config) return 'filter(/* choose materials to allow */)';
    const allowLabels = machine.config.allow.map((material) => MATERIALS[material].label);
    if (allowLabels.length === 1) return `filter(value => value instanceof ${allowLabels[0]})`;
    return `filter(value => [${allowLabels.join(', ')}].some(T => value instanceof T))`;
  }
  if (!machine.config) return 'take(/* choose a count */)';
  return `take(${machine.config.count})`;
}

function sinkConsumer(sink: SinkEntity): string {
  return sink.sinkType === 'cash' ? 'subscriber.sell(value)' : 'research(value)';
}

/** `from`'s `sequence` is empty until it starts emitting, so naming reads `yields` instead. */
function observableMaterials(observable: ObservableEntity): MaterialId[] {
  return observable.kind === 'from'
    ? observable.yields.map((y) => y.material)
    : observable.sequence;
}

function observableVarBase(materials: MaterialId[]): string {
  const distinct = new Set(materials);
  return distinct.size === 1 ? MATERIALS[materials[0]].label.toLowerCase() : 'ore';
}

function observableSuffix(state: SimState, observable: ObservableEntity): string {
  const observables = Object.values(state.observables);
  const index = observables.findIndex((s) => s.id === observable.id);
  return observables.length > 1 ? `${index + 1}` : '';
}

/** Stable `X$` variable name for an observable, numbered only when more than one observable exists. */
export function observableVarName(state: SimState, observable: ObservableEntity): string {
  return `${observableVarBase(observableMaterials(observable))}${observableSuffix(state, observable)}$`;
}

/** `sub`, numbered only when more than one observable exists — paired 1:1 with {@link observableVarName}. */
export function subVarName(state: SimState, observable: ObservableEntity): string {
  return `sub${observableSuffix(state, observable)}`;
}

function oddsSummary(yields: SourceYield[]): string {
  const total = yields.reduce((sum, y) => sum + y.weight, 0);
  return yields
    .map((y) => `${Math.round((y.weight / total) * 100)}% ${MATERIALS[y.material].label}`)
    .join(', ');
}

/**
 * Every material an observable has produced was resolved by `sourceService` — whichever source, market,
 * or other origin sits under the observable tile, picking each value by odds the player never sees
 * (see `editing.ts`'s placement check for what an observable can sit on). So generated code never
 * invents a material value inline for `of` or `from`; it always looks the observable up first, reads
 * its resolved materials into a local, then reads each slot off *that* — the player bought or
 * drew the slot, they didn't build the lookup themselves, but they can still see it was fetched
 * from somewhere real. `sourceService` and the object it returns are never declared anywhere in
 * the generated code, same idiom as `subscriber.sell(value)` in `sinkConsumer()`.
 *
 * The lookup key is the observable's grid position, not its (material-derived, display-only)
 * variable name — two different physical observables that happen to produce the same material must
 * never resolve to the same key, and a stream's display name/numbering can shift independently
 * of where its observable actually sits.
 */
function observableKey(observable: ObservableEntity): string {
  return `${observable.position.x},${observable.position.y}`;
}

function materialsLookup(observable: ObservableEntity, materialsVar: string): string {
  return `const ${materialsVar} = sourceService.get('${observableKey(observable)}').getMaterials();`;
}

function slotValues(materialsVar: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${materialsVar}.get('${slotLetter(i)}')`);
}

/**
 * The always-current shape of an observable's stream — its emitted items and any operators between it
 * and wherever the chain currently ends — with no `.subscribe()`. Pure function of topology, so
 * it's safe to regenerate on every layout edit without touching the separate activity log.
 */
export function declareObservable(
  state: SimState,
  observable: ObservableEntity,
  varName: string,
): string {
  const { machines } = traceObservableChain(state, observable);
  const pipe = (emission: string): string =>
    machines.length === 0
      ? `const ${varName} = ${emission};`
      : `const ${varName} = ${emission}.pipe(\n${machines.map((machine) => `    ${operatorFor(machine)}`).join(',\n')}\n);`;

  const materialsVar = `${varName.replace('$', '')}Materials`;
  const values = slotValues(materialsVar, observable.sequence.length);
  const emission =
    observable.kind === 'of' ? wrapCallArgs('of', values) : `from(${wrapArray(values)})`;
  const declaration = pipe(emission);
  const statement =
    observable.sequence.length === 0
      ? declaration
      : `${materialsLookup(observable, materialsVar)}\n${declaration}`;

  const showsOdds =
    observable.kind === 'from' &&
    observable.yields.length > 1 &&
    observable.cursor < observableCap(observable);
  return showsOdds
    ? `${statement} // + weighted draws: ${oddsSummary(observable.yields)}`
    : statement;
}

export function subscribeStatement(
  state: SimState,
  observable: ObservableEntity,
  varName: string,
  subName: string,
  first: boolean,
): string {
  const { sink } = traceObservableChain(state, observable);
  const arg = sink ? `value => ${sinkConsumer(sink)}` : '';
  const keyword = first ? 'let ' : '';
  return `${keyword}${subName} = ${varName}.subscribe(${arg});`;
}

export function unsubscribeStatement(subName: string): string {
  return `${subName}.unsubscribe();`;
}

export function declareAllObservables(state: SimState): string {
  const observables = Object.values(state.observables);
  if (observables.length === 0) return '// build an `of` observable onto a source to get started';
  return observables
    .map((observable) => declareObservable(state, observable, observableVarName(state, observable)))
    .join('\n\n');
}
