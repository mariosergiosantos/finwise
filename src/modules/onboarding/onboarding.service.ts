import { prisma } from '../../lib/prisma';

/**
 * Passos do checklist "Primeiros passos" exibido ao usuario novo no finwise-hub,
 * na ordem em que sao apresentados.
 */
export const ONBOARDING_STEPS = ['account', 'categories', 'transaction', 'budget'] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export type OnboardingState = {
  completedSteps: OnboardingStep[];
  completedAt: Date | null;
  dismissedAt: Date | null;
};

type OnboardingProfileFields = {
  onboardingSteps?: string[] | null;
  onboardingCompletedAt?: Date | null;
  onboardingDismissedAt?: Date | null;
};

function isOnboardingStep(value: string): value is OnboardingStep {
  return (ONBOARDING_STEPS as readonly string[]).includes(value);
}

/**
 * Converte as colunas de onboarding do `Profile` no formato exposto pela API.
 * Tolera perfil ausente e perfil carregado por um `select` que nao pediu as
 * colunas de onboarding; passos desconhecidos — de uma versao anterior do
 * checklist — sao descartados para nao inflar o progresso.
 */
export function toOnboardingState(profile: OnboardingProfileFields | null | undefined): OnboardingState {
  return {
    completedSteps: (profile?.onboardingSteps ?? []).filter(isOnboardingStep),
    completedAt: profile?.onboardingCompletedAt ?? null,
    dismissedAt: profile?.onboardingDismissedAt ?? null,
  };
}

class OnboardingService {
  private async getProfile(userId: string): Promise<OnboardingProfileFields | null | undefined> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        deletedAt: true,
        profile: {
          select: { onboardingSteps: true, onboardingCompletedAt: true, onboardingDismissedAt: true },
        },
      },
    });

    if (!user || user.deletedAt) {
      return undefined;
    }

    return user.profile;
  }

  /**
   * Marca um passo como concluido. Idempotente: repetir um passo ja concluido
   * devolve o estado atual sem escrever no banco. Concluir o ultimo passo
   * pendente carimba `onboardingCompletedAt`.
   */
  async completeStep(userId: string, step: OnboardingStep): Promise<OnboardingState | null> {
    const profile = await this.getProfile(userId);

    if (profile === undefined) {
      return null;
    }

    const current = toOnboardingState(profile);

    if (current.completedSteps.includes(step)) {
      return current;
    }

    const completedSteps = [...current.completedSteps, step];
    const isComplete = ONBOARDING_STEPS.every((candidate) => completedSteps.includes(candidate));
    const completedAt = isComplete ? (current.completedAt ?? new Date()) : current.completedAt;

    await prisma.profile.upsert({
      where: { userId },
      create: { userId, onboardingSteps: completedSteps, onboardingCompletedAt: completedAt },
      update: { onboardingSteps: completedSteps, onboardingCompletedAt: completedAt },
    });

    return { ...current, completedSteps, completedAt };
  }

  /**
   * Dispensa o checklist. Idempotente: uma dispensa ja registrada e preservada,
   * para que a data original continue valendo.
   */
  async dismiss(userId: string): Promise<OnboardingState | null> {
    const profile = await this.getProfile(userId);

    if (profile === undefined) {
      return null;
    }

    const current = toOnboardingState(profile);

    if (current.dismissedAt) {
      return current;
    }

    const dismissedAt = new Date();

    await prisma.profile.upsert({
      where: { userId },
      create: { userId, onboardingSteps: current.completedSteps, onboardingDismissedAt: dismissedAt },
      update: { onboardingDismissedAt: dismissedAt },
    });

    return { ...current, dismissedAt };
  }
}

export const onboardingService = new OnboardingService();
