import type { MaterialId } from '../content/materials';
import type { RecipeId } from '../content/recipes';
import type { CreationKind } from '../content/creation-kinds';
import type { Direction, EntityId, GridPos, PacketId } from './types';
import type { PacketMaterial } from './packet';
import type { Port } from './port';

export type MachineKind =
  'map' | 'filter' | 'take' | 'zip' | 'combineLatest' | 'debounceTime' | 'throttleTime';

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
  latest: (PacketMaterial | null)[];
  nextPort: number;
  wasSubscribed: boolean;
}

export interface DebounceTimeConfig {
  /** Ticks of silence required before the held packet is released. */
  ticks: number;
}

/**
 * The packet being held back, and how long the stream has been quiet since it landed. Counted per
 * machine rather than stamped on the packet: the window starts when the packet reaches this tile,
 * so a long belt upstream must not eat into it.
 */
export interface DebounceTimeInternal {
  pending: PacketId | null;
  quietTicks: number;
}

export interface ThrottleTimeConfig {
  /** Ticks for which arrivals are dropped after one has been let through. */
  ticks: number;
}

/**
 * How much of the window is left to suppress, and whether the last step saw a live subscription.
 * A run that resumed mid-suppression would eat its own first packets, so a fresh subscribe reopens
 * the window — the same reset {@link CombineLatestInternal} needs, for the same reason.
 */
export interface ThrottleTimeInternal {
  suppressedFor: number;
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
 * The same two ports as {@link ZipMachineEntity} and the opposite bookkeeping: it consumes nothing,
 * reusing whatever each input delivered last, which is why it needs somewhere to keep those values.
 */
export interface CombineLatestMachineEntity extends Omit<MachineEntityBase, 'internal'> {
  kind: 'combineLatest';
  internal: CombineLatestInternal;
}

export type JoinMachineEntity = ZipMachineEntity | CombineLatestMachineEntity;

/**
 * The one operator that parks a packet outside its ports, which is why erasing the tile and tearing
 * the subscription down both have to go through {@link releaseMachinePackets} rather than sweeping
 * ports alone.
 */
export interface DebounceTimeMachineEntity extends Omit<MachineEntityBase, 'internal'> {
  kind: 'debounceTime';
  config: DebounceTimeConfig | null;
  internal: DebounceTimeInternal;
}

/** `debounceTime` inverted: it spends nothing waiting, so it parks no packet and has only a counter. */
export interface ThrottleTimeMachineEntity extends Omit<MachineEntityBase, 'internal'> {
  kind: 'throttleTime';
  config: ThrottleTimeConfig | null;
  internal: ThrottleTimeInternal;
}

export type MachineEntity =
  | MapMachineEntity
  | FilterMachineEntity
  | TakeMachineEntity
  | JoinMachineEntity
  | DebounceTimeMachineEntity
  | ThrottleTimeMachineEntity;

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
  output: Port;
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
