import { MATERIALS } from '@sim/content/materials';
import type { MaterialId } from '@sim/content/materials';
import { JOIN_RECIPES, RECIPES } from '@sim/content/recipes';
import type {
  MachineEntity,
  SourceYield,
  SinkEntity,
  ObservableEntity,
  ZipMachineEntity,
} from '@sim/core/entities';
import { observableAtInput, traceObservableChain } from '@sim/core/routing';
import { observableCap } from '@sim/core/observable';
import { periodMs } from '@sim/content/creation-kinds';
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

/**
 * A join reads as `zipWith` rather than the standalone `zip(a$, b$)` for one reason: on the board it
 * is a tile sitting on a belt, exactly like `map` and `filter`, and `zipWith` is the form that keeps
 * it inside the same `.pipe()`. The stream on the join's other input is named, not inlined — it is a
 * real observable declared above, and `zipWith` subscribes to it internally, which is why nothing
 * ever calls `.subscribe()` on it directly.
 */
function joinOperators(state: SimState, machine: MachineEntity): string[] {
  if (machine.kind !== 'zip') return [];
  const partner = observableAtInput(state, machine, 1);
  const partnerVar = partner ? observableVarName(state, partner) : '/* connect a second stream */';
  if (!machine.config) return [`zipWith(${partnerVar})`, 'map(/* choose a recipe */)'];

  const recipe = JOIN_RECIPES[machine.config.recipeId];
  const [left, right] = recipe.from.map(materialIdentifier);
  const product = MATERIALS[recipe.to].label;
  return [
    `zipWith(${partnerVar})`,
    `map(([${left}, ${right}]) => new ${product}(${left}, ${right}))`,
  ];
}

function operatorsFor(state: SimState, machine: MachineEntity): string[] {
  return machine.kind === 'zip' ? joinOperators(state, machine) : [operatorFor(machine)];
}

function operatorFor(machine: Exclude<MachineEntity, ZipMachineEntity>): string {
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

/** No kind settles on its materials before it emits them, so naming always reads `yields`. */
function observableMaterials(observable: ObservableEntity): MaterialId[] {
  return observable.yields.map((y) => y.material);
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

/** `of` names one value per slot the player bought, whether or not it has been drawn yet; `from` can
 * only name the ones it has actually drawn so far. */
function slotCount(observable: ObservableEntity): number {
  return observable.kind === 'of' ? observable.slotCosts.length : observable.sequence.length;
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
  const materialsVar = `${varName.replace('$', '')}Materials`;
  const operators = [
    ...leadingOperators(observable, materialsVar),
    ...machines.flatMap((machine) => operatorsFor(state, machine)),
  ];
  const pipe = (emission: string): string =>
    operators.length === 0
      ? `const ${varName} = ${emission};`
      : `const ${varName} = ${emission}.pipe(\n${operators.map((operator) => `    ${operator}`).join(',\n')}\n);`;

  const values = slotValues(materialsVar, slotCount(observable));
  const declaration = pipe(emissionFor(observable, values));
  const statement = needsMaterialsLookup(observable)
    ? `${materialsLookup(observable, materialsVar)}\n${declaration}`
    : declaration;

  const showsOdds = observable.yields.length > 1 && observable.cursor < observableCap(observable);
  return showsOdds
    ? `${statement} // + weighted draws: ${oddsSummary(observable.yields)}`
    : statement;
}

function emissionFor(observable: ObservableEntity, values: string[]): string {
  if (observable.kind === 'of') return wrapCallArgs('of', values);
  if (observable.kind === 'from') return `from(${wrapArray(values)})`;
  const period = observable.periodTicks;
  return `interval(${period === null ? '/* choose a period */' : periodMs(period)})`;
}

/**
 * `interval` emits an ascending index rather than a value, so the source draw it stands for has to
 * be spelled out as a `map` of its own before any operator the player actually placed — every other
 * creation kind gets its materials straight out of the emission itself.
 */
function leadingOperators(observable: ObservableEntity, materialsVar: string): string[] {
  if (observable.kind !== 'interval' || observable.periodTicks === null) return [];
  return [`map(i => ${materialsVar}.get(i))`];
}

function needsMaterialsLookup(observable: ObservableEntity): boolean {
  return observable.kind === 'interval'
    ? observable.periodTicks !== null
    : slotCount(observable) > 0;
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

/**
 * True for a stream that ends by being folded into a join rather than by reaching a subscriber.
 * `zipWith` subscribes it internally, so it is declared but never subscribed to in its own right —
 * and it has to be declared *before* the stream that names it.
 */
export function feedsAnotherStream(state: SimState, observable: ObservableEntity): boolean {
  return traceObservableChain(state, observable).joinedAt !== null;
}

export function declareAllObservables(state: SimState): string {
  const observables = Object.values(state.observables);
  if (observables.length === 0) return '// build an `of` observable onto a source to get started';
  const joinedFirst = [
    ...observables.filter((observable) => feedsAnotherStream(state, observable)),
    ...observables.filter((observable) => !feedsAnotherStream(state, observable)),
  ];
  return joinedFirst
    .map((observable) => declareObservable(state, observable, observableVarName(state, observable)))
    .join('\n\n');
}
