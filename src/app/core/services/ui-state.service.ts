import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { SubscriberColumn } from '@sim/core/subscriber';
import type { GridPos } from '@sim/core/types';

export interface FunctionPickerTarget {
  column: SubscriberColumn;
  pos: GridPos;
}

@Injectable({ providedIn: 'root' })
export class UiStateService {
  readonly tutorialLogOpen = signal(false);
  readonly hoveredPos = signal<GridPos | null>(null);
  readonly rxSidebarOpen = signal(true);
  /** A confirmed reset request — the game canvas plays a dissolve transition before actually resetting. */
  readonly resetRequested = new Subject<void>();
  /** Non-null while the function inventory picker is open for a specific empty "+" slot. */
  readonly functionPicker = signal<FunctionPickerTarget | null>(null);
}
