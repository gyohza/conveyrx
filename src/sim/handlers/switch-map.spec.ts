import { describe, expect, it } from 'vitest';
import { switchMapHandler } from './switch-map';
import { SALE_SETTLE_BASE_TICKS, saleSettleTicks } from '../content/market';
import type { SellMethodName } from '../content/market';
import { MATERIALS } from '../content/materials';
import { peekPort } from '../core/port';
import type { MachineEntity, SwitchMapMachineEntity } from '../core/entities';
import type { SimEvent } from '../core/events';
import type { SimState } from '../core/state';
import type { PacketMaterial } from '../core/packet';
import {
  addConveyor,
  addMachine,
  addObservable,
  addPacket,
  emptyState,
} from '../testing/state-builder';

function rig(method: SellMethodName | null = 'sellIron') {
  const state = emptyState(10, 4, 1000);
  addObservable(state, { x: 0, y: 0 }, { kind: 'interval', periodTicks: 10 });
  addConveyor(state, { x: 1, y: 0 }, 'east');
  const machine = addMachine(state, 'switchMap', { x: 2, y: 0 }, method) as SwitchMapMachineEntity;
  addConveyor(state, { x: 3, y: 0 }, 'east');
  return { state, machine };
}

function feed(state: SimState, machine: MachineEntity, material: PacketMaterial = 'iron'): number {
  const packet = addPacket(state, material);
  machine.inputs[0].queue.push(packet.id);
  return packet.id;
}

function run(state: SimState, machine: MachineEntity, ticks: number): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) events.push(...switchMapHandler.step({ state, machine }));
  return events;
}

const IRON_SETTLE = saleSettleTicks(MATERIALS.iron.sellPrice);

describe('switchMapHandler', () => {
  it('does nothing at all until the player picks a sell method', () => {
    const { state, machine } = rig(null);
    const packetId = feed(state, machine);

    run(state, machine, IRON_SETTLE + 2);

    expect(peekPort(machine.inputs[0])).toBe(packetId);
    expect(peekPort(machine.outputs[0])).toBeUndefined();
  });

  it('takes the packet off the belt the moment the sale starts', () => {
    const { state, machine } = rig();
    feed(state, machine);

    run(state, machine, 1);

    expect(peekPort(machine.inputs[0])).toBeUndefined();
    expect(machine.internal.pending).not.toBeNull();
  });

  it('emits nothing while the sale is still in flight', () => {
    const { state, machine } = rig();
    feed(state, machine);

    run(state, machine, IRON_SETTLE - 1);

    expect(peekPort(machine.outputs[0])).toBeUndefined();
  });

  it('settles into a cash packet carrying the list price', () => {
    const { state, machine } = rig();
    const packetId = feed(state, machine);

    run(state, machine, IRON_SETTLE + 1);

    expect(peekPort(machine.outputs[0])).toBe(packetId);
    expect(state.packets[packetId].material).toEqual({ cash: MATERIALS.iron.sellPrice });
    expect(machine.internal.pending).toBeNull();
  });

  it('banks nothing itself — the cash still has to reach a Subscriber', () => {
    const { state, machine } = rig();
    feed(state, machine);

    run(state, machine, IRON_SETTLE + 1);

    expect(state.economy.cash).toBe(1000);
  });

  it('cancels the sale in flight when a second packet arrives, destroying its value', () => {
    const { state, machine } = rig();
    const firstId = feed(state, machine);
    run(state, machine, 1);
    const secondId = feed(state, machine);

    const events = run(state, machine, 1);

    expect(events).toContainEqual({
      type: 'saleCancelled',
      packetId: firstId,
      amount: MATERIALS.iron.sellPrice,
    });
    expect(state.packets[firstId]).toBeUndefined();
    expect(machine.internal.pending?.packetId).toBe(secondId);
  });

  it('lets every packet through when they arrive slower than the sale settles', () => {
    const { state, machine } = rig();
    const sold: number[] = [];
    for (let i = 0; i < 3; i++) {
      const packetId = feed(state, machine);
      run(state, machine, IRON_SETTLE + 1);
      sold.push(packetId);
      machine.outputs[0].queue.length = 0;
    }

    for (const packetId of sold) {
      expect(state.packets[packetId].material).toEqual({ cash: MATERIALS.iron.sellPrice });
    }
  });

  it('drops the in-flight sale when the subscription is torn down', () => {
    const { state, machine } = rig();
    feed(state, machine);
    run(state, machine, 1);

    state.subscribed = false;
    run(state, machine, 1);
    state.subscribed = true;
    run(state, machine, 1);

    expect(machine.internal.pending).toBeNull();
  });

  it('errors the subscription when the market is handed a material it cannot sell', () => {
    const { state, machine } = rig();
    const packetId = feed(state, machine, 'sand');

    const events = run(state, machine, 1);

    expect(events).toContainEqual({
      type: 'subscriptionErrored',
      packetId,
      material: 'sand',
      message: 'sellIron cannot sell a sand packet',
      report: null,
    });
    expect(state.subscribed).toBe(false);
    expect(state.packets[packetId]).toBeUndefined();
  });

  it('errors rather than double-selling a cash packet', () => {
    const { state, machine } = rig();
    feed(state, machine, { cash: 4 });

    const events = run(state, machine, 1);

    expect(events.some((event) => event.type === 'subscriptionErrored')).toBe(true);
  });

  it('settles a due sale before accepting the packet that would have cancelled it', () => {
    const { state, machine } = rig();
    const firstId = feed(state, machine);
    run(state, machine, IRON_SETTLE);
    feed(state, machine);

    const events = run(state, machine, 1);

    expect(events.some((event) => event.type === 'saleCancelled')).toBe(false);
    expect(peekPort(machine.outputs[0])).toBe(firstId);
  });

  it('credits the material against the production gates only once the sale settles', () => {
    const { state, machine } = rig();
    feed(state, machine);

    run(state, machine, IRON_SETTLE);
    expect(state.economy.materialSaleCounts.iron).toBeUndefined();

    run(state, machine, 1);
    expect(state.economy.materialSaleCounts.iron).toBe(1);
  });

  it('credits nothing for a sale it cancelled', () => {
    const { state, machine } = rig();
    feed(state, machine);
    run(state, machine, 1);
    feed(state, machine);

    run(state, machine, 1);

    expect(state.economy.materialSaleCounts.iron).toBeUndefined();
  });

  it('settles slag at the base delay without ever pricing it above zero', () => {
    const { state, machine } = rig('sellSlag');
    const packetId = feed(state, machine, 'slag');

    run(state, machine, SALE_SETTLE_BASE_TICKS + 1);

    expect(state.packets[packetId].material).toEqual({ cash: MATERIALS.slag.sellPrice });
  });
});
