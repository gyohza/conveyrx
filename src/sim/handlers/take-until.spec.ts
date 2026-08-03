import { describe, expect, it } from 'vitest';
import { takeUntilHandler } from './take-until';
import { place } from '../core/editing';
import { peekPort } from '../core/port';
import type { SimState } from '../core/state';
import type { SubjectEntity } from '../core/entities';
import {
  addConveyor,
  addMachine,
  addObservable,
  addPacket,
  emptyState,
} from '../testing/state-builder';

function rig(config: { subjectId: number } | null = null) {
  const state = emptyState(10, 4, 1000);
  addObservable(state, { x: 0, y: 0 }, { kind: 'interval', periodTicks: 10 });
  addConveyor(state, { x: 1, y: 0 }, 'east');
  const machine = addMachine(state, 'takeUntil', { x: 2, y: 0 }, null);
  addConveyor(state, { x: 3, y: 0 }, 'east');
  place(state, { type: 'subject' }, { x: 5, y: 2 });
  const subject = Object.values(state.subjects)[0];
  if (machine.kind === 'takeUntil') machine.config = config ?? { subjectId: subject.id };
  return { state, machine, subject };
}

function feed(state: SimState, machine: { inputs: { queue: number[] }[] }): number {
  const packet = addPacket(state);
  machine.inputs[0].queue.push(packet.id);
  return packet.id;
}

describe('takeUntilHandler', () => {
  it('passes packets straight through while its channel stays quiet', () => {
    const { state, machine } = rig();
    const packetId = feed(state, machine);

    const events = takeUntilHandler.step({ state, machine });

    expect(peekPort(machine.outputs[0])).toBe(packetId);
    expect(state.subscribed).toBe(true);
    expect(events.filter((e) => e.type === 'observableUnsubscribed')).toEqual([]);
  });

  it('tears the subscription down once its channel has fired, packet or no packet', () => {
    const { state, machine, subject } = rig();
    subject.fired = true;

    const events = takeUntilHandler.step({ state, machine });

    expect(state.subscribed).toBe(false);
    expect(events).toEqual([
      { type: 'observableUnsubscribed', observableId: Object.values(state.observables)[0].id },
    ]);
  });

  it('stops passing packets the moment it fires, rather than letting one more through', () => {
    const { state, machine, subject } = rig();
    feed(state, machine);
    subject.fired = true;

    takeUntilHandler.step({ state, machine });

    expect(peekPort(machine.outputs[0])).toBeUndefined();
  });

  it('blocks its stream while unconfigured, like every other operator waiting on its args', () => {
    const { state, machine } = rig();
    if (machine.kind === 'takeUntil') machine.config = null;
    const packetId = feed(state, machine);

    takeUntilHandler.step({ state, machine });

    expect(peekPort(machine.outputs[0])).toBeUndefined();
    expect(peekPort(machine.inputs[0])).toBe(packetId);
  });

  it('does nothing while already unsubscribed, so teardown never fires twice', () => {
    const { state, machine, subject } = rig();
    subject.fired = true;
    state.subscribed = false;

    const events = takeUntilHandler.step({ state, machine });

    expect(events).toEqual([]);
  });

  it('ignores a channel that has been erased out from under it', () => {
    const { state, machine, subject } = rig();
    subject.fired = true;
    delete state.subjects[subject.id];

    const events = takeUntilHandler.step({ state, machine });

    expect(state.subscribed).toBe(true);
    expect(events).toEqual([]);
  });

  it('listens only to the channel it was given', () => {
    const { state, machine } = rig();
    place(state, { type: 'subject' }, { x: 7, y: 2 });
    const other = Object.values(state.subjects).find((s: SubjectEntity) => s.position.x === 7)!;
    other.fired = true;

    takeUntilHandler.step({ state, machine });

    expect(state.subscribed).toBe(true);
  });
});
