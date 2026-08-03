import { describe, expect, it } from 'vitest';
import {
  activeEntityIds,
  conveyorInSide,
  conveyorLanes,
  feederDirection,
  inferConveyorDirection,
  isBasePowered,
  isObservableConnectedToBase,
  machineInputPort,
  machinePorts,
  poweredConveyors,
  reachableFromObservables,
  traceReachableMaterials,
  hasUnwiredInput,
  observableAtInput,
  traceObservableChain,
  traceUpstreamObservable,
} from './routing';
import { redirectConveyor } from './editing';
import {
  addConveyor,
  addMachine,
  addSink,
  addObservable,
  emptyState,
} from '../testing/state-builder';
import type { MaterialId } from '../content/materials';
import type { SimState } from './state';

const POS = { x: 3, y: 3 };

describe('machinePorts', () => {
  it('resolves neither side when nothing is there yet', () => {
    const state = emptyState();

    expect(machinePorts(state, POS)).toEqual({
      inSide: null,
      inSides: [],
      outSide: null,
      inCount: 0,
      outCount: 0,
    });
  });

  it('resolves the incoming side from a conveyor whose own direction points into the position', () => {
    const state = emptyState();
    addConveyor(state, { x: 2, y: 3 }, 'east'); // west of the position, pointing east into it

    expect(machinePorts(state, POS)).toEqual({
      inSide: 'west',
      inSides: ['west'],
      outSide: null,
      inCount: 1,
      outCount: 0,
    });
  });

  it('resolves the outgoing side from a conveyor that merely touches the position without feeding it', () => {
    const state = emptyState();
    addConveyor(state, { x: 4, y: 3 }, 'east'); // east of the position, pointing further away

    expect(machinePorts(state, POS)).toEqual({
      inSide: null,
      inSides: [],
      outSide: 'east',
      inCount: 0,
      outCount: 1,
    });
  });

  it('treats a neighbor that points back into the position as incoming regardless of which side it sits on', () => {
    const state = emptyState();
    addConveyor(state, { x: 4, y: 3 }, 'west'); // east of the position, but pointing back into it

    expect(machinePorts(state, POS)).toEqual({
      inSide: 'east',
      inSides: ['east'],
      outSide: null,
      inCount: 1,
      outCount: 0,
    });
  });

  it('resolves both sides at once when one neighbor feeds in and another receives out', () => {
    const state = emptyState();
    addConveyor(state, { x: 2, y: 3 }, 'east'); // west -> in
    addConveyor(state, { x: 4, y: 3 }, 'east'); // east -> out

    expect(machinePorts(state, POS)).toEqual({
      inSide: 'west',
      inSides: ['west'],
      outSide: 'east',
      inCount: 1,
      outCount: 1,
    });
  });

  it('ignores an observable neighbor that has no outward direction of its own yet', () => {
    const state = emptyState();
    addObservable(state, { x: 2, y: 3 });

    expect(machinePorts(state, POS)).toEqual({
      inSide: null,
      inSides: [],
      outSide: null,
      inCount: 0,
      outCount: 0,
    });
  });

  it('resolves the incoming side from an observable neighbor whose own output faces the position', () => {
    const state = emptyState();
    addObservable(state, { x: 2, y: 3 });
    addConveyor(state, POS, 'east'); // the observable's only outlet, so it flows east into the position

    expect(machinePorts(state, POS)).toEqual({
      inSide: 'west',
      inSides: ['west'],
      outSide: null,
      inCount: 1,
      outCount: 0,
    });
  });

  it('resolves an observable neighbor even when the operator slotted in front of it carries the flow', () => {
    const state = emptyState();
    addObservable(state, { x: 2, y: 3 });
    addMachine(state, 'map', POS, undefined, 'east');

    expect(machinePorts(state, POS)).toMatchObject({ inSide: 'west', inCount: 1 });
  });

  it('never counts an observable neighbor as an outlet, since nothing can be delivered into one', () => {
    const state = emptyState();
    addObservable(state, { x: 3, y: 2 }); // north of the position
    addConveyor(state, { x: 4, y: 2 }, 'east'); // its outlet, pointing away from the position

    expect(machinePorts(state, POS)).toMatchObject({ outSide: null, outCount: 0 });
  });

  it('does not count an observable neighbor that a conveyor at the position feeds back into', () => {
    const state = emptyState();
    addObservable(state, { x: 2, y: 3 });
    addConveyor(state, POS, 'west'); // pointing back at the observable, so nothing flows out of it

    expect(machinePorts(state, POS)).toMatchObject({ inSide: null, inCount: 0, outCount: 0 });
  });

  it('counts more than one incoming or outgoing neighbor instead of just picking one', () => {
    const state = emptyState();
    addConveyor(state, { x: 2, y: 3 }, 'east'); // west -> in
    addConveyor(state, { x: 3, y: 2 }, 'south'); // north -> in
    addConveyor(state, { x: 4, y: 3 }, 'east'); // east -> out
    addConveyor(state, { x: 3, y: 4 }, 'south'); // south -> out

    const ports = machinePorts(state, POS);

    expect(ports.inCount).toBe(2);
    expect(ports.outCount).toBe(2);
  });

  it('works from an existing machine entity by passing its position', () => {
    const state = emptyState();
    const machine = addMachine(state, 'map', POS);
    addConveyor(state, { x: 2, y: 3 }, 'east');

    expect(machinePorts(state, machine.position)).toMatchObject({ inSide: 'west' });
  });

  it('ignores a neighboring machine with no pipeDirection of its own', () => {
    const state = emptyState();
    addMachine(state, 'map', { x: 2, y: 3 }); // west of the position, no recorded pipeDirection

    expect(machinePorts(state, POS)).toEqual({
      inSide: null,
      inSides: [],
      outSide: null,
      inCount: 0,
      outCount: 0,
    });
  });

  it('resolves the incoming side from a machine neighbor whose pipeDirection points into the position', () => {
    const state = emptyState();
    addMachine(state, 'map', { x: 2, y: 3 }, undefined, 'east'); // west, flowing east into the position

    expect(machinePorts(state, POS)).toEqual({
      inSide: 'west',
      inSides: ['west'],
      outSide: null,
      inCount: 1,
      outCount: 0,
    });
  });

  it('resolves the outgoing side from a machine neighbor whose pipeDirection points further away', () => {
    const state = emptyState();
    addMachine(state, 'map', { x: 4, y: 3 }, undefined, 'east'); // east, flowing further east

    expect(machinePorts(state, POS)).toEqual({
      inSide: null,
      inSides: [],
      outSide: 'east',
      inCount: 0,
      outCount: 1,
    });
  });

  it('chains two adjacent machines by their recorded pipeDirection, in/out at once', () => {
    const state = emptyState();
    addMachine(state, 'map', { x: 2, y: 3 }, undefined, 'east'); // west -> in
    addMachine(state, 'map', { x: 4, y: 3 }, undefined, 'east'); // east -> out

    expect(machinePorts(state, POS)).toEqual({
      inSide: 'west',
      inSides: ['west'],
      outSide: 'east',
      inCount: 1,
      outCount: 1,
    });
  });
});

