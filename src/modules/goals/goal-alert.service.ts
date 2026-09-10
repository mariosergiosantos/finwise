import { getInternalUserById } from '../../lib/auth-service.client';
import { notificationServiceClient } from '../../lib/notification-service.client';

export type GoalReachedInput = {
  id: string;
  name: string;
  targetAmount: unknown;
};

export class GoalAlertService {
  async notifyGoalReached(userId: string, goal: GoalReachedInput): Promise<void> {
    const user = await getInternalUserById(userId);
    if (!user?.email) return;

    const targetAmount = Number(goal.targetAmount);

    await notificationServiceClient.sendTransactionalEmail({
      recipient: user.email,
      templateKey: 'goal-reached',
      templateData: { goalName: goal.name, targetAmount },
      subject: `Meta "${goal.name}" atingida!`,
      fallbackBody: `Parabens! Voce atingiu sua meta "${goal.name}" no valor de R$ ${targetAmount}.`,
      idempotencyKey: `goal-reached:${userId}:${goal.id}`,
    });
  }
}

export const goalAlertService = new GoalAlertService();
