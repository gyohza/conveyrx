import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SubscriptionErrorBannerComponent } from './subscription-error-banner.component';
import { SimEngineService } from '@app/core/services/sim-engine.service';

const THROWN = 'sellIron cannot sell a sand packet';

function raise(engine: SimEngineService): void {
  engine.events.next([
    { type: 'subscriptionErrored', packetId: 1, material: 'sand', message: THROWN, report: THROWN },
  ]);
}

describe('SubscriptionErrorBannerComponent', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows nothing while the subscription is healthy', () => {
    const fixture = TestBed.createComponent(SubscriptionErrorBannerComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('names the throw that ended the subscription', () => {
    const engine = TestBed.inject(SimEngineService);
    const fixture = TestBed.createComponent(SubscriptionErrorBannerComponent);
    raise(engine);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(THROWN);
  });

  it('announces the failure to assistive technology as it happens', () => {
    const engine = TestBed.inject(SimEngineService);
    const fixture = TestBed.createComponent(SubscriptionErrorBannerComponent);
    raise(engine);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('gets out of the way when dismissed', () => {
    const engine = TestBed.inject(SimEngineService);
    const fixture = TestBed.createComponent(SubscriptionErrorBannerComponent);
    raise(engine);
    fixture.detectChanges();

    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });
});
