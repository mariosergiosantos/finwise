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
import { sendTrialEndedNotices, sendTrialEndingReminders, TRIAL_ENDED_WINDOW_MS, TRIAL_REMINDER_WINDOW_MS } from './trial-reminder.service';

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

describe('sendTrialEndedNotices', () => {
  const endedYesterday = new Date('2026-11-13T12:00:00.000Z');

  beforeEach(() => {
    (prisma as any).familyMember = { findMany: jest.fn().mockResolvedValue([]) };
  });

  const familyFindMany = () => (prisma as any).familyMember.findMany as jest.Mock;

  it('busca quem teve teste, que acabou na última semana, e já está no Gratuito (ou com o teste vencido ainda sem leitura) e não foi avisado', async () => {
    findMany.mockResolvedValue([]);

    await sendTrialEndedNotices(now);

    const where = findMany.mock.calls[0][0].where;
    expect(where.hadTrial).toBe(true);
    expect(where.trialEndedNotifiedAt).toBeNull();
    expect(where.trialEndsAt).toEqual({ gt: new Date(now.getTime() - TRIAL_ENDED_WINDOW_MS), lte: now });
    // Quem assinou (plano pago e ativo) não entra: nem o Gratuito nem TRIAL.
    expect(where.OR).toEqual([{ status: 'TRIAL' }, { plan: { type: 'FREE' } }]);
  });

  it('reivindica a assinatura e envia o e-mail "seu teste terminou" com plano e data', async () => {
    findMany.mockResolvedValue([subscription({ trialEndsAt: endedYesterday })]);

    const sent = await sendTrialEndedNotices(now);

    expect(sent).toBe(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'sub-1', trialEndedNotifiedAt: null },
      data: { trialEndedNotifiedAt: now },
    });
    expect(notify).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        templateKey: 'trial-ended',
        templateData: { trialEndsAt: endedYesterday.toISOString(), planName: 'Pro' },
        idempotencyKey: `trial-ended:user-1:${endedYesterday.toISOString()}`,
      }),
    );
  });

  // Quem herda o plano da família não "voltou ao Gratuito": o e-mail estaria errado.
  it('não avisa quem é membro ativo de uma família', async () => {
    findMany.mockResolvedValue([subscription({ trialEndsAt: endedYesterday }), subscription({ id: 'sub-2', userId: 'user-2', trialEndsAt: endedYesterday })]);
    familyFindMany().mockResolvedValue([{ userId: 'user-2' }]);

    const sent = await sendTrialEndedNotices(now);

    expect(sent).toBe(1);
    expect(familyFindMany()).toHaveBeenCalledWith({
      where: { userId: { in: ['user-1', 'user-2'] }, status: 'ACTIVE' },
      select: { userId: true },
    });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toBe('user-1');
  });

  it('não envia quando outra réplica já reivindicou', async () => {
    findMany.mockResolvedValue([subscription({ trialEndsAt: endedYesterday })]);
    updateMany.mockResolvedValue({ count: 0 });

    expect(await sendTrialEndedNotices(now)).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it('sem candidatos não consulta família nem envia', async () => {
    findMany.mockResolvedValue([]);

    expect(await sendTrialEndedNotices(now)).toBe(0);
    expect(familyFindMany()).not.toHaveBeenCalled();
  });
});
