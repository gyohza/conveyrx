import type { MaterialId } from '../content/materials';
import type { RecipeId } from '../content/recipes';
import type { SellMethodName } from '../content/market';
import type { CreationKind } from '../content/creation-kinds';
import type { Direction, EntityId, GridPos, PacketId } from './types';
import type { Matter } from './packet';
import type { Port } from './port';

export type MachineKind =
  'map' | 'filter' | 'take' | 'takeUntil' | 'switchMap' | 'zip' | 'combineLatest';

export interface SourceYield {
  material: MaterialId;
  weight: number;
}

/**
 * `capacity` is how many packets the ground here can give up over a single subscription, and
 * `extracted` how many of those are gone. Unsubscribing refills it — a source is finite per
 * subscription, not per save, so an `interval` can't mine one forever off a single subscribe.
 */
export interface SourceSpec {
  position: GridPos;
  yields: SourceYield[];
  capacity: number;
  extracted: number;
}

export interface MapConfig {
  recipeId: RecipeId;
}

export interface FilterConfig {
  allow: MaterialId[];
}

export interface TakeConfig {
  count: number;
}

/**
 * Which channel this operator listens to. Held by id rather than by name: names are reused when a
 * Subject is erased and rebuilt, and a listener silently re-pointing at a different channel is
 * exactly the bug that would be impossible to see on the board.
 */
export interface TakeUntilConfig {
  subjectId: EntityId;
}

/** Which sell method the operator calls the market with — the function the player hands `switchMap`. */
export interface SwitchMapConfig {
  method: SellMethodName;
}

/**
 * A sale the market has not answered yet. `packetId` stays alive and un-despawned while it settles,
 * so the packet is visibly parked on the tile rather than vanishing into a buffer — and so a
 * cancellation has something concrete to destroy.
 */
export interface PendingSale {
  packetId: PacketId;
  /** Kept so the settled sale can credit a production gate — proceeds alone have forgotten it. */
  material: MaterialId;
  amount: number;
  ticksRemaining: number;
}

export interface SwitchMapInternal {
  pending: PendingSale | null;
}

export interface TakeInternal {
  passed: number;
  observableWasSubscribed: boolean;
}

/**
 * What a `combineLatest` remembers between emissions: the last material each input delivered, and
 * which input it should serve next. `latest` starts all-`null` and is emptied again on every fresh
 * subscription — a remembered packet surviving an unsubscribe would let one carbon go on making
 * steel forever across runs, which is one exploit past the "nothing is consumed" lesson.
 */
export interface CombineLatestInternal {
  latest: (Matter | null)[];
  nextPort: number;
  wasSubscribed: boolean;
}

interface MachineEntityBase {
  id: EntityId;
  position: GridPos;
  inputs: Port[];
  outputs: Port[];
  internal: unknown;
  pipeDirection?: Direction;
}

/**
 * No `direction` field: a machine's input/output sides are derived from adjacent conveyor
 * topology (see routing.ts's machinePorts), not player-chosen.
 *
 * `config` is `null` until the player explicitly sets it via the adjacent arg picker — a machine
 * is never given a default config on placement, and stays a no-op (blocking its stream) until
 * configured. See handlers/{map,filter,take}.ts.
 */
export interface MapMachineEntity extends MachineEntityBase {
  kind: 'map';
  config: MapConfig | null;
}

export interface FilterMachineEntity extends MachineEntityBase {
  kind: 'filter';
  config: FilterConfig | null;
}

export interface TakeMachineEntity extends Omit<MachineEntityBase, 'internal'> {
  kind: 'take';
  config: TakeConfig | null;
  internal: TakeInternal;
}

/**
 * A join takes its arguments as the streams wired into its sides, not as a recipe picked off a menu,
 * so it is the one shape of machine with nothing to configure. Its ports stay capacity-1 like every
 * other machine's, so a partner that never arrives backs packets up the conveyor rather than growing
 * an unbounded internal buffer — RxJS `zip`'s real footgun made physical instead of invisible.
 */
