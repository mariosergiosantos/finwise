import { DEFAULT_TRIAL_PLAN_NAME, type TrialStartedTemplateData } from '../trial-started.template';

export function trialStartedShortTemplate(data: TrialStartedTemplateData): { body: string } {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  return {
    body: `FinWise: seu trial ${planName} comecou e vai ate ${data.trialEndsAt}. Aproveite os recursos premium!`,
  };
}
