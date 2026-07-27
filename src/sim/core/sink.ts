import { sellMethodName, sellPacket } from '../content/market';
import type { SinkEntity } from './entities';
import type { SimEvent } from './events';
import { peekPort, tryTakeFromPort } from './port';
import type { SimState } from './state';

/** A packet only sells once the Subscriber has the matching material-specific method installed in `next` — until then it queues at the port, the same backpressure every other full port already shows. */
export function stepSink(state: SimState, sink: SinkEntity): SimEvent[] {
  const events: SimEvent[] = [];
  const installed = state.subscriber?.functions.next ?? [];

  while (true) {
    const packetId = peekPort(sink.input);
    if (packetId === undefined) break;
    const packet = state.packets[packetId];
    if (packet && !installed.includes(sellMethodName(packet.material))) break;

    tryTakeFromPort(sink.input);
    if (!packet) continue;

    sellPacket(state, sink, packet);
    events.push({ type: 'packetSold', packetId, material: packet.material });
    delete state.packets[packetId];
    events.push({ type: 'packetDespawned', packetId });
  }

  return events;
}
