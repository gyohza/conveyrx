import { roundCents, SUBSCRIPTION_UPKEEP_PER_TICK } from '../content/economy';
import { CREATION_KINDS } from '../content/creation-kinds';
import { tryDeliverTo } from './delivery';
import type { ObservableEntity } from './entities';
import type { SimEvent } from './events';
import { peekPort, tryPushToPort, tryTakeFromPort } from './port';
import { pickWeighted } from './random';
import { machinePorts } from './routing';
import type { SimState } from './state';
import { translate } from './types';

/** `of`'s cap is however many slots have been bought so far; `from`'s is its fixed `sequenceLength`. */
export function observableCap(observable: Pick<ObservableEntity, 'kind' | 'sequence'>): number {
  return observable.kind === 'from'
    ? CREATION_KINDS.from.sequenceLength!
    : observable.sequence.length;
}

export function stepObservable(
  state: SimState,
  observable: ObservableEntity,
  random: () => number = Math.random,
): SimEvent[] {
  const events: SimEvent[] = [];

  const waiting = peekPort(observable.output);
  if (waiting !== undefined) {
    const { outSide } = machinePorts(state, observable.position);
    if (outSide) {
      const target = translate(observable.position, outSide);
      if (tryDeliverTo(state, target, waiting, events, observable.position))
        tryTakeFromPort(observable.output);
    }
  }

  if (!state.subscribed) return events;

  state.economy.cash = roundCents(state.economy.cash - SUBSCRIPTION_UPKEEP_PER_TICK);

  if (observable.cursor >= observableCap(observable)) return events;

  observable.ticksSinceLastSpawn += 1;
  if (observable.ticksSinceLastSpawn < CREATION_KINDS[observable.kind].rateTicks) return events;
  if (observable.output.queue.length >= observable.output.capacity) return events;

  const material =
    observable.kind === 'from'
      ? pickWeighted(observable.yields, random)
      : observable.sequence[observable.cursor];
  if (observable.kind === 'from') observable.sequence.push(material);
  const packetId = state.nextPacketId++;
  state.packets[packetId] = { id: packetId, material, bornTick: state.tick };
  tryPushToPort(observable.output, packetId);
  observable.ticksSinceLastSpawn = 0;
  observable.cursor += 1;
  events.push({
    type: 'packetSpawned',
    packetId,
    material,
    position: observable.position,
  });

  return events;
}
