import type { PlanKey } from "@/lib/plans";

/** Planos pagos que a landing pode pré-selecionar. O Gratuito não tem o que escolher. */
export type IntentPlanKey = Exclude<PlanKey, "free">;

const PLAN_PARAM = "plan";
const INTENT_PLANS: readonly string[] = ["pro", "family"];

/**
 * Lê o plano escolhido na landing (`?plan=pro`). Só aceita os planos pagos conhecidos: o valor
 * decide apenas qual caixa aparece em Configurações > Plano, nunca para onde o navegador vai.
 */
export function parsePlanIntent(params: URLSearchParams): IntentPlanKey | null {
  const raw = params.get(PLAN_PARAM)?.toLowerCase() ?? "";
  return INTENT_PLANS.includes(raw) ? (raw as IntentPlanKey) : null;
}

/** Link da tabela de preços para o cadastro, levando o plano escolhido. */
export function registerLinkForPlan(planKey: PlanKey): string {
  return planKey === "free" ? "/auth?tab=register" : `/auth?tab=register&${PLAN_PARAM}=${planKey}`;
}

/**
 * Para onde ir depois de entrar ou criar a conta. Quem escolheu um plano pago cai direto em
 * Configurações > Plano, com o plano em destaque; os demais seguem para o painel.
 */
export function pathAfterAuth(intent: IntentPlanKey | null): string {
  return intent ? `/settings?tab=plan&${PLAN_PARAM}=${intent}` : "/dashboard";
}

/** Remove o parâmetro do plano (usado ao dispensar o destaque). */
export function withoutPlanIntent(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(PLAN_PARAM);
  return next;
}
