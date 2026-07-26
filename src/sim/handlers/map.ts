import { RECIPES } from '../content/recipes';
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

export const mapHandler: MachineHandler = {
  kind: 'map',
  step({ state, machine }) {
    if (machine.kind !== 'map') return [];
    const events: SimEvent[] = [];
    const inputPort = singleInput(machine.inputs);
    const outputPort = singleOutput(machine.outputs);

    drainOutput(state, machine, events);

    const waitingId = peekPort(inputPort);
    if (waitingId !== undefined) {
      const packet = state.packets[waitingId];
      if (!packet) {
        tryTakeFromPort(inputPort);
        return events;
      }
      if (machine.config) {
        const recipe = RECIPES[machine.config.recipeId];
        if (packet.material === recipe.from && portHasRoom(outputPort)) {
          tryTakeFromPort(inputPort);
          packet.material = recipe.to;
          events.push({ type: 'packetTransformed', packetId: waitingId, material: recipe.to });
          tryPushToPort(outputPort, waitingId);
        }
      }
    }

    return events;
  },
};
