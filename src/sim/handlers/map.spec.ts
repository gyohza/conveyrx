import { describe, expect, it } from 'vitest';
import { mapHandler } from './map';
import { addConveyor, addMachine, addPacket, emptyState } from '../testing/state-builder';
import { RECIPES } from '../content/recipes';

describe('mapHandler', () => {
  it("transforms a packet matching the recipe's input material and reports the transformation", () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeGlass');
    const packet = addPacket(state, 'sand');
    machine.inputs[0].queue.push(packet.id);

    const events = mapHandler.step({ state, machine });

    expect(state.packets[packet.id].material).toBe(RECIPES.makeGlass.to);
    expect(machine.inputs[0].queue).toEqual([]);
    expect(machine.outputs[0].queue).toEqual([packet.id]);
    expect(events).toEqual([
      { type: 'packetTransformed', packetId: packet.id, material: RECIPES.makeGlass.to },
    ]);
  });

  it("leaves a packet whose material doesn't match the recipe's input untouched (stall, not loss)", () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeGlass');
    const packet = addPacket(state, 'glass'); // already the recipe's output, not its input
    machine.inputs[0].queue.push(packet.id);

    const events = mapHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([packet.id]);
    expect(state.packets[packet.id].material).toBe('glass');
  });

  it('turns a tuple into the product its recipe destructures it into', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeSteel');
    const packet = addPacket(state, ['iron', 'carbon']);
    machine.inputs[0].queue.push(packet.id);

    const events = mapHandler.step({ state, machine });

    expect(state.packets[packet.id].material).toBe('steel');
    expect(machine.outputs[0].queue).toEqual([packet.id]);
    expect(events).toEqual([{ type: 'packetTransformed', packetId: packet.id, material: 'steel' }]);
  });

  it('holds a tuple its recipe cannot consume rather than dropping it', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeSteel');
    const packet = addPacket(state, ['slag', 'carbon']);
    machine.inputs[0].queue.push(packet.id);

    const events = mapHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([packet.id]);
    expect(state.packets[packet.id].material).toEqual(['slag', 'carbon']);
  });

  it('holds a lone packet handed to a tuple recipe', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeSteel');
    const packet = addPacket(state, 'iron');
    machine.inputs[0].queue.push(packet.id);

    expect(mapHandler.step({ state, machine })).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([packet.id]);
  });

  it('holds a tuple handed to a single-material recipe', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeGlass');
    const packet = addPacket(state, ['sand', 'sand']);
    machine.inputs[0].queue.push(packet.id);

    expect(mapHandler.step({ state, machine })).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([packet.id]);
  });

  it('drains a finished packet onto the conveyor it faces', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeGlass');
    const conveyor = addConveyor(state, { x: 2, y: 0 }, 'east');
    const packet = addPacket(state, 'glass');
    machine.outputs[0].queue.push(packet.id);

    const events = mapHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([]);
    expect(conveyor.slot).toBe(packet.id);
    expect(events).toEqual([
      { type: 'packetMoved', packetId: packet.id, position: { x: 2, y: 0 } },
    ]);
  });

  it('holds the finished packet when nothing downstream can accept it (stall, not loss)', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeGlass');
    const packet = addPacket(state, 'glass');
    machine.outputs[0].queue.push(packet.id);

    const events = mapHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(machine.outputs[0].queue).toEqual([packet.id]);
  });

  it('leaves the input packet untouched while the output port is occupied', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeGlass');
    machine.outputs[0].queue.push(addPacket(state, 'glass').id);
    const waiting = addPacket(state, 'sand');
    machine.inputs[0].queue.push(waiting.id);

    mapHandler.step({ state, machine });

    expect(machine.inputs[0].queue).toEqual([waiting.id]);
    expect(state.packets[waiting.id].material).toBe('sand');
  });

  it('does nothing when idle', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeGlass');

    expect(mapHandler.step({ state, machine })).toEqual([]);
  });

  it('blocks an unconfigured machine from consuming any input', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, null);
    const packet = addPacket(state, 'sand');
    machine.inputs[0].queue.push(packet.id);

    const events = mapHandler.step({ state, machine });

    expect(events).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([packet.id]);
    expect(state.packets[packet.id].material).toBe('sand');
  });

  it('drops a queued id whose packet was already deleted, without throwing', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', { x: 1, y: 0 }, 'makeGlass');
    const packet = addPacket(state, 'sand');
    machine.inputs[0].queue.push(packet.id);
    delete state.packets[packet.id];

    expect(() => mapHandler.step({ state, machine })).not.toThrow();
    expect(machine.inputs[0].queue).toEqual([]);
  });
});