describe('conveyorInSide', () => {
  it('resolves null when nothing feeds into the position', () => {
    const state = emptyState();

    expect(conveyorInSide(state, POS)).toBeNull();
  });

  it('resolves the incoming side from a conveyor whose own direction points into the position, same as machinePorts', () => {
    const state = emptyState();
    addConveyor(state, { x: 2, y: 3 }, 'east'); // west of the position, pointing east into it

    expect(conveyorInSide(state, POS)).toBe('west');
  });

  it('resolves the incoming side from a machine whose output feeds an existing exit conveyor, unlike machinePorts', () => {
    const state = emptyState();
    addMachine(state, 'map', { x: 2, y: 3 }); // west of the position
    addConveyor(state, POS, 'east'); // the exit conveyor, fed by the machine

    expect(conveyorInSide(state, POS)).toBe('west');
    expect(machinePorts(state, POS).inSide).toBeNull(); // machinePorts ignores the machine neighbor
  });

  it('resolves the incoming side from an observable whose output feeds an existing exit conveyor', () => {
    const state = emptyState();
    addObservable(state, { x: 2, y: 3 }); // west of the position
    addConveyor(state, POS, 'east'); // the exit conveyor, fed by the observable

    expect(conveyorInSide(state, POS)).toBe('west');
  });
});

