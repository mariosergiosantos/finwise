import { formatDate } from '../email/format';
import type { PlanChangedTemplateData } from '../plan-changed.template';

export function planChangedShortTemplate(data: PlanChangedTemplateData): { body: string } {
  return {
    body: `FinWise: seu plano mudou de ${data.previousPlanName} para ${data.newPlanName} em ${formatDate(data.effectiveDate)}.`,
  };
}
