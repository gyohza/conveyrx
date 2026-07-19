import type { MineSpec } from './entities';
import type { SimState } from './state';
import { samePos } from './types';
import type { EntityId, GridPos } from './types';

export interface EntityRef {
  kind: 'source' | 'sink' | 'machine' | 'conveyor';
  id: EntityId;
}

export function inBounds(state: SimState, pos: GridPos): boolean {
  return pos.x >= 0 && pos.y >= 0 && pos.x < state.grid.width && pos.y < state.grid.height;
}

export function findMine(state: SimState, pos: GridPos): MineSpec | undefined {
  return state.mines.find((mine) => samePos(mine.position, pos));
}

export function findEntityAt(state: SimState, pos: GridPos): EntityRef | undefined {
  for (const source of Object.values(state.sources)) {
    if (samePos(source.position, pos)) return { kind: 'source', id: source.id };
  }
  for (const sink of Object.values(state.sinks)) {
    if (samePos(sink.position, pos)) return { kind: 'sink', id: sink.id };
  }
  for (const machine of Object.values(state.machines)) {
    if (samePos(machine.position, pos)) return { kind: 'machine', id: machine.id };
  }
  for (const conveyor of Object.values(state.conveyors)) {
    if (samePos(conveyor.position, pos)) return { kind: 'conveyor', id: conveyor.id };
  }
  return undefined;
}
