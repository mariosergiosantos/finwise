// Insights da IA exibidos no Dashboard (contrato de GET /ai-insights do ai-service).
export type InsightType = "saving" | "alert" | "tip" | "achievement";

export interface Insight {
  id: string;
  type: InsightType;
  title: string;
  description: string;
  // Decimal do Prisma: chega como string no JSON. Valor anual.
  savingsAmount: string | number | null;
  action?: string | null;
  // 1 (mais importante) a 3. Linhas antigas vêm sem.
  priority?: number | null;
  signalKind?: string | null;
  target?: string | null;
  createdAt?: string;
}

const TARGET_LINKS: Record<string, { to: string; label: string }> = {
  budgets: { to: "/budgets", label: "Ver orçamentos" },
  analysis: { to: "/analysis", label: "Ver análise" },
  goals: { to: "/goals", label: "Ver metas" },
  accounts: { to: "/accounts", label: "Ver contas" },
  transactions: { to: "/transactions", label: "Ver transações" },
  investments: { to: "/investments", label: "Ver investimentos" },
  financings: { to: "/financings", label: "Ver financiamentos" },
};

/** Tela para onde o insight leva; `null` quando o target é nulo ou desconhecido. */
export function insightTargetLink(target: string | null | undefined): { to: string; label: string } | null {
  if (!target || !Object.prototype.hasOwnProperty.call(TARGET_LINKS, target)) return null;
  return TARGET_LINKS[target];
}

/** Economia anual em número (o backend manda Decimal como string). */
export function insightSavings(value: string | number | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

/** Ordena por priority crescente, sem priority no fim; empates mantêm a ordem recebida. */
export function sortInsights<T extends Pick<Insight, "priority">>(insights: readonly T[]): T[] {
  const rank = (p: number | null | undefined) => (typeof p === "number" ? p : Number.POSITIVE_INFINITY);
  return insights
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item.priority) - rank(b.item.priority) || a.index - b.index)
    .map(({ item }) => item);
}
