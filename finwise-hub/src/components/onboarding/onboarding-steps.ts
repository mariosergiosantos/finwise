import type { OnboardingStep } from "@/hooks/useAuth";

export interface OnboardingStepMeta {
  /** Texto da linha no checklist. */
  title: string;
  /** Titulo do painel do wizard. */
  heading: string;
  /** Subtitulo do painel do wizard. */
  description: string;
}

export const ONBOARDING_STEP_META: Record<OnboardingStep, OnboardingStepMeta> = {
  account: {
    title: "Cadastre sua primeira conta",
    heading: "Onde está seu dinheiro?",
    description: "Cadastre a conta ou o cartão que você mais usa. Se quiser, informe quanto há nela hoje.",
  },
  categories: {
    title: "Conheça suas categorias",
    heading: "Suas categorias já estão prontas",
    description: "O FinWise já vem com categorias organizadas pela regra 50-30-20. Depois você pode trocar os percentuais na Análise e o tipo das categorias em Configurações.",
  },
  transaction: {
    title: "Lance sua primeira transação",
    heading: "Registre um lançamento",
    description: "Pode ser um gasto de hoje ou o salário do mês. É assim que o dashboard ganha vida.",
  },
  budget: {
    title: "Defina seu primeiro orçamento",
    heading: "Quanto você quer gastar por mês?",
    description: "Escolha uma categoria e um limite mensal. O FinWise avisa quando você chegar perto dele.",
  },
};
