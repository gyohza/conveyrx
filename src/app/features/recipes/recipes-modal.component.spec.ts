import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { RecipesModalComponent } from './recipes-modal.component';
import { UiStateService } from '@app/core/services/ui-state.service';

function render() {
  const fixture = TestBed.createComponent(RecipesModalComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

function tabs(el: HTMLElement): HTMLButtonElement[] {
  return [...el.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
}

describe('RecipesModalComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.inject(UiStateService).recipesModalOpen.set(true);
  });

  it('opens inside the shared modal shell so it inherits the focus trap', () => {
    const dialog = render().el.querySelector('[role="dialog"]');

    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.contains(document.activeElement)).toBe(true);
  });

  it('offers exactly two tabs with the first one selected', () => {
    const [first, second] = tabs(render().el);

    expect(first.getAttribute('aria-selected')).toBe('true');
    expect(second.getAttribute('aria-selected')).toBe('false');
    expect(first.tabIndex).toBe(0);
    expect(second.tabIndex).toBe(-1);
  });

  it('shows the recipe cards first and the full chart only once its tab is chosen', () => {
    const { fixture, el } = render();

    expect(el.querySelector('app-recipe-list')).not.toBeNull();
    expect(el.querySelector('app-recipe-chart')).toBeNull();

    tabs(el)[1].click();
    fixture.detectChanges();

    expect(el.querySelector('app-recipe-chart')).not.toBeNull();
    expect(el.querySelector('app-recipe-list')).toBeNull();
  });

  it('labels the visible panel with the tab that controls it', () => {
    const { el } = render();
    const panel = el.querySelector('[role="tabpanel"]');

    expect(panel?.getAttribute('aria-labelledby')).toBe(tabs(el)[0].id);
    expect(tabs(el)[0].getAttribute('aria-controls')).toBe(panel?.id);
  });

  it('moves between tabs with the arrow keys, wrapping at the ends', () => {
    const { fixture, el } = render();

    tabs(el)[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(tabs(el)[1].getAttribute('aria-selected')).toBe('true');

    tabs(el)[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(tabs(el)[0].getAttribute('aria-selected')).toBe('true');

    tabs(el)[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(tabs(el)[1].getAttribute('aria-selected')).toBe('true');
  });

  it('closes through the shared shell', () => {
    const ui = TestBed.inject(UiStateService);
    const { el } = render();

    el.querySelector<HTMLButtonElement>('[aria-label="Close"]')?.click();

    expect(ui.recipesModalOpen()).toBe(false);
  });
});
