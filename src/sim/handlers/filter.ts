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

export const filterHandler: MachineHandler = {
  kind: 'filter',
  step({ state, machine }) {
    if (machine.kind !== 'filter') return [];
    const events: SimEvent[] = [];
    const inputPort = singleInput(machine.inputs);
    const outputPort = singleOutput(machine.outputs);

    drainOutput(state, machine, events);

    const waitingId = peekPort(inputPort);
    if (waitingId !== undefined) {
      const packet = state.packets[waitingId];
      if (!packet) {
        tryTakeFromPort(inputPort);
      } else if (machine.config?.allow.includes(packet.material)) {
        if (portHasRoom(outputPort)) {
          tryTakeFromPort(inputPort);
          tryPushToPort(outputPort, waitingId);
        }
      } else if (machine.config) {
        tryTakeFromPort(inputPort);
        delete state.packets[waitingId];
        events.push({ type: 'packetDespawned', packetId: waitingId });
      }
    }

    return events;
  },
};