describe('inferConveyorDirection', () => {
  it('defaults to east when nothing feeds into the position', () => {
    const state = emptyState();

    expect(inferConveyorDirection(state, POS)).toBe('east');
  });

  it('continues the flow of the single conveyor feeding into the position', () => {
    const state = emptyState();
    addConveyor(state, { x: 3, y: 2 }, 'south'); // north of POS, feeding south into it

    expect(inferConveyorDirection(state, POS)).toBe('south');
  });

  it('falls back to the default next to a bare observable, which has no direction of its own', () => {
    const state = emptyState();
    addObservable(state, { x: 2, y: 3 }); // west of POS, but an observable never hints a direction

    expect(inferConveyorDirection(state, POS)).toBe('east');
  });

  it('ignores a neighbor that merely touches the position without feeding it', () => {
    const state = emptyState();
    addConveyor(state, { x: 4, y: 3 }, 'east'); // east of POS, pointing further away

    expect(inferConveyorDirection(state, POS)).toBe('east'); // falls back to the default
  });

  it('falls back to the default when two neighbors both feed in (ambiguous)', () => {
    const state = emptyState();
    addConveyor(state, { x: 2, y: 3 }, 'east'); // west -> in
    addConveyor(state, { x: 3, y: 2 }, 'south'); // north -> in

    expect(inferConveyorDirection(state, POS)).toBe('east');
  });

  it('ignores sinks, which have no direction of their own', () => {
    const state = emptyState();
    addSink(state, { x: 2, y: 3 });

    expect(inferConveyorDirection(state, POS)).toBe('east');
  });
});

describe('conveyorLanes', () => {
  it('returns an empty map for a grid with no conveyors', () => {
    const state = emptyState();

    expect(conveyorLanes(state)).toEqual({});
  });

  it('assigns the same lane to a connected chain of conveyors', () => {
    const state = emptyState();
    const a = addConveyor(state, { x: 1, y: 3 }, 'east');
    const b = addConveyor(state, { x: 2, y: 3 }, 'east');
    const c = addConveyor(state, { x: 3, y: 3 }, 'east');

    const lanes = conveyorLanes(state);

    expect(lanes[a.id]).toBe(lanes[b.id]);
    expect(lanes[b.id]).toBe(lanes[c.id]);
  });

  it('assigns different lanes to two unconnected chains', () => {
    const state = emptyState();
    const a = addConveyor(state, { x: 1, y: 3 }, 'east');
    const b = addConveyor(state, { x: 6, y: 6 }, 'east');

    const lanes = conveyorLanes(state);

    expect(lanes[a.id]).not.toBe(lanes[b.id]);
  });

  it('keeps the same lane through a single-in/single-out machine (not a fork or a merge)', () => {
    const state = emptyState();
    const a = addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds the machine
    addMachine(state, 'map', { x: 2, y: 3 });
    const c = addConveyor(state, { x: 3, y: 3 }, 'east'); // fed by the machine's output

    const lanes = conveyorLanes(state);

    expect(lanes[a.id]).toBe(lanes[c.id]);
  });

  it('keeps the same lane through two machines in a row', () => {
    const state = emptyState();
    const a = addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds the first machine
    addMachine(state, 'map', { x: 2, y: 3 });
    const bridge = addConveyor(state, { x: 3, y: 3 }, 'east'); // between the two machines
    addMachine(state, 'map', { x: 4, y: 3 });
    const c = addConveyor(state, { x: 5, y: 3 }, 'east'); // fed by the second machine's output

    const lanes = conveyorLanes(state);

    expect(lanes[a.id]).toBe(lanes[bridge.id]);
    expect(lanes[bridge.id]).toBe(lanes[c.id]);
  });

  it('assigns one lane to a merge, where two conveyors both feed a third', () => {
    const state = emptyState();
    const west = addConveyor(state, { x: 2, y: 3 }, 'east'); // feeds POS from the west
    const north = addConveyor(state, { x: 3, y: 2 }, 'south'); // feeds POS from the north
    const merged = addConveyor(state, POS, 'east');

    const lanes = conveyorLanes(state);

    expect(lanes[west.id]).toBe(lanes[merged.id]);
    expect(lanes[north.id]).toBe(lanes[merged.id]);
  });
});

describe('feederDirection', () => {
  it('returns null when nothing feeds into the position (no confident inference)', () => {
    const state = emptyState();

    expect(feederDirection(state, POS)).toBeNull();
  });

  it('returns the direction of the single feeding neighbor', () => {
    const state = emptyState();
    addConveyor(state, { x: 3, y: 2 }, 'south'); // north of POS, feeding south into it

    expect(feederDirection(state, POS)).toBe('south');
  });

  it('returns null when two neighbors both feed in (ambiguous) rather than picking one', () => {
    const state = emptyState();
    addConveyor(state, { x: 2, y: 3 }, 'east'); // west -> in
    addConveyor(state, { x: 3, y: 2 }, 'south'); // north -> in

    expect(feederDirection(state, POS)).toBeNull();
  });

  it('returns null for a neighbor that merely touches the position without feeding it', () => {
    const state = emptyState();
    addConveyor(state, { x: 4, y: 3 }, 'east'); // east of POS, pointing further away

    expect(feederDirection(state, POS)).toBeNull();
  });
});

