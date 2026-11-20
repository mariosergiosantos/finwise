import { describe, it, expect } from "vitest";
import { insightSavings, insightTargetLink, sortInsights, type Insight } from "@/lib/insights";

const insight = (id: string, priority?: number | null): Insight => ({
  id,
  type: "tip",
  title: `Insight ${id}`,
  description: "Descrição",
  savingsAmount: 0,
  priority,
});

describe("sortInsights", () => {
  it("ordena por priority crescente", () => {
    const sorted = sortInsights([insight("a", 3), insight("b", 1), insight("c", 2)]);
    expect(sorted.map(i => i.id)).toEqual(["b", "c", "a"]);
  });

  it("deixa os sem priority (nulo ou ausente) no fim, na ordem em que vieram", () => {
    const sorted = sortInsights([insight("a", null), insight("b"), insight("c", 2), insight("d", null)]);
    expect(sorted.map(i => i.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("mantém a ordem relativa entre itens de mesma priority", () => {
    const sorted = sortInsights([insight("a", 2), insight("b", 1), insight("c", 2), insight("d", 1)]);
    expect(sorted.map(i => i.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("não altera a lista recebida", () => {
    const list = [insight("a", 2), insight("b", 1)];
    sortInsights(list);
    expect(list.map(i => i.id)).toEqual(["a", "b"]);
  });
});

describe("insightTargetLink", () => {
  it.each([
    ["budgets", "/budgets", "Ver orçamentos"],
    ["analysis", "/analysis", "Ver análise"],
    ["goals", "/goals", "Ver metas"],
    ["accounts", "/accounts", "Ver contas"],
    ["transactions", "/transactions", "Ver transações"],
    ["investments", "/investments", "Ver investimentos"],
    ["financings", "/financings", "Ver financiamentos"],
  ])("leva %s para %s", (target, to, label) => {
    expect(insightTargetLink(target)).toEqual({ to, label });
  });

  it("sem target ou com target desconhecido não tem link", () => {
    expect(insightTargetLink(null)).toBeNull();
    expect(insightTargetLink(undefined)).toBeNull();
    expect(insightTargetLink("settings")).toBeNull();
    expect(insightTargetLink("constructor")).toBeNull();
  });
});

describe("insightSavings", () => {
  it("converte o Decimal em string para número", () => {
    expect(insightSavings("1200.00")).toBe(1200);
  });

  it("aceita número e trata valor inválido ou ausente como zero", () => {
    expect(insightSavings(300)).toBe(300);
    expect(insightSavings("abc")).toBe(0);
    expect(insightSavings(null)).toBe(0);
    expect(insightSavings(undefined)).toBe(0);
  });
});
