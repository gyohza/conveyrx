import {
  Component,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
  type AfterViewInit,
  type OnDestroy,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const PANEL_SIZE_CLASSES = {
  md: 'max-w-lg',
  xl: 'max-w-5xl',
} as const;

export type ModalDialogSize = keyof typeof PANEL_SIZE_CLASSES;

let nextTitleId = 0;

/**
 * A modal shell that owns the three things a bare `role="dialog"` div gets wrong: focus starts
 * inside it, Tab cannot leave it, and everything behind it is `inert` so assistive tech cannot
 * wander into the game underneath.
 *
 * Hand-rolled rather than native `<dialog showModal()>` because jsdom 28 ships `HTMLDialogElement`
 * without `showModal`/`close`, so the native route would throw in every spec and leave the trap
 * itself untestable.
 */
@Component({
  selector: 'app-modal-dialog',
  template: `
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        data-testid="backdrop"
        tabindex="-1"
        aria-label="Close dialog"
        class="absolute inset-0 cursor-default bg-black/70 backdrop-blur-sm"
        (click)="dismissed.emit()"
      ></button>
      <div
        #panel
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        tabindex="-1"
        class="relative flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        [class]="panelSizeClass()"
      >
        <div class="flex shrink-0 items-center justify-between border-b border-slate-800 px-6 py-4">
          <h2 [id]="titleId" class="text-xl font-bold text-slate-100">{{ heading() }}</h2>
          <button
            type="button"
            aria-label="Close"
            class="cursor-pointer rounded-md px-2 py-1 text-slate-400 hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none"
            (click)="dismissed.emit()"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <ng-content />
        </div>
      </div>
    </div>
  `,
  host: {
    '(document:keydown.escape)': 'dismissed.emit()',
    '(document:keydown.tab)': 'onTab($event, false)',
    '(document:keydown.shift.tab)': 'onTab($event, true)',
  },
})
export class ModalDialogComponent implements AfterViewInit, OnDestroy {
  readonly heading = input.required<string>();
  readonly size = input<ModalDialogSize>('md');
  readonly dismissed = output<void>();

  protected readonly titleId = `modal-dialog-title-${nextTitleId++}`;

  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly previouslyFocused = this.document.activeElement;
  private readonly inerted: HTMLElement[] = [];

  ngAfterViewInit(): void {
    this.inertBackground();
    (this.focusable()[0] ?? this.panel().nativeElement).focus();
  }

  ngOnDestroy(): void {
    for (const element of this.inerted) element.removeAttribute('inert');
    this.inerted.length = 0;
    const restoreTo = this.previouslyFocused;
    if (restoreTo instanceof HTMLElement && restoreTo.isConnected) restoreTo.focus();
  }

  protected panelSizeClass(): string {
    return PANEL_SIZE_CLASSES[this.size()];
  }

  protected onTab(event: Event, backwards: boolean): void {
    const focusable = this.focusable();
    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = this.document.activeElement;
    const edge = backwards ? first : last;
    if (active === edge || !this.panel().nativeElement.contains(active)) {
      event.preventDefault();
      (backwards ? last : first).focus();
    }
  }

  private focusable(): HTMLElement[] {
    return [...this.panel().nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
  }

  /**
   * Siblings of the host rather than a named container: every overlay in `app.html` is a sibling of
   * the app shell, so this inerts the game *and* the other overlays without either side knowing the
   * other's markup.
   */
  private inertBackground(): void {
    const siblings = this.host.nativeElement.parentElement?.children ?? [];
    for (const sibling of siblings) {
      if (sibling === this.host.nativeElement || !(sibling instanceof HTMLElement)) continue;
      if (sibling.hasAttribute('inert')) continue;
      sibling.setAttribute('inert', '');
      this.inerted.push(sibling);
    }
  }
}
