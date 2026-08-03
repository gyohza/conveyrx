import type { SimEvent } from '../core/events';
import {
  peekPort,
  portHasRoom,
  singleInput,
  singleOutput,
  tryPushToPort,
  tryTakeFromPort,
} from '../core/port';
import { drainOutput } from './shared';
import type { MachineHandler } from './registry';

/**
 * Collapses a burst to its last packet: every arrival replaces the one being held and restarts the
 * quiet window, so nothing leaves until the stream has gone silent for the configured number of
 * ticks. A steady stream therefore emits nothing at all, which is the lesson rather than a bug —
 * `debounceTime` waits for a pause, and an `interval` never gives it one.
 *
 * The window is counted here rather than from `packet.bornTick`: what matters is how long ago the
 * packet reached this tile, not when it left its source, and a packet that crawled down a long belt
 * must not arrive already expired.
 *
 * It transforms nothing — a dropped packet is gone, the survivor passes through unchanged.
 */
export const debounceTimeHandler: MachineHandler = {
  kind: 'debounceTime',
  step({ state, machine }) {
    if (machine.kind !== 'debounceTime') return [];
    const events: SimEvent[] = [];
    const { internal } = machine;

    drainOutput(state, machine, events);
    if (!machine.config) return events;

    const inputPort = singleInput(machine.inputs);
    const arriving = peekPort(inputPort);
    if (arriving !== undefined) {
      tryTakeFromPort(inputPort);
      if (internal.pending !== null) {
        delete state.packets[internal.pending];
        events.push({ type: 'packetDespawned', packetId: internal.pending });
      }
      internal.pending = arriving;
      internal.quietTicks = 0;
      return events;
    }

    if (internal.pending === null) return events;

    internal.quietTicks += 1;
    const outputPort = singleOutput(machine.outputs);
    if (internal.quietTicks >= machine.config.ticks && portHasRoom(outputPort)) {
      tryPushToPort(outputPort, internal.pending);
      internal.pending = null;
    }

    return events;
  },
};
