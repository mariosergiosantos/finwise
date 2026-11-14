import { formatDateTime } from '../email/format';
import { DEFAULT_TRIAL_PLAN_NAME } from '../trial-started.template';
import type { TrialEndingTemplateData } from '../trial-ending.template';

export function trialEndingShortTemplate(data: TrialEndingTemplateData): { body: string } {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  return {
    body: `FinWise: seu teste grátis do ${planName} termina em ${formatDateTime(data.trialEndsAt)}. Assine em Configurações > Plano para manter os recursos.`,
  };
}
