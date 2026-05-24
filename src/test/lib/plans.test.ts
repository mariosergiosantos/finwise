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