export interface ZipMachineEntity extends MachineEntityBase {
  kind: 'zip';
}

/**
 * The only operator whose argument is neither a value nor a wired stream: it names a channel, and
 * ends the subscription the moment something publishes to it. Nothing to remember between packets,
 * because the latch it reads lives on the Subject rather than here.
 */
export interface TakeUntilMachineEntity extends MachineEntityBase {
  kind: 'takeUntil';
  config: TakeUntilConfig | null;
}

/**
 * The same two ports as {@link ZipMachineEntity} and the opposite bookkeeping: it consumes nothing,
 * reusing whatever each input delivered last, which is why it needs somewhere to keep those values.
 */
export interface CombineLatestMachineEntity extends Omit<MachineEntityBase, 'internal'> {
  kind: 'combineLatest';
  internal: CombineLatestInternal;
}

export type JoinMachineEntity = ZipMachineEntity | CombineLatestMachineEntity;

/**
 * The first operator whose argument returns a stream of its own rather than a value, and so the
 * first with anything to decide about overlap: a packet arriving while a sale is still in flight
 * cancels that sale outright. What the cancelled packet was worth is simply gone, which is the
 * lesson — `switchMap` is unsafe for work that must not be abandoned halfway.
 */
export interface SwitchMapMachineEntity extends Omit<MachineEntityBase, 'internal'> {
  kind: 'switchMap';
  config: SwitchMapConfig | null;
  internal: SwitchMapInternal;
}

export type MachineEntity =
  | MapMachineEntity
  | FilterMachineEntity
  | TakeMachineEntity
  | TakeUntilMachineEntity
  | SwitchMapMachineEntity
  | JoinMachineEntity;

/**
 * No `direction` field: like machines, an observable's output side is derived from adjacent conveyor
 * topology (see routing.ts's machinePorts), not player-chosen.
 *
 * `slotCosts`, `yields`, and `periodTicks` are each populated for a single `kind`: `slotCosts`
 * (refund basis) only for `of`, `yields` (draw odds) for `from` and `interval`, `periodTicks` only
 * for `interval` — empty or null for the rest.
 *
 * `sequence` records what has actually been emitted, so `interval` deliberately never appends to
 * it: an endless stream would grow the save without bound.
 */
export interface ObservableEntity {
  id: EntityId;
  position: GridPos;
  kind: CreationKind;
  sequence: MaterialId[];
  slotCosts: number[];
  yields: SourceYield[];
  /** Null until the player picks one — an `interval` is placed unconfigured and emits nothing until then. */
  periodTicks: number | null;
  cursor: number;
  ticksSinceLastSpawn: number;
  /**
   * Latched once the stream has nothing left to emit this subscription — its cap is spent or its
   * source is mined out. Cleared on resubscribe, because a cold Observable runs again from scratch.
   */
  completed: boolean;
  /** The Subject this stream's completion publishes to, or null while it is wired to nothing. */
  completesTo: EntityId | null;
  output: Port;
}

/**
 * A named signal channel. It has no ports and touches no belt, because what a Subject carries is
 * information rather than material — and information is the one thing this world lets you copy.
 * Publishers and listeners find it by `name`, the way `destroy$` is found by identity rather than
 * by anything spatial, which is why it never appears in the conveyor topology.
 */
export interface SubjectEntity {
  id: EntityId;
  position: GridPos;
  name: string;
  /**
   * Latched for the rest of the subscription once something publishes to it, and cleared by
   * teardown. Latched rather than momentary because the tick loop steps observables last, so a
   * signal raised on tick T is only there to be read on tick T+1 — see `computeEvalOrder`.
   */
  fired: boolean;
}

export type SinkType = 'cash' | 'research';

export interface SinkEntity {
  id: EntityId;
  position: GridPos;
  sinkType: SinkType;
  input: Port;
}

export interface ConveyorEntity {
  id: EntityId;
  position: GridPos;
  direction: Direction;
  slot: PacketId | null;
}
