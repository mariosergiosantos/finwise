import { describe, it, expect } from "vitest";
import { allBudgetsWithinLimit } from "@/lib/budget-status";

describe("allBudgetsWithinLimit", () => {
  it("é verdadeiro quando todos estão abaixo de 80% do limite", () => {
    expect(allBudgetsWithinLimit([{ limit: 100, spent: 50 }, { limit: 200, spent: 150 }])).toBe(true);
  });

  it("usa o mesmo arredondamento da tela: 79,6% já conta como 80% (atenção)", () => {
    expect(allBudgetsWithinLimit([{ limit: 1000, spent: 796 }])).toBe(false);
    expect(allBudgetsWithinLimit([{ limit: 1000, spent: 794 }])).toBe(true);
  });

  it("é falso se algum orçamento pede atenção ou estourou", () => {
    expect(allBudgetsWithinLimit([{ limit: 100, spent: 10 }, { limit: 100, spent: 85 }])).toBe(false);
    expect(allBudgetsWithinLimit([{ limit: 100, spent: 120 }])).toBe(false);
  });

  it("sem orçamento com limite não há o que comemorar", () => {
    expect(allBudgetsWithinLimit([])).toBe(false);
    expect(allBudgetsWithinLimit([{ limit: 0, spent: 0 }])).toBe(false);
  });
});
