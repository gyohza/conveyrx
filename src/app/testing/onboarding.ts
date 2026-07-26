import { MILESTONES } from '@app/content/milestones';
import type { OnboardingService } from '@app/core/services/onboarding.service';

/** Dismisses every milestone that precedes `id`, so `id` becomes the active one once triggered. */
export function skipMilestonesBefore(onboarding: OnboardingService, id: string): void {
  for (const milestone of MILESTONES) {
    if (milestone.id === id) break;
    onboarding.dismiss(milestone.id);
  }
}
