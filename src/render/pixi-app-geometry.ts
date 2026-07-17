import type { Direction, GridPos, GridRect } from '@sim/core/types';
import type { SubscriberBoxEdge } from './pixi-app';

export function directionBetween(from: GridPos, to: GridPos): Direction | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return null;
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : dy > 0 ? 'south' : 'north';
}

export function edgeAxis(edge: SubscriberBoxEdge): 'x' | 'y' {
  return edge === 'east' ? 'x' : 'y';
}

export function cellAtLocalPoint(
  local: { x: number; y: number },
  gridSize: { width: number; height: number },
  cellSize: number,
): GridPos | null {
  const pos = { x: Math.floor(local.x / cellSize), y: Math.floor(local.y / cellSize) };
  const inside = pos.x >= 0 && pos.y >= 0 && pos.x < gridSize.width && pos.y < gridSize.height;
  return inside ? pos : null;
}

/**
 * Hit-tests a raw pixel point against the Subscriber box's east/north/south wall lines (not
 * cells), with a small tolerance for grabbing. The west wall isn't draggable — columns always
 * anchor to the box's fixed west edge, so growing that way has no meaning in the current model.
 */
export function hitWallAt(
  point: { x: number; y: number },
  rect: GridRect | null,
  cellSize: number,
  tolerance: number,
): SubscriberBoxEdge | null {
  if (!rect) return null;
  const eastX = (rect.max.x + 1) * cellSize;
  const northY = rect.min.y * cellSize;
  const southY = (rect.max.y + 1) * cellSize;
  const westX = rect.min.x * cellSize;
  const withinVerticalSpan = point.y >= northY - tolerance && point.y <= southY + tolerance;
  const withinHorizontalSpan = point.x >= westX - tolerance && point.x <= eastX + tolerance;
  if (withinVerticalSpan && Math.abs(point.x - eastX) <= tolerance) return 'east';
  if (withinHorizontalSpan && Math.abs(point.y - northY) <= tolerance) return 'north';
  if (withinHorizontalSpan && Math.abs(point.y - southY) <= tolerance) return 'south';
  return null;
}

export function edgeValue(rect: GridRect, edge: SubscriberBoxEdge): number {
  const axis = edgeAxis(edge);
  const isMax = edge === 'east' || edge === 'south';
  return isMax ? rect.max[axis] : rect.min[axis];
}

export function targetCellFromPoint(
  point: { x: number; y: number },
  axis: 'x' | 'y',
  cellSize: number,
): number {
  return Math.floor((axis === 'x' ? point.x : point.y) / cellSize);
}
