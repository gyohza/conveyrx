import { Component, inject, signal } from '@angular/core';
import { OnboardingService } from '@app/core/services/onboarding.service';
import { UiStateService } from '@app/core/services/ui-state.service';
import { ModalDialogComponent } from '@app/shared/modal-dialog.component';

@Component({
  selector: 'app-tutorial-log',
  imports: [ModalDialogComponent],
  template: `
    <app-modal-dialog heading="Tutorials" (dismissed)="ui.tutorialLogOpen.set(false)">
      <ul class="space-y-2">
        @for (milestone of onboarding.log(); track milestone.id) {
          <li class="rounded-lg border border-slate-700 bg-slate-800/60">
            <button
              type="button"
              [attr.data-milestone-id]="milestone.id"
              [attr.aria-expanded]="expandedId() === milestone.id"
              [attr.aria-controls]="panelId(milestone.id)"
              [attr.aria-label]="milestone.seen ? null : milestone.title + ' (unread)'"
              class="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-100 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none"
              (click)="toggle(milestone.id)"
            >
              {{ milestone.title }}
              @if (!milestone.seen) {
                <span
                  data-testid="unseen-badge"
                  class="rounded-full bg-sky-500 px-2 py-0.5 text-xs text-sky-950"
                  >new</span
                >
              }
            </button>
            @if (expandedId() === milestone.id) {
              <p
                [id]="panelId(milestone.id)"
                class="px-3 pb-3 text-sm leading-relaxed text-slate-300"
              >
                {{ milestone.body }}
              </p>
            }
          </li>
        }
      </ul>
    </app-modal-dialog>
  `,
})
export class TutorialLogComponent {
  protected readonly ui = inject(UiStateService);
  protected readonly onboarding = inject(OnboardingService);
  protected readonly expandedId = signal<string | null>(null);

  protected panelId(milestoneId: string): string {
    return `tutorial-log-panel-${milestoneId}`;
  }

  protected toggle(id: string): void {
    this.expandedId.update((current) => (current === id ? null : id));
    this.onboarding.dismiss(id);
  }
}
