import { formatMoney } from '../email/format';
import type { GoalReachedTemplateData } from '../goal-reached.template';

export function goalReachedShortTemplate(data: GoalReachedTemplateData): { body: string } {
  return {
    body: `Parabéns! Você atingiu sua meta "${data.goalName}" (${formatMoney(data.targetAmount)}) no FinWise.`,
  };
}
