import { formatDate } from '../email/format';
import { DEFAULT_TRIAL_PLAN_NAME, type TrialStartedTemplateData } from '../trial-started.template';

export function trialStartedShortTemplate(data: TrialStartedTemplateData): { body: string } {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  return {
    body: `FinWise: seu trial ${planName} começou e vai até ${formatDate(data.trialEndsAt)}. Aproveite os recursos premium!`,
  };
}
