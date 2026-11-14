/** Uso x limite dos recursos que o plano limita (ver `GET /usage` no core-finance-service). */

export interface PlanUsage {
  transactionsThisMonth: number;
  budgetsActive: number;
  accountsActive: number;
  goalsActive: number;
}

export type UsageStatus = "ok" | "near" | "full";

export interface UsageRow {
  featureKey: string;
  label: string;
  used: number;
  limit: number;
  /** 0 a 1 (trava em 1 se passar do limite, ex.: depois de um downgrade). */
  ratio: number;
  status: UsageStatus;
}

/** A partir daqui o app avisa que o limite está chegando. */
export const NEAR_LIMIT_RATIO = 0.8;

const USAGE_ITEMS: Array<{ featureKey: string; field: keyof PlanUsage; label: string }> = [
  { featureKey: "transactions_per_month", field: "transactionsThisMonth", label: "Transações este mês" },
  { featureKey: "budgets_active", field: "budgetsActive", label: "Orçamentos" },
  { featureKey: "accounts_active", field: "accountsActive", label: "Contas" },
  { featureKey: "goals_active", field: "goalsActive", label: "Metas ativas" },
];

export function usageStatus(used: number, limit: number): UsageStatus {
  if (used >= limit) return "full";
  return used / limit >= NEAR_LIMIT_RATIO ? "near" : "ok";
}

/**
 * Uma linha por recurso com limite numérico. Plano sem limite (`null`) não gera linha: "12 de
 * ilimitado" não informa nada. Sem uso carregado (ou limite 0), também nada.
 */
export function buildUsageRows(
  usage: PlanUsage | undefined,
  features: Array<{ featureKey: string; limit: number | null }> | undefined,
): UsageRow[] {
  if (!usage || !features) return [];

  return USAGE_ITEMS.flatMap(({ featureKey, field, label }) => {
    const limit = features.find((feature) => feature.featureKey === featureKey)?.limit;
    if (typeof limit !== "number" || limit <= 0) return [];
    const used = usage[field];
    return [{ featureKey, label, used, limit, ratio: Math.min(1, used / limit), status: usageStatus(used, limit) }];
  });
}
