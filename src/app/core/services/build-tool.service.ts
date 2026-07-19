import { Injectable, signal } from '@angular/core';
import type { GridPos } from '@sim/core/types';

export type ToolId = 'map' | 'filter' | 'take' | 'of' | 'from' | 'erase';

/**
 * Only these can ever be armed via `select()` — build tools (`of`/`from`/`map`/`filter`/`take`)
 * are drag-only: placing them never goes through an armed "selected tool" state at all, so a
 * plain click or hotkey press on their toolbar button must do nothing.
 */
const ARMABLE_TOOLS = new Set<ToolId>(['erase']);

@Injectable({ providedIn: 'root' })
export class BuildToolService {
  readonly tool = signal<ToolId | null>(null);
  readonly selectedCell = signal<GridPos | null>(null);

  select(tool: ToolId): void {
    if (!ARMABLE_TOOLS.has(tool)) return;
    this.tool.update((current) => (current === tool ? null : tool));
    this.selectedCell.set(null);
  }

  deselect(): void {
    this.tool.set(null);
    this.selectedCell.set(null);
  }

  selectCell(pos: GridPos | null): void {
    this.selectedCell.set(pos);
  }
}
