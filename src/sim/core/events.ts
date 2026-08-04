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
  // A sale `switchMap` abandoned mid-flight. `amount` is what it would have settled for — reported
  // so the loss can be shown, since a cancellation is otherwise indistinguishable from a packet
  // that simply never existed.
  | { type: 'saleCancelled'; packetId: PacketId; amount: number }
  // `report` is what the function installed in the Subscriber's `error` column made of the failure,
  // and `null` when nothing was installed there. The teardown is identical either way — the field
  // says only whether anything was listening when the notification arrived.
  | {
      type: 'subscriptionErrored';
      packetId: PacketId;
      material: PacketMaterial;
      message: string;
      report: string | null;
    }
  // `packetId` is the packet that completed the count, so the renderer can outline it on its way
  // to the subscriber. Absent when nothing was in flight — a `takeUntil` fires on a world event,
  // not on a packet.
  | { type: 'observableUnsubscribed'; observableId: EntityId; packetId?: PacketId }
  | { type: 'observableCompleted'; observableId: EntityId };
