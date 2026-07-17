import { findBaseEntryConveyor, isInsideBase, stepBaseEdge } from './base';
import type { ConveyorEntity } from './entities';
import { findEntityAt, inBounds } from './grid';
import type { SimState } from './state';
import { translate } from './types';
import type { GridPos, GridRect } from './types';

export type SubscriberColumn = 'next' | 'error' | 'complete';
export type SubscriberFunctionKind = 'sell';

/** Display order, left to right — independent of the order columns were revealed in. */
export const SUBSCRIBER_COLUMNS: readonly SubscriberColumn[] = ['next', 'error', 'complete'];

export interface SubscriberBox {
  functions: Record<SubscriberColumn, SubscriberFunctionKind[]>;
  /** Columns 'error' and 'complete' start hidden; 'next' is always present. */
  revealedColumns: SubscriberColumn[];
}

export function createSubscriberBox(): SubscriberBox {
  return { functions: { next: [], error: [], complete: [] }, revealedColumns: ['next'] };
}

export type SubscriberSlotState = 'filled' | 'next-empty' | 'blank';

/** A column always shows exactly one clickable "+" immediately below its own last function. */
export function subscriberSlotState(
  box: SubscriberBox,
  column: SubscriberColumn,
  row: number,
): SubscriberSlotState {
  const len = box.functions[column].length;
  if (row < len) return 'filled';
  if (row === len) return 'next-empty';
  return 'blank';
}

/** Maps a grid cell inside the base rect to the column/row it represents, or null outside it. */
export function subscriberSlotAt(
  box: SubscriberBox,
  base: GridRect,
  pos: GridPos,
): { column: SubscriberColumn; row: number } | null {
  const row = pos.y - base.min.y;
  const columnIndex = pos.x - base.min.x;
  if (row < 0 || columnIndex < 0) return null;
  const displayed = SUBSCRIBER_COLUMNS.filter((c) => box.revealedColumns.includes(c));
  const column = displayed[columnIndex];
  return column ? { column, row } : null;
}

export interface SubscriberSlotInfo {
  column: SubscriberColumn;
  row: number;
  state: SubscriberSlotState;
}

/** Combines {@link subscriberSlotAt} and {@link subscriberSlotState} for a single click site. */
export function subscriberSlotInfo(
  box: SubscriberBox,
  base: GridRect,
  pos: GridPos,
): SubscriberSlotInfo | null {
  const at = subscriberSlotAt(box, base, pos);
  return at ? { ...at, state: subscriberSlotState(box, at.column, at.row) } : null;
}

/** The next column revealing would add, in fixed left-to-right order — null once all 3 are shown. */
export function nextRevealableColumn(box: SubscriberBox): SubscriberColumn | null {
  return SUBSCRIBER_COLUMNS.find((c) => !box.revealedColumns.includes(c)) ?? null;
}

/** The conveyor with an open end, pre-placement — the "pipe terminal" that renders as a plug. */
export function danglingConveyor(state: SimState): ConveyorEntity | null {
  if (state.base) return null;
  for (const conveyor of Object.values(state.conveyors)) {
    const target = translate(conveyor.position, conveyor.direction);
    if (inBounds(state, target) && !findEntityAt(state, target)) return conveyor;
  }
  return null;
}

/**
 * The empty cell a dangling pipe end points into, pre-placement — where the "set up subscription"
 * CTA renders and where the Subscriber gets placed when it's clicked. Null once placed.
 */
export function danglingConveyorTarget(state: SimState): GridPos | null {
  const conveyor = danglingConveyor(state);
  return conveyor ? translate(conveyor.position, conveyor.direction) : null;
}

/**
 * Everywhere a click should be routed to the Subscriber instead of the normal build/paint flow:
 * the placed box itself, and whichever of the two subscription CTAs currently applies — "set up
 * subscription" pre-placement, or "plug in"/"pull plug" (the base entry conveyor) once it exists.
 * The box's own walls are a separate, pixel-space drag gesture handled outside this region check
 * (see pixi-app.ts's wall hit-test), the same way it was before columns existed.
 */
export function isSubscriberRegion(state: SimState, pos: GridPos): boolean {
  if (isInsideBase(state.base, pos)) return true;
  if (state.base === null) {
    const target = danglingConveyorTarget(state);
    return target !== null && target.x === pos.x && target.y === pos.y;
  }
  const entry = findBaseEntryConveyor(state);
  return entry !== undefined && entry.position.x === pos.x && entry.position.y === pos.y;
}

/**
 * Reveals the next hidden column, in fixed left-to-right order ('error' before 'complete') —
 * grows the base rect one cell east, reusing `stepBaseEdge`'s existing bounds/obstacle checks.
 */
export function revealSubscriberColumn(state: SimState, column: SubscriberColumn): boolean {
  const box = state.subscriber;
  if (!box || box.revealedColumns.includes(column)) return false;
  const priorIndex = SUBSCRIBER_COLUMNS.indexOf(column) - 1;
  if (priorIndex >= 0 && !box.revealedColumns.includes(SUBSCRIBER_COLUMNS[priorIndex])) {
    return false;
  }
  if (!stepBaseEdge(state, 'east', 1)) return false;
  box.revealedColumns.push(column);
  return true;
}

/**
 * Appends a function to the bottom of `column`, within the box's current height — the box itself
 * only grows taller by dragging its north/south walls (see pixi-app.ts), never as a side effect
 * of adding a function, so every revealed column always shares the same available height.
 */
export function addSubscriberFunction(
  state: SimState,
  column: SubscriberColumn,
  kind: SubscriberFunctionKind,
): boolean {
  const box = state.subscriber;
  const base = state.base;
  if (!box || !base || !box.revealedColumns.includes(column)) return false;
  const height = base.max.y - base.min.y + 1;
  if (box.functions[column].length >= height) return false;
  box.functions[column].push(kind);
  return true;
}
