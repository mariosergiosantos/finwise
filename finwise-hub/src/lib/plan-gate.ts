import { ApiError } from "@/lib/api";

/** Status que o backend usa quando a funcionalidade não faz parte do plano do usuário. */
const PAYMENT_REQUIRED = 402;
/** Mesmo limite do retry padrão do TanStack Query. */
const MAX_RETRIES = 3;

export const UPGRADE_PATH = "/settings?tab=plan";

export function isUpgradeRequiredError(error: unknown): boolean {
  return error instanceof ApiError && error.status === PAYMENT_REQUIRED;
}

interface PlanCarrier {
  currentPlan?: { features?: Array<{ featureKey: string }> } | null;
}

/**
 * O plano do usuário inclui a funcionalidade? Serve para mostrar o convite de upgrade
 * ANTES de a pessoa preencher um fluxo que vai ser recusado. Sem informação de plano
 * responde `true`: na dúvida não bloqueia, e a palavra final continua sendo do backend.
 */
export function hasPlanFeature(user: PlanCarrier | null | undefined, featureKey: string): boolean {
  const features = user?.currentPlan?.features;
  if (!features) return true;
  return features.some((feature) => feature.featureKey === featureKey);
}

/** O que o limite conta, no singular e no plural, para montar a frase do aviso. */
const LIMIT_NOUNS: Record<string, { one: string; many: string; period?: string }> = {
  transactions_per_month: { one: "transação", many: "transações", period: " neste mês" },
  budgets_active: { one: "orçamento", many: "orçamentos" },
  accounts_active: { one: "conta", many: "contas" },
  goals_active: { one: "meta ativa", many: "metas ativas" },
  open_finance_connections: { one: "conexão bancária", many: "conexões bancárias" },
};

export interface PlanLimitNotice {
  title: string;
  description: string;
}

/**
 * Traduz um 402 do backend num aviso que diz o que aconteceu e como resolver. Sem isto o
 * usuário do plano gratuito via só "Erro ao salvar" ao bater o limite, sem saber que o
 * motivo era o plano. Devolve `null` para qualquer erro que não seja de plano.
 */
export function describePlanLimit(error: unknown): PlanLimitNotice | null {
  if (!isUpgradeRequiredError(error)) return null;

  const body = ((error as ApiError).body ?? {}) as {
    featureKey?: unknown;
    limit?: unknown;
    remaining?: unknown;
  };
  const noun = typeof body.featureKey === "string" ? LIMIT_NOUNS[body.featureKey] : undefined;
  const limit = typeof body.limit === "number" ? body.limit : undefined;

  if (!noun || limit === undefined) {
    return {
      title: "Disponível nos planos pagos",
      description: "Esta funcionalidade não faz parte do seu plano. Faça upgrade para usá-la.",
    };
  }

  const counted = `${limit} ${limit === 1 ? noun.one : noun.many}${noun.period ?? ""}`;
  if (typeof body.remaining === "number") {
    return {
      title: "Limite do plano atingido",
      description: `Seu plano permite ${counted} e restam ${body.remaining}. Importe menos itens ou faça upgrade para continuar.`,
    };
  }

  return {
    title: "Limite do plano atingido",
    description: `Seu plano permite até ${counted}. Faça upgrade para continuar.`,
  };
}

/**
 * `retry` para queries de funcionalidade paga. Um 402 é permanente até o usuário trocar de
 * plano: tentar de novo só prende a tela em "carregando" por vários segundos, em vez de
 * mostrar o convite de upgrade. Os demais erros seguem o padrão (até 3 tentativas).
 */
export function retryUnlessUpgradeRequired(failureCount: number, error: unknown): boolean {
  return !isUpgradeRequiredError(error) && failureCount < MAX_RETRIES;
}
