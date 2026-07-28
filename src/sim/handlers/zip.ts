import { JOIN_RECIPES, joinProduct } from '../content/recipes';
import type { SimEvent } from '../core/events';
import { peekPort, portHasRoom, singleOutput, tryPushToPort, tryTakeFromPort } from '../core/port';
import { errorSubscription } from '../core/subscription';
import type { PacketId } from '../core/types';
import { drainOutput } from './shared';
import type { MachineHandler } from './registry';

/**
 * Takes the head of every input port at once, or nothing at all. Waiting on a partner is `zip`'s
 * defined behaviour rather than a handler failing to cope, so the packets it parks are neither
 * dropped nor errored — and because its ports are capacity-1 like every other machine's, the queue
 * that forms is a visible line of packets backed up the conveyor, not a hidden buffer.
 *
 * Pairing is content-blind: whatever is at the head goes to the recipe, and a pair the recipe
 * cannot consume throws, which ends the subscription. See {@link joinProduct}.
 */
export const zipHandler: MachineHandler = {
  kind: 'zip',
  step({ state, machine }) {
    if (machine.kind !== 'zip') return [];
    const events: SimEvent[] = [];
    const outputPort = singleOutput(machine.outputs);

    drainOutput(state, machine, events);
    if (!machine.config || !portHasRoom(outputPort)) return events;

    const waiting = machine.inputs.map(peekPort);
    if (waiting.some((packetId) => packetId === undefined)) return events;

    const ids = waiting as PacketId[];
    machine.inputs.forEach((port) => tryTakeFromPort(port));
    const packets = ids.map((packetId) => state.packets[packetId]).filter((packet) => !!packet);
    if (packets.length < ids.length) return events;

    const materials = packets.map((packet) => packet.material);
    const [survivor, ...consumed] = packets;
    try {
      survivor.material = joinProduct(JOIN_RECIPES[machine.config.recipeId], materials);
    } catch (error) {
      events.push({
        type: 'subscriptionErrored',
        packetId: survivor.id,
        material: survivor.material,
        message: error instanceof Error ? error.message : String(error),
      });
      for (const packet of packets) {
        delete state.packets[packet.id];
        events.push({ type: 'packetDespawned', packetId: packet.id });
      }
      events.push(...errorSubscription(state));
      return events;
    }

    events.push({ type: 'packetTransformed', packetId: survivor.id, material: survivor.material });
    for (const packet of consumed) {
      delete state.packets[packet.id];
      events.push({ type: 'packetDespawned', packetId: packet.id });
    }
    tryPushToPort(outputPort, survivor.id);
    return events;
  },
};
