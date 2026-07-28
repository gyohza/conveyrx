import { beforeEach, describe, expect, it } from 'vitest';
import type { MaterialId } from '../content/materials';
import type { ZipMachineEntity } from '../core/entities';
import { tryPushToPort } from '../core/port';
import type { SimState } from '../core/state';
import { addConveyor, addMachine, addPacket, emptyState } from '../testing/state-builder';
import { zipHandler } from './zip';

function feed(
  state: SimState,
  machine: ZipMachineEntity,
  portIndex: number,
  material: MaterialId,
): number {
  const packet = addPacket(state, material);
  tryPushToPort(machine.inputs[portIndex], packet.id);
  return packet.id;
}

describe('zip handler', () => {
  let state: SimState;
  let machine: ZipMachineEntity;

  beforeEach(() => {
    state = emptyState();
    machine = addMachine(state, 'zip', { x: 2, y: 1 }, undefined, 'east') as ZipMachineEntity;
    addConveyor(state, { x: 3, y: 1 }, 'east');
  });

  it('gets one capacity-1 port per input, so there is no internal buffer to grow', () => {
    expect(machine.inputs).toHaveLength(2);
    expect(machine.inputs.map((port) => port.capacity)).toEqual([1, 1]);
  });

  it('holds a lone packet rather than passing it through half-paired', () => {
    const iron = feed(state, machine, 0, 'iron');

    expect(zipHandler.step({ state, machine })).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([iron]);
    expect(machine.outputs[0].queue).toEqual([]);
  });

  it('consumes one packet from each input and emits a single joined product', () => {
    const iron = feed(state, machine, 0, 'iron');
    const carbon = feed(state, machine, 1, 'carbon');

    const events = zipHandler.step({ state, machine });

    expect(machine.inputs[0].queue).toEqual([]);
    expect(machine.inputs[1].queue).toEqual([]);
    expect(machine.outputs[0].queue).toEqual([iron]);
    expect(state.packets[iron].material).toBe('steel');
    expect(events).toContainEqual({ type: 'packetTransformed', packetId: iron, material: 'steel' });
    expect(events).toContainEqual({ type: 'packetDespawned', packetId: carbon });
    expect(state.packets[carbon]).toBeUndefined();
  });

  it('pairs regardless of which side each half arrives on', () => {
    const carbon = feed(state, machine, 0, 'carbon');
    feed(state, machine, 1, 'iron');

    zipHandler.step({ state, machine });

    expect(state.packets[carbon].material).toBe('steel');
  });

  it('stays inert while unconfigured, the way every other machine does', () => {
    const unconfigured = addMachine(state, 'zip', { x: 6, y: 3 }, null) as ZipMachineEntity;
    feed(state, unconfigured, 0, 'iron');
    feed(state, unconfigured, 1, 'carbon');

    expect(zipHandler.step({ state, machine: unconfigured })).toEqual([]);
    expect(unconfigured.inputs[0].queue).toHaveLength(1);
  });

  it('errors the whole subscription on a pair its recipe cannot consume', () => {
    const slag = feed(state, machine, 0, 'slag');
    feed(state, machine, 1, 'carbon');

    const events = zipHandler.step({ state, machine });

    expect(events[0]).toMatchObject({
      type: 'subscriptionErrored',
      packetId: slag,
      material: 'slag',
    });
    expect(state.subscribed).toBe(false);
    expect(state.packets).toEqual({});
  });

  it('clears a queued id whose packet is already gone instead of pairing a ghost', () => {
    const iron = feed(state, machine, 0, 'iron');
    const carbon = feed(state, machine, 1, 'carbon');
    delete state.packets[carbon];

    expect(zipHandler.step({ state, machine })).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([]);
    expect(machine.inputs[1].queue).toEqual([]);
    expect(state.packets[iron]).toBeDefined();
  });

  it('backs the inputs up rather than buffering when its output cannot drain', () => {
    Object.values(state.conveyors)[0].slot = addPacket(state, 'sand').id;
    feed(state, machine, 0, 'iron');
    feed(state, machine, 1, 'carbon');
    zipHandler.step({ state, machine });

    const extraIron = feed(state, machine, 0, 'iron');
    const extraCarbon = feed(state, machine, 1, 'carbon');
    zipHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toHaveLength(1);
    expect(machine.inputs[0].queue).toEqual([extraIron]);
    expect(machine.inputs[1].queue).toEqual([extraCarbon]);
  });
});
