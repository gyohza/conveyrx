import { beforeEach, describe, expect, it } from 'vitest';
import type { MaterialId } from '../content/materials';
import type { CombineLatestMachineEntity } from '../core/entities';
import { tryPushToPort } from '../core/port';
import type { SimState } from '../core/state';
import { addConveyor, addMachine, addPacket, emptyState } from '../testing/state-builder';
import { combineLatestHandler } from './combine-latest';

function feed(
  state: SimState,
  machine: CombineLatestMachineEntity,
  portIndex: number,
  material: MaterialId,
): number {
  const packet = addPacket(state, material);
  tryPushToPort(machine.inputs[portIndex], packet.id);
  return packet.id;
}

function drainTo(state: SimState, machine: CombineLatestMachineEntity): void {
  machine.outputs[0].queue.forEach((packetId) => delete state.packets[packetId]);
  machine.outputs[0].queue.length = 0;
}

describe('combineLatest handler', () => {
  let state: SimState;
  let machine: CombineLatestMachineEntity;

  beforeEach(() => {
    state = emptyState();
    machine = addMachine(
      state,
      'combineLatest',
      { x: 2, y: 1 },
      undefined,
      'east',
    ) as CombineLatestMachineEntity;
    addConveyor(state, { x: 3, y: 1 }, 'east');
  });

  it('gets one capacity-1 port per input, same as every other machine', () => {
    expect(machine.inputs).toHaveLength(2);
    expect(machine.inputs.map((port) => port.capacity)).toEqual([1, 1]);
  });

  it('emits nothing until every input has delivered at least once', () => {
    const iron = feed(state, machine, 0, 'iron');

    const events = combineLatestHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([]);
    expect(state.packets[iron]).toBeUndefined();
    expect(events).toContainEqual({ type: 'packetDespawned', packetId: iron });
  });

  it('emits the latest from every input once the last one arrives', () => {
    feed(state, machine, 0, 'iron');
    combineLatestHandler.step({ state, machine });
    const carbon = feed(state, machine, 1, 'carbon');

    const events = combineLatestHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([carbon]);
    expect(state.packets[carbon].material).toEqual(['iron', 'carbon']);
    expect(events).toContainEqual({
      type: 'packetTransformed',
      packetId: carbon,
      material: ['iron', 'carbon'],
    });
  });

  it('reuses a remembered value instead of consuming it, so one carbon pairs with every iron', () => {
    feed(state, machine, 1, 'carbon');
    combineLatestHandler.step({ state, machine });

    const materials: unknown[] = [];
    for (let i = 0; i < 3; i++) {
      const iron = feed(state, machine, 0, 'iron');
      combineLatestHandler.step({ state, machine });
      materials.push(state.packets[iron].material);
      drainTo(state, machine);
    }

    expect(materials).toEqual([
      ['iron', 'carbon'],
      ['iron', 'carbon'],
      ['iron', 'carbon'],
    ]);
  });

  it('emits once per arrival, taking one input per step so neither side starves', () => {
    const iron = feed(state, machine, 0, 'iron');
    const carbon = feed(state, machine, 1, 'carbon');

    combineLatestHandler.step({ state, machine });
    expect(state.packets[iron]).toBeUndefined();
    expect(machine.inputs[1].queue).toEqual([carbon]);

    combineLatestHandler.step({ state, machine });
    expect(machine.inputs[1].queue).toEqual([]);
    expect(state.packets[carbon].material).toEqual(['iron', 'carbon']);
  });

  it('serves the inputs in turn, so a fast stream cannot starve a slow one', () => {
    feed(state, machine, 0, 'iron');
    combineLatestHandler.step({ state, machine });
    feed(state, machine, 1, 'carbon');
    combineLatestHandler.step({ state, machine });
    drainTo(state, machine);

    feed(state, machine, 0, 'slag');
    const waitingCarbon = feed(state, machine, 1, 'carbon');
    combineLatestHandler.step({ state, machine });
    drainTo(state, machine);

    const nextIron = feed(state, machine, 0, 'iron');
    combineLatestHandler.step({ state, machine });

    expect(machine.inputs[1].queue).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([nextIron]);
    expect(state.packets[waitingCarbon].material).toEqual(['slag', 'carbon']);
  });

  it('holds the newest value in port order, not arrival order', () => {
    feed(state, machine, 1, 'carbon');
    combineLatestHandler.step({ state, machine });
    const iron = feed(state, machine, 0, 'iron');
    combineLatestHandler.step({ state, machine });

    expect(state.packets[iron].material).toEqual(['iron', 'carbon']);
  });

  it('concatenates an incoming tuple rather than nesting it', () => {
    const pair = feed(state, machine, 0, 'iron');
    state.packets[pair].material = ['iron', 'carbon'];
    combineLatestHandler.step({ state, machine });
    const sand = feed(state, machine, 1, 'sand');
    combineLatestHandler.step({ state, machine });

    expect(state.packets[sand].material).toEqual(['iron', 'carbon', 'sand']);
  });

  it('forgets everything it remembered when a fresh subscription starts', () => {
    feed(state, machine, 1, 'carbon');
    combineLatestHandler.step({ state, machine });

    state.subscribed = false;
    combineLatestHandler.step({ state, machine });
    state.subscribed = true;

    const iron = feed(state, machine, 0, 'iron');
    combineLatestHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([]);
    expect(state.packets[iron]).toBeUndefined();
  });

  it('clears a queued id whose packet is already gone instead of remembering a ghost', () => {
    const iron = feed(state, machine, 0, 'iron');
    delete state.packets[iron];

    expect(combineLatestHandler.step({ state, machine })).toEqual([]);
    expect(machine.inputs[0].queue).toEqual([]);
    expect(machine.internal.latest).toEqual([null, null]);
  });

  it('backs the inputs up rather than buffering when its output cannot drain', () => {
    Object.values(state.conveyors)[0].slot = addPacket(state, 'sand').id;
    feed(state, machine, 0, 'iron');
    combineLatestHandler.step({ state, machine });
    feed(state, machine, 1, 'carbon');
    combineLatestHandler.step({ state, machine });

    const extraIron = feed(state, machine, 0, 'iron');
    combineLatestHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toHaveLength(1);
    expect(machine.inputs[0].queue).toEqual([extraIron]);
  });
});