describe('poweredConveyors', () => {
  it('powers nothing on an empty board', () => {
    const state = emptyState();

    expect(poweredConveyors(state)).toEqual(new Set());
  });

  it('powers every conveyor in a chain fed by a subscribed observable', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 });
    const a = addConveyor(state, { x: 1, y: 3 }, 'east');
    const b = addConveyor(state, { x: 2, y: 3 }, 'east');
    const c = addConveyor(state, { x: 3, y: 3 }, 'east');

    const powered = poweredConveyors(state);

    expect(powered).toEqual(new Set([a.id, b.id, c.id]));
  });

  it('powers nothing when the feeding observable is unsubscribed', () => {
    const state = emptyState();
    state.subscribed = false;
    addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');

    expect(poweredConveyors(state)).toEqual(new Set());
  });

  it('leaves an unrelated, disconnected chain unpowered', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    const stray = addConveyor(state, { x: 6, y: 6 }, 'east');

    expect(poweredConveyors(state).has(stray.id)).toBe(false);
  });

  it('powers both sides of a chain split by a machine, following through its output', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 });
    const before = addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds the machine
    addMachine(state, 'map', { x: 2, y: 3 });
    const after = addConveyor(state, { x: 3, y: 3 }, 'east'); // fed by the machine's output

    const powered = poweredConveyors(state);

    expect(powered.has(before.id)).toBe(true);
    expect(powered.has(after.id)).toBe(true);
  });

  it('powers straight through two machines built directly next to each other, with no conveyor between', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 });
    const before = addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds the first machine
    addMachine(state, 'map', { x: 2, y: 3 }, undefined, 'east');
    addMachine(state, 'map', { x: 3, y: 3 }, undefined, 'east'); // directly adjacent, no bridge conveyor
    const after = addConveyor(state, { x: 4, y: 3 }, 'east'); // fed by the second machine's output

    const powered = poweredConveyors(state);

    expect(powered.has(before.id)).toBe(true);
    expect(powered.has(after.id)).toBe(true);
  });

  it('does not power a chain feeding into a machine with no further output', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 });
    const before = addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds the machine, dead-ends there
    addMachine(state, 'map', { x: 2, y: 3 });

    expect(poweredConveyors(state)).toEqual(new Set([before.id]));
  });

  it('stops cleanly at a sink without erroring', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 });
    const a = addConveyor(state, { x: 1, y: 3 }, 'east');
    addSink(state, { x: 2, y: 3 });

    expect(() => poweredConveyors(state)).not.toThrow();
    expect(poweredConveyors(state)).toEqual(new Set([a.id]));
  });
});

describe('isBasePowered', () => {
  it('is false when nothing feeds the base', () => {
    const state = emptyState();
    state.base = { min: { x: 4, y: 4 }, max: { x: 6, y: 6 } };

    expect(isBasePowered(state)).toBe(false);
  });

  it('is true when the entry conveyor is reachable from a subscribed observable', () => {
    const state = emptyState();
    state.base = { min: { x: 4, y: 4 }, max: { x: 6, y: 6 } };
    addObservable(state, { x: 0, y: 4 });
    addConveyor(state, { x: 1, y: 4 }, 'east');
    addConveyor(state, { x: 2, y: 4 }, 'east');
    addConveyor(state, { x: 3, y: 4 }, 'east'); // points into the base at (4,4)

    expect(isBasePowered(state)).toBe(true);
  });

  it('is false when an entry conveyor exists but is not powered', () => {
    const state = emptyState();
    state.base = { min: { x: 4, y: 4 }, max: { x: 6, y: 6 } };
    addConveyor(state, { x: 3, y: 4 }, 'east');

    expect(isBasePowered(state)).toBe(false);
  });
});

