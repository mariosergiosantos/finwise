jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserById: jest.fn(),
}));

jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn().mockResolvedValue(undefined) },
}));

import { getInternalUserById } from '../../lib/auth-service.client';
import { notificationServiceClient } from '../../lib/notification-service.client';
import { GoalAlertService } from './goal-alert.service';

const service = new GoalAlertService();

beforeEach(() => {
  jest.resetAllMocks();
});

describe('GoalAlertService.notifyGoalReached', () => {
  it('envia e-mail de meta atingida com idempotencyKey por meta', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });

    await service.notifyGoalReached('user-1', { id: 'g1', name: 'Reserva de emergencia', targetAmount: '10000' });

    expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith({
      recipient: 'user@example.com',
      templateKey: 'goal-reached',
      templateData: { goalName: 'Reserva de emergencia', targetAmount: 10000 },
      subject: 'Meta "Reserva de emergencia" atingida!',
      fallbackBody: 'Parabens! Voce atingiu sua meta "Reserva de emergencia" no valor de R$ 10000.',
      idempotencyKey: 'goal-reached:user-1:g1',
    });
  });

  it('nao notifica quando o usuario nao tem e-mail cadastrado', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue(null);

    await service.notifyGoalReached('user-1', { id: 'g1', name: 'Reserva', targetAmount: 1000 });

    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });
});
