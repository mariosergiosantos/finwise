jest.mock('../../lib/prisma', () => ({
  prisma: {
    userSubscription: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
  },
}));

jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));

// O service só usa o rótulo dos planos; o billing.service real abriria Redis e eventos.
jest.mock('./billing.service', () => ({
  TRIAL_PLAN_LABEL: { PRO: 'Pro', FAMILY: 'Família' },
}));

import { prisma } from '../../lib/prisma';
import { notifyUser } from '../../lib/notify-user';
import { sendTrialEndingReminders, TRIAL_REMINDER_WINDOW_MS } from './trial-reminder.service';

const findMany = prisma.userSubscription.findMany as jest.Mock;
const updateMany = prisma.userSubscription.updateMany as jest.Mock;
const notify = notifyUser as jest.Mock;

const now = new Date('2026-11-14T12:00:00.000Z');
const endsIn36h = new Date('2026-11-16T00:00:00.000Z');

function subscription(overrides: Record<string, unknown> = {}) {
  return { id: 'sub-1', userId: 'user-1', trialEndsAt: endsIn36h, plan: { type: 'PRO' }, ...overrides };
}

beforeEach(() => {
  jest.clearAllMocks();
  updateMany.mockResolvedValue({ count: 1 });
});

describe('sendTrialEndingReminders', () => {
  it('busca só testes ativos que acabam nas próximas 48h e ainda não foram avisados', async () => {
    findMany.mockResolvedValue([]);

    await sendTrialEndingReminders(now);

    expect(findMany).toHaveBeenCalledWith({
      where: {
        status: 'TRIAL',
        trialEndingNotifiedAt: null,
        trialEndsAt: { gt: now, lte: new Date(now.getTime() + TRIAL_REMINDER_WINDOW_MS) },
      },
      select: { id: true, userId: true, trialEndsAt: true, plan: { select: { type: true } } },
    });
  });

  it('reivindica a assinatura e envia o e-mail com o plano e a data de fim', async () => {
    findMany.mockResolvedValue([subscription()]);

    const sent = await sendTrialEndingReminders(now);

    expect(sent).toBe(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'sub-1', status: 'TRIAL', trialEndingNotifiedAt: null },
      data: { trialEndingNotifiedAt: now },
    });
    expect(notify).toHaveBeenCalledWith('user-1', expect.objectContaining({
      templateKey: 'trial-ending',
      templateData: { trialEndsAt: endsIn36h.toISOString(), planName: 'Pro' },
      subject: 'Seu teste grátis do Pro acaba em breve',
      idempotencyKey: `trial-ending:user-1:${endsIn36h.toISOString()}`,
    }));
  });

  it('usa o rótulo do Família no teste do Família', async () => {
    findMany.mockResolvedValue([subscription({ plan: { type: 'FAMILY' } })]);

    await sendTrialEndingReminders(now);

    expect(notify).toHaveBeenCalledWith('user-1', expect.objectContaining({
      subject: 'Seu teste grátis do Família acaba em breve',
      templateData: expect.objectContaining({ planName: 'Família' }),
    }));
  });

  it('cai para o rótulo do Pro se o plano não tiver rótulo de teste', async () => {
    findMany.mockResolvedValue([subscription({ plan: { type: 'FREE' } })]);

    await sendTrialEndingReminders(now);

    expect(notify).toHaveBeenCalledWith('user-1', expect.objectContaining({ subject: 'Seu teste grátis do Pro acaba em breve' }));
  });

  it('não envia quando outra réplica já reivindicou a assinatura', async () => {
    findMany.mockResolvedValue([subscription(), subscription({ id: 'sub-2', userId: 'user-2' })]);
    updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });

    const sent = await sendTrialEndingReminders(now);

    expect(sent).toBe(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('user-2', expect.anything());
  });

  it('ignora linha sem data de fim, sem reivindicar nem enviar', async () => {
    findMany.mockResolvedValue([subscription({ trialEndsAt: null })]);

    await expect(sendTrialEndingReminders(now)).resolves.toBe(0);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('sem candidatos não envia nada', async () => {
    findMany.mockResolvedValue([]);

    await expect(sendTrialEndingReminders(now)).resolves.toBe(0);
    expect(updateMany).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('usa a hora atual quando não recebe uma', async () => {
    findMany.mockResolvedValue([]);
    await sendTrialEndingReminders();
    expect(findMany).toHaveBeenCalled();
  });
});
