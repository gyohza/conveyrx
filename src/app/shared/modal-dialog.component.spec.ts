import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ModalDialogComponent } from './modal-dialog.component';

@Component({
  imports: [ModalDialogComponent],
  template: `
    @if (open()) {
      <app-modal-dialog heading="Recipes" (dismissed)="open.set(false)">
        <button type="button" data-testid="first">First</button>
        <button type="button" data-testid="last">Last</button>
      </app-modal-dialog>
    }
    <button type="button" data-testid="opener">Open</button>
  `,
})
class HostComponent {
  readonly open = signal(true);
}

function setup() {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  const el: HTMLElement = fixture.nativeElement;
  return {
    fixture,
    el,
    dialog: () => el.querySelector('[role="dialog"]') as HTMLElement,
    query: (testId: string) => el.querySelector(`[data-testid="${testId}"]`) as HTMLElement,
  };
}

describe('ModalDialogComponent', () => {
  it('labels the dialog with its own heading', () => {
    const { el, dialog } = setup();

    const labelledBy = dialog().getAttribute('aria-labelledby');
    expect(dialog().getAttribute('aria-modal')).toBe('true');
    expect(el.querySelector(`#${labelledBy}`)?.textContent).toContain('Recipes');
  });

  it('moves focus into the dialog on open, so the keyboard starts inside it', () => {
    const { dialog } = setup();

    expect(dialog().contains(document.activeElement)).toBe(true);
  });

  it('restores focus to whatever was focused before it opened', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();

    const { fixture } = setup();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();

    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('wraps Tab from the last focusable element back to the close button', () => {
    const { el, query } = setup();
    query('last').focus();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

    expect(document.activeElement).toBe(el.querySelector('[aria-label="Close"]'));
  });

  it('wraps Shift+Tab from the close button back to the last focusable element', () => {
    const { el, query } = setup();
    (el.querySelector('[aria-label="Close"]') as HTMLElement).focus();

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
    );

    expect(document.activeElement).toBe(query('last'));
  });

  it('pulls focus back in if it somehow escaped the panel', () => {
    const { el, query } = setup();
    query('opener').focus();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

    expect(document.activeElement).toBe(el.querySelector('[aria-label="Close"]'));
  });

  it('dismisses on escape', () => {
    const { fixture } = setup();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('dismisses on a backdrop click but not on a click inside the panel', () => {
    const { fixture, el, query } = setup();

    query('first').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);

    (el.querySelector('[data-testid="backdrop"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('gives the close button a text alternative and hides the glyph from assistive tech', () => {
    const { el } = setup();

    const close = el.querySelector('[aria-label="Close"]') as HTMLElement;
    expect(close.tagName).toBe('BUTTON');
    expect(close.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('inerts the rest of the page while open and releases it on close', () => {
    const { fixture, query } = setup();
    const opener = query('opener');

    expect(opener.hasAttribute('inert')).toBe(true);

    fixture.componentInstance.open.set(false);
    fixture.detectChanges();

    expect(opener.hasAttribute('inert')).toBe(false);
  });
});
