import { beforeEach, describe, expect, it } from 'vitest';
import type { MaterialId } from '../content/materials';
import type { DebounceTimeMachineEntity } from '../core/entities';
import { tryPushToPort } from '../core/port';
import type { SimState } from '../core/state';
import { addConveyor, addMachine, addPacket, emptyState } from '../testing/state-builder';
import { debounceTimeHandler } from './debounce-time';

const QUIET_TICKS = 3;

function feed(state: SimState, machine: DebounceTimeMachineEntity, material: MaterialId): number {
  const packet = addPacket(state, material);
  tryPushToPort(machine.inputs[0], packet.id);
  return packet.id;
}

function idle(state: SimState, machine: DebounceTimeMachineEntity, ticks: number): void {
  for (let i = 0; i < ticks; i++) debounceTimeHandler.step({ state, machine });
}

function drainTo(state: SimState, machine: DebounceTimeMachineEntity): void {
  machine.outputs[0].queue.length = 0;
}

describe('debounceTime handler', () => {
  let state: SimState;
  let machine: DebounceTimeMachineEntity;

  beforeEach(() => {
    state = emptyState();
    machine = addMachine(
      state,
      'debounceTime',
      { x: 2, y: 1 },
      QUIET_TICKS,
      'east',
    ) as DebounceTimeMachineEntity;
    addConveyor(state, { x: 3, y: 1 }, 'east');
  });

  it('holds an arrival back rather than passing it straight through', () => {
    const iron = feed(state, machine, 'iron');

    debounceTimeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([]);
    expect(machine.internal.pending).toBe(iron);
    expect(state.packets[iron]).toBeDefined();
  });

  it('emits the held packet once the window passes with no new arrival', () => {
    const iron = feed(state, machine, 'iron');

    idle(state, machine, 1 + QUIET_TICKS);

    expect(machine.outputs[0].queue).toEqual([iron]);
    expect(machine.internal.pending).toBeNull();
  });

  it('stays silent through the last tick of the window, so the wait is the full count', () => {
    feed(state, machine, 'iron');

    idle(state, machine, QUIET_TICKS);

    expect(machine.outputs[0].queue).toEqual([]);
  });

  it('drops the packet it was holding when a new one arrives first', () => {
    const stale = feed(state, machine, 'iron');
    debounceTimeHandler.step({ state, machine });
    const fresh = feed(state, machine, 'carbon');

    const events = debounceTimeHandler.step({ state, machine });

    expect(state.packets[stale]).toBeUndefined();
    expect(events).toContainEqual({ type: 'packetDespawned', packetId: stale });
    expect(machine.internal.pending).toBe(fresh);
  });

  it('restarts the window on every arrival, so a steady stream never emits', () => {
    for (let i = 0; i < QUIET_TICKS * 3; i++) {
      feed(state, machine, 'iron');
      debounceTimeHandler.step({ state, machine });
    }

    expect(machine.outputs[0].queue).toEqual([]);
  });

  it('emits only the last of a burst once the burst ends', () => {
    feed(state, machine, 'iron');
    debounceTimeHandler.step({ state, machine });
    const last = feed(state, machine, 'carbon');
    debounceTimeHandler.step({ state, machine });

    idle(state, machine, QUIET_TICKS);

    expect(machine.outputs[0].queue).toEqual([last]);
  });

  it('leaves the material untouched — it drops packets, it never transforms one', () => {
    const iron = feed(state, machine, 'iron');

    idle(state, machine, 1 + QUIET_TICKS);

    expect(state.packets[iron].material).toBe('iron');
  });

  it('blocks its stream while unconfigured, holding the arrival at the input port', () => {
    const unset = addMachine(
      state,
      'debounceTime',
      { x: 5, y: 1 },
      null,
      'east',
    ) as DebounceTimeMachineEntity;
    const iron = feed(state, unset, 'iron');

    idle(state, unset, 1 + QUIET_TICKS);

    expect(unset.inputs[0].queue).toEqual([iron]);
    expect(unset.outputs[0].queue).toEqual([]);
    expect(unset.internal.pending).toBeNull();
  });

  it('keeps holding a due packet while the output has nowhere to go', () => {
    const blocked = Object.values(state.conveyors)[0];
    blocked.slot = addPacket(state, 'sand').id;
    tryPushToPort(machine.outputs[0], addPacket(state, 'sand').id);
    const iron = feed(state, machine, 'iron');

    idle(state, machine, 1 + QUIET_TICKS);

    expect(machine.internal.pending).toBe(iron);

    drainTo(state, machine);
    debounceTimeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([iron]);
  });

  it('starts the next packet on a full window, not on the leftover count', () => {
    feed(state, machine, 'iron');
    idle(state, machine, 1 + QUIET_TICKS);
    drainTo(state, machine);

    const next = feed(state, machine, 'carbon');
    debounceTimeHandler.step({ state, machine });
    idle(state, machine, QUIET_TICKS - 1);

    expect(machine.outputs[0].queue).toEqual([]);

    debounceTimeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([next]);
  });
});
