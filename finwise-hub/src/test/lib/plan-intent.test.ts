import { describe, expect, it } from "vitest";
import { parsePlanIntent, pathAfterAuth, registerLinkForPlan, withoutPlanIntent } from "@/lib/plan-intent";

describe("parsePlanIntent", () => {
  it.each([
    ["?plan=pro", "pro"],
    ["?plan=family", "family"],
    ["?tab=register&plan=PRO", "pro"],
  ])("lê o plano de %s", (query, expected) => {
    expect(parsePlanIntent(new URLSearchParams(query))).toBe(expected);
  });

  it.each([["?plan=free"], ["?plan=enterprise"], ["?plan=//evil.test"], ["?plan="], ["?tab=register"]])(
    "ignora valor que não é um plano pago conhecido (%s)",
    (query) => {
      expect(parsePlanIntent(new URLSearchParams(query))).toBeNull();
    },
  );
});

describe("registerLinkForPlan", () => {
  it("leva o plano pago escolhido e deixa o Gratuito sem parâmetro", () => {
    expect(registerLinkForPlan("pro")).toBe("/auth?tab=register&plan=pro");
    expect(registerLinkForPlan("family")).toBe("/auth?tab=register&plan=family");
    expect(registerLinkForPlan("free")).toBe("/auth?tab=register");
  });
});

describe("pathAfterAuth", () => {
  it("manda quem escolheu um plano para Configurações > Plano e os demais para o painel", () => {
    expect(pathAfterAuth("pro")).toBe("/settings?tab=plan&plan=pro");
    expect(pathAfterAuth("family")).toBe("/settings?tab=plan&plan=family");
    expect(pathAfterAuth(null)).toBe("/dashboard");
  });
});

describe("withoutPlanIntent", () => {
  it("remove só o plano e mantém o resto, sem alterar o original", () => {
    const original = new URLSearchParams("tab=plan&plan=pro&checkout=cancel");
    const next = withoutPlanIntent(original);

    expect(next.toString()).toBe("tab=plan&checkout=cancel");
    expect(original.get("plan")).toBe("pro");
  });
});
