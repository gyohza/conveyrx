import { MATERIALS } from '../content/materials';
import type { SinkEntity } from './entities';
import type { SimEvent } from './events';
import { tryTakeFromPort } from './port';
import type { SimState } from './state';

/** Nothing sells until the player installs `sell` in the Subscriber's `next` column — packets simply queue at the port until then, the same backpressure every other full port already shows. */
export function stepSink(state: SimState, sink: SinkEntity): SimEvent[] {
  const events: SimEvent[] = [];
  if (!state.subscriber?.functions.next.includes('sell')) return events;
  let packetId: number | undefined;

  while ((packetId = tryTakeFromPort(sink.input)) !== undefined) {
    const packet = state.packets[packetId];
    if (!packet) continue;
    const amount = MATERIALS[packet.material].sellPrice;
    if (sink.sinkType === 'cash') {
      state.economy.cash += amount;
      state.economy.saleCount += 1;
    } else {
      state.economy.research += amount;
    }
    state.economy.materialSaleCounts[packet.material] =
      (state.economy.materialSaleCounts[packet.material] ?? 0) + 1;
    events.push({ type: 'packetSold', packetId, material: packet.material });
    delete state.packets[packetId];
    events.push({ type: 'packetDespawned', packetId });
  }

  return events;
}
