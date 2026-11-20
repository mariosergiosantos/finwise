import { formatDateTime } from '../email/format';
import { DEFAULT_TRIAL_PLAN_NAME } from '../trial-started.template';
import type { TrialEndedTemplateData } from '../trial-ended.template';

export function trialEndedShortTemplate(data: TrialEndedTemplateData): { body: string } {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  return {
    body: `FinWise: seu teste grátis do ${planName} terminou em ${formatDateTime(data.trialEndsAt)} e a conta voltou ao Gratuito. Assine em Configurações > Plano para recuperar os recursos.`,
  };
}