describe('isObservableConnectedToBase', () => {
  it('returns false when no base entry conveyor exists', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');

    expect(isObservableConnectedToBase(state, observable)).toBe(false);
  });

  it('returns false when observable has no outgoing conveyor', () => {
    const state = emptyState();
    state.base = { min: { x: 4, y: 3 }, max: { x: 6, y: 5 } };
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(isObservableConnectedToBase(state, observable)).toBe(false);
  });

  it('returns true when a valid conveyor path connects observable to base entry conveyor', () => {
    const state = emptyState();
    state.base = { min: { x: 4, y: 3 }, max: { x: 6, y: 5 } };
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addConveyor(state, { x: 2, y: 3 }, 'east');
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(isObservableConnectedToBase(state, observable)).toBe(true);
  });

  it('returns false when conveyor path dead-ends before reaching entry conveyor', () => {
    const state = emptyState();
    state.base = { min: { x: 4, y: 3 }, max: { x: 6, y: 5 } };
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addConveyor(state, { x: 2, y: 3 }, 'east');

    expect(isObservableConnectedToBase(state, observable)).toBe(false);
  });

  it('returns false when path contains a cycle and never reaches entry conveyor', () => {
    const state = emptyState();
    state.base = { min: { x: 6, y: 3 }, max: { x: 8, y: 5 } };
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addConveyor(state, { x: 2, y: 3 }, 'south');
    addConveyor(state, { x: 2, y: 4 }, 'west');
    addConveyor(state, { x: 1, y: 4 }, 'north');

    expect(isObservableConnectedToBase(state, observable)).toBe(false);
  });

  it('returns true when path goes through a machine before reaching entry conveyor', () => {
    const state = emptyState();
    state.base = { min: { x: 5, y: 3 }, max: { x: 7, y: 5 } };
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'map', { x: 2, y: 3 });
    addConveyor(state, { x: 3, y: 3 }, 'east');
    addConveyor(state, { x: 4, y: 3 }, 'east');

    expect(isObservableConnectedToBase(state, observable)).toBe(true);
  });

  it('returns false when machine has no outgoing conveyor', () => {
    const state = emptyState();
    state.base = { min: { x: 4, y: 3 }, max: { x: 6, y: 5 } };
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'map', { x: 2, y: 3 });

    expect(isObservableConnectedToBase(state, observable)).toBe(false);
  });
});

describe('traceObservableChain', () => {
  it('reports no machines and no sink for an observable with nothing built yet', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 3 });

    expect(traceObservableChain(state, observable)).toEqual({
      machines: [],
      sink: null,
      joinedAt: null,
    });
  });

  it('finds the sink directly, with no machines, over a plain conveyor run', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    const sink = addSink(state, { x: 2, y: 3 });

    expect(traceObservableChain(state, observable)).toEqual({ machines: [], sink, joinedAt: null });
  });

  it('collects a machine encountered along the way, then the sink', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    const machine = addMachine(state, 'map', { x: 2, y: 3 });
    addConveyor(state, { x: 3, y: 3 }, 'east');
    const sink = addSink(state, { x: 4, y: 3 });

    expect(traceObservableChain(state, observable)).toEqual({
      machines: [machine],
      sink,
      joinedAt: null,
    });
  });

  it('reports the machine but no sink when the chain dead-ends after it', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    const machine = addMachine(state, 'map', { x: 2, y: 3 });

    expect(traceObservableChain(state, observable)).toEqual({
      machines: [machine],
      sink: null,
      joinedAt: null,
    });
  });
});

describe('traceUpstreamObservable', () => {
  it('returns undefined when nothing feeds the position', () => {
    const state = emptyState();

    expect(traceUpstreamObservable(state, { x: 3, y: 3 })).toBeUndefined();
  });

  it('finds the observable directly feeding a position over a plain conveyor run', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');

    expect(traceUpstreamObservable(state, { x: 2, y: 3 })).toBe(observable);
  });

  it('hops backward over an interposed machine to reach the observable', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 3 });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'map', { x: 2, y: 3 });
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(traceUpstreamObservable(state, { x: 4, y: 3 })).toBe(observable);
  });

  it('returns undefined when the chain dead-ends without an observable', () => {
    const state = emptyState();
    addConveyor(state, { x: 1, y: 3 }, 'east');

    expect(traceUpstreamObservable(state, { x: 2, y: 3 })).toBeUndefined();
  });
});

