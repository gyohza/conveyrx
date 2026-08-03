import type { MachineEntity } from './entities';
import type { PacketId } from './types';

/**
 * Empties a machine of every packet it is physically holding — its ports, plus anything an operator
 * has parked internally — and reports what came out, for the caller to despawn.
 *
 * `debounceTime` is the reason this exists: it holds its pending packet outside its ports, so
 * sweeping ports alone would strand that packet in `state.packets` with nothing pointing at it,
 * surviving an unsubscribe that is supposed to end everything in flight.
 */
export function releaseMachinePackets(machine: MachineEntity): PacketId[] {
  const released = [...machine.inputs, ...machine.outputs].flatMap((port) => port.queue.splice(0));

  if (machine.kind === 'debounceTime' && machine.internal.pending !== null) {
    released.push(machine.internal.pending);
    machine.internal.pending = null;
  }

  return released;
}
