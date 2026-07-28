import type { MaterialId } from '../content/materials';
import type { RecipeId } from '../content/recipes';
import type { CreationKind } from '../content/creation-kinds';
import type { Direction, EntityId, GridPos, PacketId } from './types';
import type { Port } from './port';

export type MachineKind = 'map' | 'filter' | 'take';

export interface SourceYield {
  material: MaterialId;
  weight: number;
}

export interface SourceSpec {
  position: GridPos;
  yields: SourceYield[];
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

export type MachineEntity = MapMachineEntity | FilterMachineEntity | TakeMachineEntity;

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