describe('traceReachableMaterials', () => {
  it('is empty when nothing feeds the position', () => {
    const state = emptyState();

    expect(traceReachableMaterials(state, { x: 3, y: 3 })).toEqual(new Set());
  });

  it("is the observable's own sequence, deduplicated, with no machines in between", () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 }, { sequence: ['carbon', 'iron', 'carbon'] });
    addConveyor(state, { x: 1, y: 3 }, 'east');

    expect(traceReachableMaterials(state, { x: 2, y: 3 })).toEqual(new Set(['carbon', 'iron']));
  });

  it('narrows to only the recipe output once a matching map sits upstream', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 }, { sequence: ['sand', 'iron'] });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'map', { x: 2, y: 3 }, 'makeGlass'); // sand -> glass
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(traceReachableMaterials(state, { x: 4, y: 3 })).toEqual(new Set(['glass']));
  });

  it("is empty once a map sits upstream whose recipe input can't ever arrive", () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 }, { sequence: ['iron'] });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'map', { x: 2, y: 3 }, 'makeGlass'); // only accepts sand
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(traceReachableMaterials(state, { x: 4, y: 3 })).toEqual(new Set());
  });

  it('narrows to the allow-list once a filter sits upstream', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 }, { sequence: ['carbon', 'iron', 'slag'] });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 3 }, ['carbon', 'iron']);
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(traceReachableMaterials(state, { x: 4, y: 3 })).toEqual(new Set(['carbon', 'iron']));
  });

  it("passes materials through a 'take' unchanged", () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 }, { sequence: ['carbon', 'iron'] });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'take', { x: 2, y: 3 }, 3);
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(traceReachableMaterials(state, { x: 4, y: 3 })).toEqual(new Set(['carbon', 'iron']));
  });

  it('is empty once an unconfigured map sits upstream, since it blocks every packet', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 }, { sequence: ['sand', 'iron'] });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'map', { x: 2, y: 3 }, null);
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(traceReachableMaterials(state, { x: 4, y: 3 })).toEqual(new Set());
  });

  it('is empty once an unconfigured filter sits upstream, since it blocks every packet', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 }, { sequence: ['carbon', 'iron'] });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 3 }, null);
    addConveyor(state, { x: 3, y: 3 }, 'east');

    expect(traceReachableMaterials(state, { x: 4, y: 3 })).toEqual(new Set());
  });

  it('composes multiple machines in observable-to-position flow order', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 3 }, { sequence: ['sand', 'iron', 'slag'] });
    addConveyor(state, { x: 1, y: 3 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 3 }, ['sand', 'slag']);
    addConveyor(state, { x: 3, y: 3 }, 'east');
    addMachine(state, 'map', { x: 4, y: 3 }, 'makeGlass'); // sand -> glass
    addConveyor(state, { x: 5, y: 3 }, 'east');

    // filter passes sand+slag through, map only accepts sand of those -> glass only
    expect(traceReachableMaterials(state, { x: 6, y: 3 })).toEqual(new Set(['glass']));
  });
});

describe('activeEntityIds', () => {
  it('returns empty set when not subscribed', () => {
    const state = emptyState();
    state.subscribed = false;
    addObservable(state, { x: 0, y: 1 });
    addConveyor(state, { x: 1, y: 1 }, 'east');

    expect(activeEntityIds(state).size).toBe(0);
  });

  it('includes observable, conveyors, and machines on active paths when subscribed', () => {
    const state = emptyState();
    state.subscribed = true;
    const src = addObservable(state, { x: 0, y: 1 });
    const c1 = addConveyor(state, { x: 1, y: 1 }, 'east');
    const m = addMachine(state, 'map', { x: 2, y: 1 });
    const c2 = addConveyor(state, { x: 3, y: 1 }, 'east');

    const active = activeEntityIds(state);

    expect(active.has(src.id)).toBe(true);
    expect(active.has(c1.id)).toBe(true);
    expect(active.has(m.id)).toBe(true);
    expect(active.has(c2.id)).toBe(true);
  });

  it('excludes entities not connected to any observable', () => {
    const state = emptyState();
    state.subscribed = true;
    addObservable(state, { x: 0, y: 1 });
    addConveyor(state, { x: 1, y: 1 }, 'east');
    const orphan = addConveyor(state, { x: 6, y: 3 }, 'east');

    const active = activeEntityIds(state);

    expect(active.has(orphan.id)).toBe(false);
  });
});

