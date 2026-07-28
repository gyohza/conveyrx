import { Injectable, computed, inject, signal } from '@angular/core';
import {
  declareAllObservables,
  feedsAnotherStream,
  observableVarName,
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
    this.engine.subscriptionChanged.subscribe(({ subscribed }) => this.logToggle(subscribed));
  }

  private reset(): void {
    this.declarationsSignal.set(declareAllObservables(this.engine.state()));
    this.activitySignal.set([]);
    this.everSubscribed.clear();
  }

  /**
   * One shared `.subscribe()`/`.unsubscribe()` call fans out to every observable currently on the
   * board — except one folded into a join, which `zipWith` subscribes to internally.
   */
  private logToggle(subscribed: boolean): void {
    const state = this.engine.state();
    const lines = Object.values(state.observables)
      .filter((observable) => !feedsAnotherStream(state, observable))
      .map((observable) => {
        if (subscribed) {
          const line = subscribeStatement(
            state,
            observable,
            observableVarName(state, observable),
            subVarName(state, observable),
            !this.everSubscribed.has(observable.id),
          );
          this.everSubscribed.add(observable.id);
          return line;
        }
        return unsubscribeStatement(subVarName(state, observable));
      });

    this.activitySignal.update((prev) => [...prev, ...lines]);
  }
}
