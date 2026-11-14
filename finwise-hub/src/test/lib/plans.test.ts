import { describe, expect, it } from "vitest";
import { getAvailableUpgrades, resolveCurrentPlan } from "@/lib/plans";

describe("plans helpers", () => {
  it("falls back to free when the user has no plan metadata", () => {
    expect(resolveCurrentPlan(null)).toBe("free");
  });

  it("normalizes plan metadata from user.plan", () => {
    expect(
      resolveCurrentPlan({
        id: "u1",
        email: "user@test.com",
        currentPlan: {
          planType: "FREE",
          effectivePlanType: "FAMILY",
          planName: "Gratuito",
          status: "ACTIVE",
          features: [],
          hadTrial: false,
          trialEndsAt: null,
          daysLeftInTrial: null,
          isFamilyMember: true,
          familyGroupId: "family-1",
          isFamilyOwner: false,
        },
      }),
    ).toBe("family");
  });

  it("normalizes direct current plan metadata", () => {
    expect(
      resolveCurrentPlan({
        id: "u1",
        email: "user@test.com",
        currentPlan: {
          planType: "PRO",
          effectivePlanType: "PRO",
          planName: "Pro",
          status: "TRIAL",
          features: [],
          hadTrial: true,
          trialEndsAt: null,
          daysLeftInTrial: 7,
          isFamilyMember: false,
          familyGroupId: null,
          isFamilyOwner: false,
        },
      }),
    ).toBe("pro");
  });

  it("returns only higher tiers as available upgrades", () => {
    expect(getAvailableUpgrades("free").map((plan) => plan.key)).toEqual(["pro", "family"]);
    expect(getAvailableUpgrades("pro").map((plan) => plan.key)).toEqual(["family"]);
    expect(getAvailableUpgrades("family")).toEqual([]);
  });
});

import { canStartTrial } from "@/lib/plans";

describe("canStartTrial", () => {
  const freePlan = {
    planType: "FREE",
    effectivePlanType: "FREE",
    planName: "Gratuito",
    status: "ACTIVE",
    features: [],
    hadTrial: false,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
  } as const;
  const userWith = (overrides: Record<string, unknown> = {}) =>
    ({ id: "u1", email: "u@t.com", currentPlan: { ...freePlan, ...overrides } }) as any;

  it("oferece o teste a quem está no Gratuito e nunca testou", () => {
    expect(canStartTrial(userWith())).toBe(true);
  });

  it.each([
    ["já testou", { hadTrial: true }],
    ["está em teste", { status: "TRIAL" }],
    ["paga o Pro", { planType: "PRO", effectivePlanType: "PRO" }],
    ["herda o Família de um grupo", { isFamilyMember: true, effectivePlanType: "FAMILY" }],
    ["é membro do grupo mesmo sem herdar o plano", { isFamilyMember: true }],
  ])("não oferece para quem %s", (_label, overrides) => {
    expect(canStartTrial(userWith(overrides))).toBe(false);
  });

  it("não oferece sem dado de plano (evita botão que o backend recusaria)", () => {
    expect(canStartTrial(null)).toBe(false);
    expect(canStartTrial({ id: "u1", email: "u@t.com" })).toBe(false);
  });
});
