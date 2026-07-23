import { Component, computed, inject } from '@angular/core';
import { renderMiniMarkdown } from './mini-markdown';
import { OnboardingService } from '@app/core/services/onboarding.service';

@Component({
  selector: 'app-notice-toast',
  template: `
    @if (milestone(); as milestone) {
      <div
        class="pointer-events-auto fixed right-4 bottom-4 z-40 w-80 max-w-[calc(100vw-16px)] rounded-xl border border-sky-800/60 bg-slate-900/95 p-3 shadow-xl backdrop-blur-sm"
        role="status"
        aria-live="polite"
      >
        <p
          class="text-sm font-semibold text-sky-300"
          [innerHTML]="renderMarkdown(milestone.title)"
        ></p>
        <p
          class="mt-1 text-sm leading-snug text-slate-300"
          [innerHTML]="renderMarkdown(milestone.body)"
        ></p>
        @if (milestone.link; as link) {
          <a
            [href]="link.url"
            target="_blank"
            rel="noopener"
            class="mt-2 inline-block text-xs text-sky-400 hover:text-sky-300 hover:underline"
          >
            {{ link.label }} ↗
          </a>
        }
        @if (!milestone.autoCompleteWhen) {
          <div class="mt-2 flex justify-end">
            <button
              type="button"
              class="cursor-pointer rounded-md bg-sky-500 px-2.5 py-1 text-xs font-semibold text-sky-950 hover:bg-sky-400"
              (click)="onboarding.dismiss(milestone.id)"
            >
              Got it
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class NoticeToastComponent {
  protected readonly onboarding = inject(OnboardingService);
  protected readonly renderMarkdown = renderMiniMarkdown;

  protected readonly milestone = computed(() => {
    const active = this.onboarding.active();
    return active && active.intensity === 'notice' ? active : null;
  });
}
