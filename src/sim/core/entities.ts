import type { MaterialId } from '../content/materials';
import type { RecipeId } from '../content/recipes';
import type { CreationKind } from '../content/creation-kinds';
import type { Direction, EntityId, GridPos, PacketId } from './types';
import type { Port } from './port';

export type MachineKind = 'map' | 'filter' | 'take' | 'zip';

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
 * The one machine with more than one input port, and the only one with nothing to configure: `zip`
 * takes its arguments as streams wired into its sides, not as a recipe picked off a menu. Its ports
 * stay capacity-1 like every other machine's, so a partner that never arrives backs packets up the
 * conveyor rather than growing an unbounded internal buffer — RxJS `zip`'s real footgun made
 * physical instead of invisible.
 */
export interface ZipMachineEntity extends MachineEntityBase {
  kind: 'zip';
}

export type MachineEntity =
  MapMachineEntity | FilterMachineEntity | TakeMachineEntity | ZipMachineEntity;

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
