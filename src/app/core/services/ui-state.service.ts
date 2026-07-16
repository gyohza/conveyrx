import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { GridPos } from '@sim/core/types';

@Injectable({ providedIn: 'root' })
export class UiStateService {
  readonly tutorialLogOpen = signal(false);
  readonly hoveredPos = signal<GridPos | null>(null);
  readonly rxSidebarOpen = signal(true);
  /** A confirmed reset request — the game canvas plays a dissolve transition before actually resetting. */
  readonly resetRequested = new Subject<void>();
}
