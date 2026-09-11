jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    profile: { upsert: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { ONBOARDING_STEPS, onboardingService, toOnboardingState } from './onboarding.service';

const userId = 'user-123';

function mockUser(profile: Record<string, unknown> | null, deletedAt: Date | null = null) {
  (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: userId, deletedAt, profile });
}

function upsertArgs() {
  return (prisma.profile.upsert as jest.Mock).mock.calls[0][0];
}

beforeEach(() => {
  jest.resetAllMocks();
  (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
});

describe('ONBOARDING_STEPS', () => {
  it('declara os quatro passos do checklist na ordem de apresentacao', () => {
    expect(ONBOARDING_STEPS).toEqual(['account', 'categories', 'transaction', 'budget']);
  });
});

describe('toOnboardingState', () => {
  it('devolve estado vazio quando o perfil ainda nao existe', () => {
    expect(toOnboardingState(null)).toEqual({
      completedSteps: [],
      completedAt: null,
      dismissedAt: null,
    });
  });

  it('devolve estado vazio quando o perfil veio de um select sem as colunas de onboarding', () => {
    expect(toOnboardingState({ })).toEqual({
      completedSteps: [],
      completedAt: null,
      dismissedAt: null,
    });
  });

  it('descarta passos desconhecidos gravados no banco', () => {
    const state = toOnboardingState({
      onboardingSteps: ['account', 'passo-legado', 'budget'],
      onboardingCompletedAt: null,
      onboardingDismissedAt: null,
    });

    expect(state.completedSteps).toEqual(['account', 'budget']);
  });

  it('preserva as datas de conclusao e dispensa', () => {
    const completedAt = new Date('2026-09-11T10:00:00.000Z');
    const dismissedAt = new Date('2026-09-11T11:00:00.000Z');

    expect(
      toOnboardingState({ onboardingSteps: [], onboardingCompletedAt: completedAt, onboardingDismissedAt: dismissedAt }),
    ).toEqual({ completedSteps: [], completedAt, dismissedAt });
  });
});

describe('completeStep', () => {
  it('acrescenta o passo aos ja concluidos, sem concluir o onboarding', async () => {
    mockUser({ onboardingSteps: ['account'], onboardingCompletedAt: null, onboardingDismissedAt: null });

    const state = await onboardingService.completeStep(userId, 'transaction');

    expect(state).toEqual({
      completedSteps: ['account', 'transaction'],
      completedAt: null,
      dismissedAt: null,
    });
    expect(upsertArgs()).toMatchObject({
      where: { userId },
      update: { onboardingSteps: ['account', 'transaction'] },
    });
  });

  it('marca onboardingCompletedAt quando o quarto passo e concluido', async () => {
    mockUser({
      onboardingSteps: ['account', 'categories', 'transaction'],
      onboardingCompletedAt: null,
      onboardingDismissedAt: null,
    });

    const state = await onboardingService.completeStep(userId, 'budget');

    expect(state?.completedSteps).toEqual(['account', 'categories', 'transaction', 'budget']);
    expect(state?.completedAt).toBeInstanceOf(Date);
    expect(upsertArgs().update.onboardingCompletedAt).toBeInstanceOf(Date);
  });

  it('e idempotente: repetir um passo ja concluido nao grava no banco', async () => {
    mockUser({ onboardingSteps: ['account'], onboardingCompletedAt: null, onboardingDismissedAt: null });

    const state = await onboardingService.completeStep(userId, 'account');

    expect(state?.completedSteps).toEqual(['account']);
    expect(prisma.profile.upsert).not.toHaveBeenCalled();
  });

  it('nao reescreve completedAt ao reconfirmar o ultimo passo', async () => {
    const completedAt = new Date('2026-09-10T08:00:00.000Z');
    mockUser({
      onboardingSteps: ['account', 'categories', 'transaction', 'budget'],
      onboardingCompletedAt: completedAt,
      onboardingDismissedAt: null,
    });

    const state = await onboardingService.completeStep(userId, 'budget');

    expect(state?.completedAt).toBe(completedAt);
    expect(prisma.profile.upsert).not.toHaveBeenCalled();
  });

  it('cria o perfil quando ele ainda nao existe', async () => {
    mockUser(null);

    const state = await onboardingService.completeStep(userId, 'account');

    expect(state?.completedSteps).toEqual(['account']);
    expect(upsertArgs()).toMatchObject({
      where: { userId },
      create: { userId, onboardingSteps: ['account'] },
    });
  });

  it('devolve null quando o usuario nao existe', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    expect(await onboardingService.completeStep(userId, 'account')).toBeNull();
    expect(prisma.profile.upsert).not.toHaveBeenCalled();
  });

  it('devolve null quando o usuario esta soft-deleted', async () => {
    mockUser({ onboardingSteps: [], onboardingCompletedAt: null, onboardingDismissedAt: null }, new Date());

    expect(await onboardingService.completeStep(userId, 'account')).toBeNull();
    expect(prisma.profile.upsert).not.toHaveBeenCalled();
  });
});

describe('dismiss', () => {
  it('grava a data de dispensa preservando os passos ja concluidos', async () => {
    mockUser({ onboardingSteps: ['account'], onboardingCompletedAt: null, onboardingDismissedAt: null });

    const state = await onboardingService.dismiss(userId);

    expect(state?.completedSteps).toEqual(['account']);
    expect(state?.dismissedAt).toBeInstanceOf(Date);
    expect(upsertArgs()).toMatchObject({ where: { userId } });
    expect(upsertArgs().update.onboardingDismissedAt).toBeInstanceOf(Date);
  });

  it('e idempotente: nao regrava a dispensa ja registrada', async () => {
    const dismissedAt = new Date('2026-09-10T08:00:00.000Z');
    mockUser({ onboardingSteps: [], onboardingCompletedAt: null, onboardingDismissedAt: dismissedAt });

    const state = await onboardingService.dismiss(userId);

    expect(state?.dismissedAt).toBe(dismissedAt);
    expect(prisma.profile.upsert).not.toHaveBeenCalled();
  });

  it('devolve null quando o usuario esta soft-deleted', async () => {
    mockUser({ onboardingSteps: [], onboardingCompletedAt: null, onboardingDismissedAt: null }, new Date());

    expect(await onboardingService.dismiss(userId)).toBeNull();
    expect(prisma.profile.upsert).not.toHaveBeenCalled();
  });
});
