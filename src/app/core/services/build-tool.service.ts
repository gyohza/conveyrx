import { Injectable, signal } from '@angular/core';
import type { CreationKind } from '@sim/content/creation-kinds';
import type { MachineKind } from '@sim/core/entities';
import type { GridPos } from '@sim/core/types';

export type ToolId = MachineKind | CreationKind;

@Injectable({ providedIn: 'root' })
export class BuildToolService {
  readonly selectedCell = signal<GridPos | null>(null);

  deselect(): void {
    this.selectedCell.set(null);
  }

  selectCell(pos: GridPos | null): void {
    this.selectedCell.set(pos);
  }
}