describe('reachableFromObservables', () => {
  it('includes an observable→conveyor→machine chain even when not subscribed', () => {
    const state = emptyState();
    state.subscribed = false;
    const src = addObservable(state, { x: 0, y: 1 });
    const c1 = addConveyor(state, { x: 1, y: 1 }, 'east');
    const m = addMachine(state, 'map', { x: 2, y: 1 });

    const reachable = reachableFromObservables(state);

    expect(reachable.has(src.id)).toBe(true);
    expect(reachable.has(c1.id)).toBe(true);
    expect(reachable.has(m.id)).toBe(true);
  });

  it('excludes a conveyor orphaned by a mid-chain redirect, regardless of subscription', () => {
    const state = emptyState();
    state.subscribed = false;
    addObservable(state, { x: 0, y: 0 });
    addConveyor(state, { x: 1, y: 0 }, 'south'); // B, will be redirected
    const orphan = addConveyor(state, { x: 1, y: 1 }, 'south'); // C, becomes orphaned
    redirectConveyor(state, { x: 1, y: 0 }, 'east');
    const terminal = addConveyor(state, { x: 2, y: 0 }, 'east'); // D, the real new terminal

    const reachable = reachableFromObservables(state);

    expect(reachable.has(orphan.id)).toBe(false);
    expect(reachable.has(terminal.id)).toBe(true);
  });

  it('is not gated on state.subscribed, unlike activeEntityIds', () => {
    const state = emptyState();
    state.subscribed = false;
    addObservable(state, { x: 0, y: 1 });
    addConveyor(state, { x: 1, y: 1 }, 'east');

    expect(reachableFromObservables(state).size).toBeGreaterThan(0);
    expect(activeEntityIds(state).size).toBe(0);
  });
});

describe('multi-input machines', () => {
  function zipWithBothStreams() {
    const state = emptyState();
    const machine = addMachine(state, 'zip', { x: 3, y: 2 }, undefined, 'east');
    const north = addObservable(state, { x: 3, y: 0 }, { sequence: ['iron'] });
    addConveyor(state, { x: 3, y: 1 }, 'south');
    const west = addObservable(state, { x: 1, y: 2 }, { sequence: ['carbon'] });
    addConveyor(state, { x: 2, y: 2 }, 'east');
    return { state, machine, north, west };
  }

  it('lists every feeding side in compass order, so ports map to sides predictably', () => {
    const { state, machine } = zipWithBothStreams();

    expect(machinePorts(state, machine.position).inSides).toEqual(['north', 'west']);
  });

  it('resolves the observable behind each input port', () => {
    const { state, machine, north, west } = zipWithBothStreams();

    expect(observableAtInput(state, machine, 0)).toBe(north);
    expect(observableAtInput(state, machine, 1)).toBe(west);
    expect(observableAtInput(state, machine, 2)).toBeUndefined();
  });

  it('ends the secondary stream at the join instead of duplicating everything downstream', () => {
    const { state, machine, north, west } = zipWithBothStreams();
    addConveyor(state, { x: 4, y: 2 }, 'east');
    const sink = addSink(state, { x: 5, y: 2 });

    expect(traceObservableChain(state, north)).toEqual({
      machines: [machine],
      sink,
      joinedAt: null,
    });
    expect(traceObservableChain(state, west)).toEqual({
      machines: [],
      sink: null,
      joinedAt: machine,
    });
  });

  it('flags a join still missing one of its streams', () => {
    const { state, machine } = zipWithBothStreams();
    expect(hasUnwiredInput(state, machine)).toBe(false);

    const halfWired = emptyState();
    const lonely = addMachine(halfWired, 'zip', { x: 3, y: 2 }, undefined, 'east');
    addConveyor(halfWired, { x: 2, y: 2 }, 'east');

    expect(hasUnwiredInput(halfWired, lonely)).toBe(true);
  });

  it('counts an observable wired straight into a join, with no conveyor in between', () => {
    const state = emptyState();
    const machine = addMachine(state, 'zip', { x: 3, y: 2 }, undefined, 'east');
    const north = addObservable(state, { x: 3, y: 1 });
    const west = addObservable(state, { x: 2, y: 2 });

    expect(machinePorts(state, machine.position).inSides).toEqual(['north', 'west']);
    expect(hasUnwiredInput(state, machine)).toBe(false);
    expect(machineInputPort(state, machine, north.position)).toBe(machine.inputs[0]);
    expect(machineInputPort(state, machine, west.position)).toBe(machine.inputs[1]);
  });
});

