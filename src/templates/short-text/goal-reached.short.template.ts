import type { GoalReachedTemplateData } from '../goal-reached.template';

function formatCurrency(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export function goalReachedShortTemplate(data: GoalReachedTemplateData): { body: string } {
  return {
    body: `Parabens! Voce atingiu sua meta "${data.goalName}" (R$ ${formatCurrency(data.targetAmount)}) no FinWise.`,
  };
}
