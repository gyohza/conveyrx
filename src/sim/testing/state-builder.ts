import type {
  ConveyorEntity,
  FilterConfig,
  MachineEntity,
  MachineKind,
  MapConfig,
  MineYield,
  SinkEntity,
  SinkType,
  SourceEntity,
} from '../core/entities';
import { computeEvalOrder } from '../core/eval-order';
import { createPort } from '../core/port';
import type { SimState } from '../core/state';
import type { Direction, GridPos } from '../core/types';
import type { Packet } from '../core/packet';
import type { MaterialId } from '../content/materials';
import { SELL_METHOD_NAMES } from '../content/market';
import type { RecipeId } from '../content/recipes';
import type { SourceKind } from '../content/source-kinds';

export function emptyState(width = 8, height = 4, cash = 100): SimState {
  return {
    tick: 0,
    nextPacketId: 1,
    nextEntityId: 1,
    grid: { width, height },
    machines: {},
    conveyors: {},
    sources: {},
    sinks: {},
    packets: {},
    mines: [],
    economy: { cash, research: 0, peakCash: cash, saleCount: 0, materialSaleCounts: {} },
    flags: { everPlacedFilter: false },
    evalOrder: [],
    base: { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } },
    subscriber: {
      functions: { next: [...SELL_METHOD_NAMES], error: [], complete: [] },
      revealedColumns: ['next'],
      committedDirection: null,
    },
    subscribed: true,
  };
}

function deriveYields(sequence: MaterialId[]): MineYield[] {
  const weights = new Map<MaterialId, number>();
  for (const material of sequence) weights.set(material, (weights.get(material) ?? 0) + 1);
  return [...weights].map(([material, weight]) => ({ material, weight }));
}

const DEFAULT_FROM_YIELDS: MineYield[] = [{ material: 'carbon', weight: 1 }];

export function addSource(
  state: SimState,
  pos: GridPos,
  opts?: {
    kind?: SourceKind;
    sequence?: MaterialId[];
    yields?: MineYield[];
    outputCapacity?: number;
  },
): SourceEntity {
  const kind = opts?.kind ?? 'from';
  const sequence = opts?.sequence ?? [];
  const yields =
    opts?.yields ??
    (kind === 'from' ? (sequence.length > 0 ? deriveYields(sequence) : DEFAULT_FROM_YIELDS) : []);
  const source: SourceEntity = {
    id: state.nextEntityId++,
    position: pos,
    kind,
    sequence,
    slotCosts: [],
    yields,
    cursor: 0,
    ticksSinceLastSpawn: 0,
    output: createPort(opts?.outputCapacity ?? 1),
  };
  state.sources[source.id] = source;
  return source;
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
  config?: RecipeId | MaterialId[] | number | null,
  pipeDirection?: Direction,
): MachineEntity {
  const id = state.nextEntityId++;
  const base = {
    id,
    position: pos,
    inputs: [createPort(1)],
    outputs: [createPort(1)],
    pipeDirection,
  };
  let machine: MachineEntity;
  if (kind === 'map') {
    machine = {
      ...base,
      internal: undefined,
      kind,
      config:
        config === null ? null : ({ recipeId: (config as RecipeId) ?? 'makeGlass' } as MapConfig),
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
      internal: { passed: 0, sourceWasSubscribed: false },
    };
  }
  state.machines[machine.id] = machine;
  return machine;
}

export function addPacket<M extends MaterialId = 'carbon'>(
  state: SimState,
  material: M = 'carbon' as M,
): Packet & { material: M } {
  const packet = { id: state.nextPacketId++, material, bornTick: 0 } as Packet & { material: M };
  state.packets[packet.id] = packet;
  return packet;
}

export function refreshEvalOrder(state: SimState): void {
  state.evalOrder = computeEvalOrder(state);
}
