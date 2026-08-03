import type {
  ConveyorEntity,
  MachineEntity,
  SourceSpec,
  SinkEntity,
  SubjectEntity,
  ObservableEntity,
} from './entities';
import type { MaterialId } from '../content/materials';
import type { EntityId, GridRect, PacketId } from './types';
import type { Packet } from './packet';
import type { Subscription } from './subscriber';

export interface Economy {
  cash: number;
  research: number;
  peakCash: number;
  /** Count of packets ever sold to a cash sink — distinct from `peakCash`, which only rises once
   * cumulative earnings outpace spending and so can't detect an early individual sale on its own. */
  saleCount: number;
  /** Per-material sale count, regardless of which sink took it — the production-count half of
   * {@link GateCondition}, e.g. "slag sold N times". Absent key means never sold. */
  materialSaleCounts: Partial<Record<MaterialId, number>>;
}

/** Monotonic "has this ever happened" switches — the boolean-flag half of {@link GateCondition}.
 * Grouped separately from one-off entity state since a flag must survive the entity being erased
 * (e.g. `everPlacedFilter` stays true after the filter itself is deleted). */
export interface GateFlags {
  everPlacedFilter: boolean;
  everPlacedTake: boolean;
  everPlacedFrom: boolean;
  everPlacedInterval: boolean;
  everPlacedSubject: boolean;
}

export interface GridSize {
  width: number;
  height: number;
}

/** Sinks-to-observables tick order, so capacity freed by a consumer is visible upstream same-tick. Recomputed on every grid edit (see editing.ts / eval-order.ts). */
export type EvalStep =
  | { kind: 'observable'; id: EntityId }
  | { kind: 'machine'; id: EntityId }
  | { kind: 'sink'; id: EntityId }
  | { kind: 'conveyor'; id: EntityId };

export interface SimState {
  tick: number;
  nextPacketId: PacketId;
  nextEntityId: EntityId;
  grid: GridSize;
  machines: Record<EntityId, MachineEntity>;
  conveyors: Record<EntityId, ConveyorEntity>;
  observables: Record<EntityId, ObservableEntity>;
  sinks: Record<EntityId, SinkEntity>;
  /** Off to one side of every other family on purpose: a Subject is not part of the conveyor
   * topology, so nothing that walks ports or packets should ever meet one. */
  subjects: Record<EntityId, SubjectEntity>;
  packets: Record<PacketId, Packet>;
  sources: SourceSpec[];
  economy: Economy;
  flags: GateFlags;
  /** Ids of the {@link WorldExpansion}s already folded into `grid`/`sources` — what keeps re-applying
   * them idempotent across ticks and reloads. */
  appliedExpansions: string[];
  evalOrder: EvalStep[];
  base: GridRect | null;
  /** The placed Subscriber's function columns — null exactly when `base` is null. */
  subscriber: Subscription | null;
  /** One shared switch standing in for a single downstream `.subscribe()` call — see subscription.ts. */
  subscribed: boolean;
}
