jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));

import { notifyUser } from '../../lib/notify-user';
import { GoalAlertService } from './goal-alert.service';

const service = new GoalAlertService();

beforeEach(() => {
  jest.resetAllMocks();
  (notifyUser as jest.Mock).mockResolvedValue(undefined);
});

describe('GoalAlertService.notifyGoalReached', () => {
  it('dispara notifyUser com os dados do evento goal-reached', async () => {
    await service.notifyGoalReached('user-1', { id: 'g1', name: 'Reserva de emergencia', targetAmount: '10000' });

    expect(notifyUser).toHaveBeenCalledWith('user-1', {
      templateKey: 'goal-reached',
      templateData: { goalName: 'Reserva de emergencia', targetAmount: 10000 },
      subject: 'Meta "Reserva de emergencia" atingida!',
      fallbackBody: 'Parabens! Voce atingiu sua meta "Reserva de emergencia" no valor de R$ 10000.',
      idempotencyKey: 'goal-reached:user-1:g1',
    });
  });
});
