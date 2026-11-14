import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { isUpgradeRequiredError, retryUnlessUpgradeRequired } from "@/lib/plan-gate";

describe("isUpgradeRequiredError", () => {
  it("reconhece o 402 da API (funcionalidade fora do plano)", () => {
    expect(isUpgradeRequiredError(new ApiError("Esta funcionalidade requer um plano superior.", 402, null))).toBe(true);
  });

  it("ignora outros status e erros que não vêm da API", () => {
    expect(isUpgradeRequiredError(new ApiError("Erro interno", 500, null))).toBe(false);
    expect(isUpgradeRequiredError(new Error("Falha de rede"))).toBe(false);
    expect(isUpgradeRequiredError(null)).toBe(false);
  });
});

describe("retryUnlessUpgradeRequired", () => {
  it("nunca tenta de novo um 402", () => {
    expect(retryUnlessUpgradeRequired(0, new ApiError("x", 402, null))).toBe(false);
  });

  it("tenta de novo os demais erros até 3 vezes, como o padrão do TanStack Query", () => {
    expect(retryUnlessUpgradeRequired(0, new Error("Falha de rede"))).toBe(true);
    expect(retryUnlessUpgradeRequired(2, new ApiError("Indisponível", 503, null))).toBe(true);
    expect(retryUnlessUpgradeRequired(3, new Error("Falha de rede"))).toBe(false);
  });
});

import { describePlanLimit, hasPlanFeature } from "@/lib/plan-gate";

describe("describePlanLimit", () => {
  it("explica o limite de transações do mês com o número do plano", () => {
    const error = new ApiError("Limite", 402, { featureKey: "transactions_per_month", current: 50, limit: 50 });
    expect(describePlanLimit(error)).toEqual({
      title: "Limite do plano atingido",
      description: "Seu plano permite até 50 transações neste mês. Faça upgrade para continuar.",
    });
  });

  it("usa o singular quando o limite é 1", () => {
    const error = new ApiError("Limite", 402, { featureKey: "accounts_active", current: 1, limit: 1 });
    expect(describePlanLimit(error)?.description).toBe("Seu plano permite até 1 conta. Faça upgrade para continuar.");
  });

  it("menciona o que resta quando a importação em lote passaria do limite", () => {
    const error = new ApiError("Limite", 402, {
      featureKey: "transactions_per_month",
      current: 45,
      limit: 50,
      remaining: 5,
    });
    expect(describePlanLimit(error)?.description).toBe(
      "Seu plano permite 50 transações neste mês e restam 5. Importe menos itens ou faça upgrade para continuar.",
    );
  });

  it("trata funcionalidade fora do plano (402 sem limite numérico)", () => {
    const error = new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "invoice_parsing" });
    expect(describePlanLimit(error)?.title).toBe("Disponível nos planos pagos");
  });

  it("trata 402 sem corpo", () => {
    expect(describePlanLimit(new ApiError("x", 402, null))?.title).toBe("Disponível nos planos pagos");
  });

  it("devolve null para erros que não são de plano", () => {
    expect(describePlanLimit(new ApiError("Erro", 500, { limit: 3 }))).toBeNull();
    expect(describePlanLimit(new Error("Falha de rede"))).toBeNull();
  });
});

describe("hasPlanFeature", () => {
  const user = { currentPlan: { features: [{ featureKey: "transactions_per_month" }, { featureKey: "invoice_parsing" }] } };

  it("responde se a funcionalidade está na lista do plano", () => {
    expect(hasPlanFeature(user, "invoice_parsing")).toBe(true);
    expect(hasPlanFeature(user, "ai_categorization")).toBe(false);
  });

  it("não bloqueia quando não há informação de plano (o backend decide)", () => {
    expect(hasPlanFeature(null, "invoice_parsing")).toBe(true);
    expect(hasPlanFeature({}, "invoice_parsing")).toBe(true);
    expect(hasPlanFeature({ currentPlan: null }, "invoice_parsing")).toBe(true);
  });
});
