import type { TrialStartedTemplateData } from '../trial-started.template';

export function trialStartedShortTemplate(data: TrialStartedTemplateData): { body: string } {
  return {
    body: `FinWise: seu trial Pro comecou e vai ate ${data.trialEndsAt}. Aproveite os recursos premium!`,
  };
}
