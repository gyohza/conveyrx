import type { ThrottleTimeInternal } from '../core/entities';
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
 * `debounceTime` inverted: the packet that opens the window is the one that gets through, and
 * everything arriving behind it is dropped until the window closes. Leading edge against trailing
 * edge — which is why a stream that never pauses starves a `debounce` but still pays out here,
 * one packet per window, forever.
 *
 * A fresh subscription reopens the window: a run that began mid-suppression would silently eat its
 * own first packets, and RxJS starts every subscription able to emit immediately.
 */
function reopenOnFreshSubscription(internal: ThrottleTimeInternal, subscribed: boolean): void {
  if (subscribed && !internal.wasSubscribed) internal.suppressedFor = 0;
  internal.wasSubscribed = subscribed;
}

export const throttleTimeHandler: MachineHandler = {
  kind: 'throttleTime',
  step({ state, machine }) {
    if (machine.kind !== 'throttleTime') return [];
    const events: SimEvent[] = [];
    const { internal } = machine;

    reopenOnFreshSubscription(internal, state.subscribed);
    drainOutput(state, machine, events);
    if (!machine.config) return events;

    const inputPort = singleInput(machine.inputs);
    const arriving = peekPort(inputPort);

    if (internal.suppressedFor > 0) {
      internal.suppressedFor -= 1;
      if (arriving !== undefined) {
        tryTakeFromPort(inputPort);
        delete state.packets[arriving];
        events.push({ type: 'packetDespawned', packetId: arriving });
      }
      return events;
    }

    if (arriving === undefined) return events;

    const outputPort = singleOutput(machine.outputs);
    if (!portHasRoom(outputPort)) return events;

    tryTakeFromPort(inputPort);
    tryPushToPort(outputPort, arriving);
    internal.suppressedFor = machine.config.ticks;
    return events;
  },
};
