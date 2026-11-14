import { describe, expect, it } from "vitest";
import { buildUsageRows, usageStatus, type PlanUsage } from "@/lib/plan-usage";

const usage: PlanUsage = { transactionsThisMonth: 32, budgetsActive: 3, accountsActive: 1, goalsActive: 0 };
const freeFeatures = [
  { featureKey: "transactions_per_month", limit: 50 },
  { featureKey: "budgets_active", limit: 3 },
  { featureKey: "accounts_active", limit: 2 },
  { featureKey: "goals_active", limit: 2 },
];

describe("usageStatus", () => {
  it.each([
    [0, 50, "ok"],
    [39, 50, "ok"],
    [40, 50, "near"], // 80%
    [49, 50, "near"],
    [50, 50, "full"],
    [60, 50, "full"],
  ])("%i de %i -> %s", (used, limit, expected) => {
    expect(usageStatus(used, limit)).toBe(expected);
  });
});

describe("buildUsageRows", () => {
  it("monta uma linha por recurso com limite, na ordem do plano", () => {
    const rows = buildUsageRows(usage, freeFeatures);

    expect(rows.map((r) => [r.featureKey, r.used, r.limit, r.status])).toEqual([
      ["transactions_per_month", 32, 50, "ok"],
      ["budgets_active", 3, 3, "full"],
      ["accounts_active", 1, 2, "ok"],
      ["goals_active", 0, 2, "ok"],
    ]);
    expect(rows[0].ratio).toBeCloseTo(0.64);
  });

  it("trava a proporção em 1 quando o uso passa do limite (ex.: depois de um downgrade)", () => {
    const [row] = buildUsageRows({ ...usage, transactionsThisMonth: 80 }, freeFeatures);
    expect(row.ratio).toBe(1);
    expect(row.status).toBe("full");
  });

  it("plano sem limite numérico (null) não gera linha", () => {
    const rows = buildUsageRows(usage, [
      { featureKey: "transactions_per_month", limit: null },
      { featureKey: "budgets_active", limit: 3 },
    ]);
    expect(rows.map((r) => r.featureKey)).toEqual(["budgets_active"]);
  });

  it("limite 0 e features ausentes não geram linha", () => {
    expect(buildUsageRows(usage, [{ featureKey: "goals_active", limit: 0 }])).toEqual([]);
    expect(buildUsageRows(usage, [])).toEqual([]);
  });

  it("sem uso carregado ou sem features, nada", () => {
    expect(buildUsageRows(undefined, freeFeatures)).toEqual([]);
    expect(buildUsageRows(usage, undefined)).toEqual([]);
  });
});
