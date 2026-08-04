import type {
  ConveyorEntity,
  FilterConfig,
  MachineEntity,
  MachineKind,
  MapConfig,
  SourceYield,
  SinkEntity,
  SinkType,
  ObservableEntity,
} from '../core/entities';
import { machineInputCount } from '../content/machine-defs';
import { makeSource } from '../content/sources';
import { findSource } from '../core/grid';
import { createPort } from '../core/port';
import type { SimState } from '../core/state';
import type { Direction, GridPos } from '../core/types';
import type { Packet, PacketMaterial } from '../core/packet';
import type { MaterialId } from '../content/materials';
import { DEPOSIT_METHOD_NAME } from '../content/treasury';
import type { SellMethodName } from '../content/market';
import type { RecipeId } from '../content/recipes';
import type { CreationKind } from '../content/creation-kinds';

export function emptyState(width = 8, height = 4, cash = 100): SimState {
  return {
    tick: 0,
    nextPacketId: 1,
    nextEntityId: 1,
    grid: { width, height },
    machines: {},
    conveyors: {},
    observables: {},
    sinks: {},
    subjects: {},
    packets: {},
    sources: [],
    economy: { cash, research: 0, peakCash: cash, saleCount: 0, materialSaleCounts: {} },
    flags: {
      everPlacedFilter: false,
      everPlacedTake: false,
      everPlacedFrom: false,
      everPlacedInterval: false,
      everPlacedSubject: false,
    },
    appliedExpansions: [],
    evalOrder: [],
    base: { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } },
    subscriber: {
      functions: { next: [DEPOSIT_METHOD_NAME], error: [], complete: [] },
      revealedColumns: ['next'],
      committedDirection: null,
    },
    subscribed: true,
  };
}

function deriveYields(sequence: MaterialId[]): SourceYield[] {
  const weights = new Map<MaterialId, number>();
  for (const material of sequence) weights.set(material, (weights.get(material) ?? 0) + 1);
  return [...weights].map(([material, weight]) => ({ material, weight }));
}

const DEFAULT_YIELDS: SourceYield[] = [{ material: 'carbon', weight: 1 }];

export function addObservable(
  state: SimState,
  pos: GridPos,
  opts?: {
    kind?: CreationKind;
    sequence?: MaterialId[];
    slots?: number;
    yields?: SourceYield[];
    periodTicks?: number;
    outputCapacity?: number;
  },
): ObservableEntity {
  const kind = opts?.kind ?? 'from';
  const sequence = opts?.sequence ?? [];
  const yields = opts?.yields ?? (sequence.length > 0 ? deriveYields(sequence) : DEFAULT_YIELDS);
  if (!findSource(state, pos)) state.sources.push(makeSource(pos, yields));
  const observable: ObservableEntity = {
    id: state.nextEntityId++,
    position: pos,
    kind,
    sequence,
    slotCosts: Array.from({ length: opts?.slots ?? 0 }, () => 1),
    yields,
    periodTicks: opts?.periodTicks ?? null,
    cursor: 0,
    ticksSinceLastSpawn: 0,
    completed: false,
    completesTo: null,
    output: createPort(opts?.outputCapacity ?? 1),
  };
  state.observables[observable.id] = observable;
  return observable;
}

export function addSink(
  state: SimState,
  pos: GridPos,
  opts?: { sinkType?: SinkType; capacity?: number },
): SinkEntity {
  const sink: SinkEntity = {
    id: state.nextEntityId++,
    position: pos,
    sinkType: opts?.sinkType ?? 'cash',
    input: createPort(opts?.capacity ?? 4),
  };
  state.sinks[sink.id] = sink;
  return sink;
}

export function addConveyor(state: SimState, pos: GridPos, direction: Direction): ConveyorEntity {
  const conveyor: ConveyorEntity = {
    id: state.nextEntityId++,
    position: pos,
    direction,
    slot: null,
  };
  state.conveyors[conveyor.id] = conveyor;
  return conveyor;
}

/** Pass `null` explicitly to build an unconfigured machine (omit the arg for the usual test default). */
export function addMachine(
  state: SimState,
  kind: MachineKind,
  pos: GridPos,
  config?: RecipeId | SellMethodName | MaterialId[] | number | null,
  pipeDirection?: Direction,
): MachineEntity {
  const id = state.nextEntityId++;
  const inputCount = machineInputCount(kind);
  const base = {
    id,
    position: pos,
    inputs: Array.from({ length: inputCount }, () => createPort(1)),
    outputs: [createPort(1)],
    pipeDirection,
  };
  let machine: MachineEntity;
  if (kind === 'zip') {
    machine = { ...base, internal: undefined, kind };
  } else if (kind === 'combineLatest') {
    machine = {
      ...base,
      kind,
      internal: {
        latest: Array.from({ length: inputCount }, () => null),
        nextPort: 0,
        wasSubscribed: false,
      },
    };
  } else if (kind === 'map') {
    machine = {
      ...base,
      internal: undefined,
      kind,
      config:
        config === null ? null : ({ recipeId: (config as RecipeId) ?? 'makeGlass' } as MapConfig),
    };
  } else if (kind === 'switchMap') {
    machine = {
      ...base,
      kind,
      config: typeof config === 'string' ? { method: config as SellMethodName } : null,
      internal: { pending: null },
    };
  } else if (kind === 'takeUntil') {
    machine = {
      ...base,
      internal: undefined,
      kind,
      config: typeof config === 'number' ? { subjectId: config } : null,
    };
  } else if (kind === 'filter') {
    machine = {
      ...base,
      internal: undefined,
      kind,
      config:
        config === null
          ? null
          : ({ allow: (config as MaterialId[]) ?? ['carbon'] } as FilterConfig),
    };
  } else {
    machine = {
      ...base,
      kind,
      config: config === null ? null : { count: (config as number) ?? 1 },
      internal: { passed: 0, observableWasSubscribed: false },
    };
  }
  state.machines[machine.id] = machine;
  return machine;
}

export function addPacket<M extends PacketMaterial = 'carbon'>(
  state: SimState,
  material: M = 'carbon' as M,
): Packet & { material: M } {
  const packet = { id: state.nextPacketId++, material, bornTick: 0 } as Packet & { material: M };
  state.packets[packet.id] = packet;
  return packet;
}
