import { Injectable, computed, inject, signal } from '@angular/core';
import {
  declareAllSources,
  sourceVarName,
  subVarName,
  subscribeStatement,
  unsubscribeStatement,
} from '@render/rx-codegen';
import type { EntityId } from '@sim/core/types';
import { SimEngineService } from './sim-engine.service';

@Injectable({ providedIn: 'root' })
export class RxLogService {
  private readonly engine = inject(SimEngineService);
  private readonly declarationsSignal = signal('');
  private readonly activitySignal = signal<string[]>([]);
  private readonly everSubscribed = new Set<EntityId>();

  readonly code = computed(() => {
    const activity = this.activitySignal();
    const declarations = this.declarationsSignal();
    return activity.length === 0 ? declarations : `${declarations}\n\n${activity.join('\n')}`;
  });

  constructor() {
    this.reset();
    this.engine.layoutChanged.subscribe(() => this.reset());
    this.engine.sourceSubscriptionChanged.subscribe(({ subscribed }) => this.logToggle(subscribed));
  }

  private reset(): void {
    this.declarationsSignal.set(declareAllSources(this.engine.state()));
    this.activitySignal.set([]);
    this.everSubscribed.clear();
  }

  /** One shared `.subscribe()`/`.unsubscribe()` call fans out to every source currently on the board. */
  private logToggle(subscribed: boolean): void {
    const state = this.engine.state();
    const lines = Object.values(state.sources).map((source) => {
      if (subscribed) {
        const line = subscribeStatement(
          state,
          source,
          sourceVarName(state, source),
          subVarName(state, source),
          !this.everSubscribed.has(source.id),
        );
        this.everSubscribed.add(source.id);
        return line;
      }
      return unsubscribeStatement(subVarName(state, source));
    });

    this.activitySignal.update((prev) => [...prev, ...lines]);
  }
}
