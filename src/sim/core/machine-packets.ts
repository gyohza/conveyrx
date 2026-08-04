import type { MachineEntity } from './entities';
import type { PacketId } from './types';

/**
 * Empties a machine of every packet it is physically holding and reports what came out, for the
 * caller to despawn. The seam stays even though every operator currently holds its packets in its
 * ports alone: an operator that parks one outside them would otherwise strand it in `state.packets`
 * with nothing pointing at it, surviving an unsubscribe that is supposed to end everything in
 * flight.
 */
export function releaseMachinePackets(machine: MachineEntity): PacketId[] {
  const inPorts = [...machine.inputs, ...machine.outputs].flatMap((port) => port.queue.splice(0));
  if (machine.kind !== 'switchMap' || !machine.internal.pending) return inPorts;
  const { packetId } = machine.internal.pending;
  machine.internal.pending = null;
  return [...inPorts, packetId];
}