describe('tracing upstream past a branch', () => {
  function joinFedBy(north: MaterialId[], west: MaterialId[]) {
    const state = emptyState();
    addMachine(state, 'zip', { x: 3, y: 2 }, undefined, 'east');
    addObservable(state, { x: 3, y: 0 }, { sequence: north });
    addConveyor(state, { x: 3, y: 1 }, 'south');
    addObservable(state, { x: 1, y: 2 }, { sequence: west });
    addConveyor(state, { x: 2, y: 2 }, 'east');
    addConveyor(state, { x: 4, y: 2 }, 'east');
    return state;
  }

  function withTupleMap(state: SimState) {
    addMachine(state, 'map', { x: 5, y: 2 }, 'makeSteel', 'east');
    addConveyor(state, { x: 6, y: 2 }, 'east');
    return state;
  }

  it('unions both streams where two belts merge onto one cell', () => {
    const state = emptyState();
    addObservable(state, { x: 1, y: 0 }, { sequence: ['sand'] });
    addConveyor(state, { x: 1, y: 1 }, 'south');
    addObservable(state, { x: 3, y: 2 }, { sequence: ['iron'] });
    addConveyor(state, { x: 2, y: 2 }, 'west');

    expect(traceReachableMaterials(state, { x: 1, y: 2 })).toEqual(new Set(['sand', 'iron']));
  });

  it('finds the observable past a join whose other branch dead-ends', () => {
    const state = emptyState();
    addMachine(state, 'zip', { x: 3, y: 2 }, undefined, 'east');
    addConveyor(state, { x: 3, y: 1 }, 'south');
    const west = addObservable(state, { x: 1, y: 2 }, { sequence: ['carbon'] });
    addConveyor(state, { x: 2, y: 2 }, 'east');
    addConveyor(state, { x: 4, y: 2 }, 'east');

    expect(traceUpstreamObservable(state, { x: 5, y: 2 })).toBe(west);
  });

  it('reaches no material straight out of a join, since a tuple is not one', () => {
    const state = joinFedBy(['iron'], ['carbon']);

    expect(traceReachableMaterials(state, { x: 5, y: 2 })).toEqual(new Set());
  });

  it('reaches a tuple recipe only when the branches between them supply it', () => {
    const state = withTupleMap(joinFedBy(['iron'], ['carbon']));

    expect(traceReachableMaterials(state, { x: 7, y: 2 })).toEqual(new Set(['steel']));
  });

  it('reaches nothing when one branch cannot supply its half of the recipe', () => {
    const state = withTupleMap(joinFedBy(['iron'], ['iron']));

    expect(traceReachableMaterials(state, { x: 7, y: 2 })).toEqual(new Set());
  });

  it('reaches nothing through a tuple recipe with no join upstream to pack one', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 2 }, { sequence: ['iron', 'carbon'] });
    addConveyor(state, { x: 1, y: 2 }, 'east');
    addMachine(state, 'map', { x: 2, y: 2 }, 'makeSteel', 'east');
    addConveyor(state, { x: 3, y: 2 }, 'east');

    expect(traceReachableMaterials(state, { x: 4, y: 2 })).toEqual(new Set());
  });

  it('narrows a branch by its own filter before the join packs it', () => {
    function branchFilteredTo(allow: MaterialId[]) {
      const state = emptyState();
      addMachine(state, 'zip', { x: 3, y: 2 }, undefined, 'east');
      addObservable(state, { x: 3, y: 0 }, { sequence: ['iron', 'carbon'] });
      addMachine(state, 'filter', { x: 3, y: 1 }, allow, 'south');
      addObservable(state, { x: 1, y: 2 }, { sequence: ['carbon'] });
      addConveyor(state, { x: 2, y: 2 }, 'east');
      addConveyor(state, { x: 4, y: 2 }, 'east');
      return withTupleMap(state);
    }

    expect(traceReachableMaterials(branchFilteredTo(['iron', 'carbon']), { x: 7, y: 2 })).toEqual(
      new Set(['steel']),
    );
    expect(traceReachableMaterials(branchFilteredTo(['carbon']), { x: 7, y: 2 })).toEqual(
      new Set(),
    );
  });
});

describe('an operator slotted directly in front of an observable', () => {
  function observableThenOperator() {
    const state = emptyState();
    const observable = addObservable(state, { x: 1, y: 2 }, { sequence: ['carbon'] });
    const machine = addMachine(state, 'filter', { x: 2, y: 2 }, ['carbon'], 'east');
    addConveyor(state, { x: 3, y: 2 }, 'east');
    const sink = addSink(state, { x: 4, y: 2 });
    return { state, observable, machine, sink };
  }

  it('reads as wired up, not as a join still waiting for its stream', () => {
    const { state, machine } = observableThenOperator();

    expect(hasUnwiredInput(state, machine)).toBe(false);
  });

  it('belongs to the observable chain, exactly as it would behind a conveyor', () => {
    const { state, observable, machine, sink } = observableThenOperator();

    expect(traceObservableChain(state, observable)).toEqual({
      machines: [machine],
      sink,
      joinedAt: null,
    });
  });
});
