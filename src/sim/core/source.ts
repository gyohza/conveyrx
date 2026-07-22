import { roundCents, SUBSCRIPTION_UPKEEP_PER_TICK } from '../content/economy';
import { SOURCE_KINDS } from '../content/source-kinds';
import { tryDeliverTo } from './delivery';
import type { SourceEntity } from './entities';
import type { SimEvent } from './events';
import { peekPort, tryPushToPort, tryTakeFromPort } from './port';
import { pickWeighted } from './random';
import { machinePorts } from './routing';
import type { SimState } from './state';
import { translate } from './types';

/** `of`'s cap is however many slots have been bought so far; `from`'s is its fixed `sequenceLength`. */
export function sourceCap(source: Pick<SourceEntity, 'kind' | 'sequence'>): number {
  return source.kind === 'from' ? SOURCE_KINDS.from.sequenceLength! : source.sequence.length;
}

export function stepSource(
  state: SimState,
  source: SourceEntity,
  random: () => number = Math.random,
): SimEvent[] {
  const events: SimEvent[] = [];

  const waiting = peekPort(source.output);
  if (waiting !== undefined) {
    const { outSide } = machinePorts(state, source.position);
    if (outSide) {
      const target = translate(source.position, outSide);
      if (tryDeliverTo(state, target, waiting, events, source.position))
        tryTakeFromPort(source.output);
    }
  }

  if (!state.subscribed) return events;

  state.economy.cash = roundCents(state.economy.cash - SUBSCRIPTION_UPKEEP_PER_TICK);

  if (source.cursor >= sourceCap(source)) return events;

  source.ticksSinceLastSpawn += 1;
  if (source.ticksSinceLastSpawn < SOURCE_KINDS[source.kind].rateTicks) return events;
  if (source.output.queue.length >= source.output.capacity) return events;

  const material =
    source.kind === 'from' ? pickWeighted(source.yields, random) : source.sequence[source.cursor];
  if (source.kind === 'from') source.sequence.push(material);
  const packetId = state.nextPacketId++;
  state.packets[packetId] = { id: packetId, material, bornTick: state.tick };
  tryPushToPort(source.output, packetId);
  source.ticksSinceLastSpawn = 0;
  source.cursor += 1;
  events.push({
    type: 'packetSpawned',
    packetId,
    material,
    position: source.position,
  });

  return events;
}
