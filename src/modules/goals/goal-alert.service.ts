import { notifyUser } from '../../lib/notify-user';

export type GoalReachedInput = {
  id: string;
  name: string;
  targetAmount: unknown;
};

export class GoalAlertService {
  async notifyGoalReached(userId: string, goal: GoalReachedInput): Promise<void> {
    const targetAmount = Number(goal.targetAmount);

    await notifyUser(userId, {
      templateKey: 'goal-reached',
      templateData: { goalName: goal.name, targetAmount },
      subject: `Meta "${goal.name}" atingida!`,
      fallbackBody: `Parabens! Voce atingiu sua meta "${goal.name}" no valor de R$ ${targetAmount}.`,
      idempotencyKey: `goal-reached:${userId}:${goal.id}`,
    });
  }
}

export const goalAlertService = new GoalAlertService();
