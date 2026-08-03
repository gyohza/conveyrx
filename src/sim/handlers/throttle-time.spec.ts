import { beforeEach, describe, expect, it } from 'vitest';
import type { MaterialId } from '../content/materials';
import type { ThrottleTimeMachineEntity } from '../core/entities';
import { tryPushToPort } from '../core/port';
import type { SimState } from '../core/state';
import { addConveyor, addMachine, addPacket, emptyState } from '../testing/state-builder';
import { throttleTimeHandler } from './throttle-time';

const SUPPRESS_TICKS = 3;

function feed(state: SimState, machine: ThrottleTimeMachineEntity, material: MaterialId): number {
  const packet = addPacket(state, material);
  tryPushToPort(machine.inputs[0], packet.id);
  return packet.id;
}

function idle(state: SimState, machine: ThrottleTimeMachineEntity, ticks: number): void {
  for (let i = 0; i < ticks; i++) throttleTimeHandler.step({ state, machine });
}

function drainTo(state: SimState, machine: ThrottleTimeMachineEntity): void {
  machine.outputs[0].queue.length = 0;
}

describe('throttleTime handler', () => {
  let state: SimState;
  let machine: ThrottleTimeMachineEntity;

  beforeEach(() => {
    state = emptyState();
    machine = addMachine(
      state,
      'throttleTime',
      { x: 2, y: 1 },
      SUPPRESS_TICKS,
      'east',
    ) as ThrottleTimeMachineEntity;
    addConveyor(state, { x: 3, y: 1 }, 'east');
  });

  it('passes the first arrival straight through, unlike the trailing-edge wait', () => {
    const iron = feed(state, machine, 'iron');

    throttleTimeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([iron]);
  });

  it('drops everything arriving inside the window it opened', () => {
    feed(state, machine, 'iron');
    throttleTimeHandler.step({ state, machine });
    drainTo(state, machine);

    const suppressed = feed(state, machine, 'carbon');
    const events = throttleTimeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([]);
    expect(state.packets[suppressed]).toBeUndefined();
    expect(events).toContainEqual({ type: 'packetDespawned', packetId: suppressed });
  });

  it('passes again on the first arrival once the window has fully elapsed', () => {
    feed(state, machine, 'iron');
    throttleTimeHandler.step({ state, machine });
    drainTo(state, machine);

    idle(state, machine, SUPPRESS_TICKS);
    const next = feed(state, machine, 'carbon');
    throttleTimeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([next]);
  });

  it('is still suppressing on the last tick of the window, so the wait is the full count', () => {
    feed(state, machine, 'iron');
    throttleTimeHandler.step({ state, machine });
    drainTo(state, machine);

    idle(state, machine, SUPPRESS_TICKS - 1);
    const tooSoon = feed(state, machine, 'carbon');
    throttleTimeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([]);
    expect(state.packets[tooSoon]).toBeUndefined();
  });

  it('keeps one in every window from a stream arriving every single tick', () => {
    const passed: number[] = [];
    for (let tick = 0; tick < 4 * (SUPPRESS_TICKS + 1); tick++) {
      feed(state, machine, 'iron');
      throttleTimeHandler.step({ state, machine });
      passed.push(...machine.outputs[0].queue);
      drainTo(state, machine);
    }

    expect(passed).toHaveLength(4);
  });

  it('leaves the material untouched — it drops packets, it never transforms one', () => {
    const iron = feed(state, machine, 'iron');

    throttleTimeHandler.step({ state, machine });

    expect(state.packets[iron].material).toBe('iron');
  });

  it('blocks its stream while unconfigured, holding the arrival at the input port', () => {
    const unset = addMachine(
      state,
      'throttleTime',
      { x: 5, y: 1 },
      null,
      'east',
    ) as ThrottleTimeMachineEntity;
    const iron = feed(state, unset, 'iron');

    idle(state, unset, 1 + SUPPRESS_TICKS);

    expect(unset.inputs[0].queue).toEqual([iron]);
    expect(unset.outputs[0].queue).toEqual([]);
  });

  it('holds the leading packet at its input rather than dropping it when the output is blocked', () => {
    Object.values(state.conveyors)[0].slot = addPacket(state, 'sand').id;
    tryPushToPort(machine.outputs[0], addPacket(state, 'sand').id);
    const iron = feed(state, machine, 'iron');

    throttleTimeHandler.step({ state, machine });

    expect(machine.inputs[0].queue).toEqual([iron]);
    expect(state.packets[iron]).toBeDefined();
  });

  it('opens its window again on a fresh subscription, so a new run is never born suppressed', () => {
    feed(state, machine, 'iron');
    throttleTimeHandler.step({ state, machine });
    drainTo(state, machine);

    state.subscribed = false;
    throttleTimeHandler.step({ state, machine });
    state.subscribed = true;

    const first = feed(state, machine, 'carbon');
    throttleTimeHandler.step({ state, machine });

    expect(machine.outputs[0].queue).toEqual([first]);
  });
});
