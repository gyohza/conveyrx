import type { MaterialId } from '../content/materials';
import type { PacketMaterial } from './packet';
import type { EntityId, GridPos, PacketId } from './types';

/**
 * A packet only ever spawns carrying one material — a tuple is something `zip` packs downstream —
 * so `packetSpawned` stays narrower than the events that report a packet already in flight.
 */
export type SimEvent =
  | { type: 'packetSpawned'; packetId: PacketId; material: MaterialId; position: GridPos }
  | { type: 'packetMoved'; packetId: PacketId; position: GridPos }
  | { type: 'packetTransformed'; packetId: PacketId; material: PacketMaterial }
  | { type: 'packetDespawned'; packetId: PacketId }
  | { type: 'packetSold'; packetId: PacketId; material: PacketMaterial }
  | { type: 'subscriptionErrored'; packetId: PacketId; material: PacketMaterial; message: string }
  | { type: 'observableUnsubscribed'; observableId: EntityId; packetId: PacketId }
  | { type: 'observableCompleted'; observableId: EntityId };
