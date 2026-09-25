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
