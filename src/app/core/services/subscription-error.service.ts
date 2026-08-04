import { Service, computed, inject, signal } from '@angular/core';
import { SimEngineService } from './sim-engine.service';

/**
 * The standing fault an unhandled throw in the Subscriber leaves behind. It has to outlive the tick
 * that raised it because the teardown it caused does too: the board sits dead until the player
 * either fixes what fed the throw or subscribes again, and until then the cause stays on screen.
 */
@Service()
export class SubscriptionErrorService {
  private readonly engine = inject(SimEngineService);
  private readonly messageSignal = signal<string | null>(null);
  private readonly dismissed = signal(false);

  readonly message = this.messageSignal.asReadonly();
  readonly bannerVisible = computed(() => this.messageSignal() !== null && !this.dismissed());

  constructor() {
    this.engine.events.subscribe((events) => {
      const errored = events.find((event) => event.type === 'subscriptionErrored');
      if (errored) this.raise(errored.message);
    });
    this.engine.subscriptionChanged.subscribe(({ subscribed }) => {
      if (subscribed) this.clear();
    });
    this.engine.layoutChanged.subscribe(() => this.clear());
  }

  dismiss(): void {
    this.dismissed.set(true);
  }

  private raise(message: string): void {
    this.messageSignal.set(message);
    this.dismissed.set(false);
  }

  private clear(): void {
    this.messageSignal.set(null);
    this.dismissed.set(false);
  }
}
