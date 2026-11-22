import { describe, it, expect } from "vitest";
import { buildTransactionParams, DEFAULT_TRANSACTION_FILTERS, parseTransactionFilters, transactionsPath } from "@/lib/transaction-filters";

const NOW = new Date(2026, 10, 20); // novembro de 2026
const parse = (query: string) => parseTransactionFilters(new URLSearchParams(query), NOW);

describe("parseTransactionFilters", () => {
  it("sem parâmetros: filtros padrão e nenhum período na URL", () => {
    expect(parse("")).toEqual({ filters: DEFAULT_TRANSACTION_FILTERS, month: undefined, year: undefined, wholeYear: false });
  });

  it("lê busca, categoria, subcategoria, conta, tipo e a fila de revisão", () => {
    const { filters } = parse("busca=uber&categoria=c1&subcategoria=s1&conta=a1&tipo=despesa&revisar=1");

    expect(filters).toEqual({ search: "uber", category: "c1", subCategory: "s1", account: "a1", type: "expense", onlyReview: true });
  });

  it("tipo receita vira income; valor desconhecido vira 'todos'", () => {
    expect(parse("tipo=receita").filters.type).toBe("income");
    expect(parse("tipo=qualquer").filters.type).toBe("all");
  });

  it("lê o mês (AAAA-MM)", () => {
    expect(parse("mes=2026-03")).toMatchObject({ month: 3, year: 2026, wholeYear: false });
  });

  it("'ano' pede o ano inteiro", () => {
    expect(parse("ano=2025")).toMatchObject({ year: 2025, month: undefined, wholeYear: true });
  });

  it("lê o período de vários meses (mes + ate)", () => {
    expect(parse("mes=2026-01&ate=2026-03")).toMatchObject({ month: 1, year: 2026, endMonth: 3, endYear: 2026, wholeYear: false });
    expect(parse("mes=2025-11&ate=2026-02")).toMatchObject({ month: 11, year: 2025, endMonth: 2, endYear: 2026 });
  });

  it("sem 'ate', não há fim de período", () => {
    expect(parse("mes=2026-03")).toMatchObject({ endMonth: undefined, endYear: undefined });
  });

  it("'ate' igual ao início vale como mês único", () => {
    expect(parse("mes=2026-03&ate=2026-03")).toMatchObject({ month: 3, year: 2026, endMonth: undefined, endYear: undefined });
  });

  it("ignora 'ate' inválido, antes do início, no futuro ou sem 'mes' válido (o mês segue valendo)", () => {
    for (const bad of ["ate=2026-13", "ate=abc", "ate=2026-01", "ate=2027-01", "ate=2010-05"]) {
      expect(parse(`mes=2026-03&${bad}`)).toMatchObject({ month: 3, year: 2026, endMonth: undefined, endYear: undefined });
    }
    expect(parse("ate=2026-03")).toMatchObject({ month: undefined, endMonth: undefined, endYear: undefined });
    expect(parse("mes=abc&ate=2026-03")).toMatchObject({ month: undefined, endMonth: undefined });
  });

  it("'ano' (ano todo) descarta o 'ate'", () => {
    expect(parse("ano=2025&ate=2025-06")).toMatchObject({ wholeYear: true, endMonth: undefined, endYear: undefined });
  });

  it("ignora período inválido, futuro ou anterior ao primeiro ano do produto", () => {
    for (const bad of ["mes=2026-13", "mes=abc", "mes=2027-01", "mes=2010-05", "ano=2099", "ano=x"]) {
      expect(parse(bad)).toMatchObject({ month: undefined, year: undefined, wholeYear: false });
    }
  });
});

describe("buildTransactionParams", () => {
  const period = { month: 11, year: 2026 };

  it("tudo no padrão e no mês atual: endereço limpo", () => {
    expect(buildTransactionParams(DEFAULT_TRANSACTION_FILTERS, period, false, NOW).toString()).toBe("");
  });

  it("só escreve o que foge do padrão", () => {
    const params = buildTransactionParams({ ...DEFAULT_TRANSACTION_FILTERS, search: "uber", category: "c1", type: "expense", onlyReview: true }, period, false, NOW);

    expect(params.get("busca")).toBe("uber");
    expect(params.get("categoria")).toBe("c1");
    expect(params.get("tipo")).toBe("despesa");
    expect(params.get("revisar")).toBe("1");
    expect(params.has("conta")).toBe(false);
    expect(params.has("subcategoria")).toBe(false);
  });

  it("mês diferente do atual vai como mes=AAAA-MM; ano inteiro vai como ano", () => {
    expect(buildTransactionParams(DEFAULT_TRANSACTION_FILTERS, { month: 3, year: 2026 }, false, NOW).get("mes")).toBe("2026-03");
    const whole = buildTransactionParams(DEFAULT_TRANSACTION_FILTERS, { month: 3, year: 2025 }, true, NOW);
    expect(whole.get("ano")).toBe("2025");
    expect(whole.has("mes")).toBe(false);
  });

  it("período de vários meses vai como mes + ate, mesmo quando começa no mês atual", () => {
    const range = buildTransactionParams(DEFAULT_TRANSACTION_FILTERS, { month: 1, year: 2026 }, false, NOW, { month: 3, year: 2026 });
    expect(range.get("mes")).toBe("2026-01");
    expect(range.get("ate")).toBe("2026-03");

    const fromCurrent = buildTransactionParams(DEFAULT_TRANSACTION_FILTERS, { month: 11, year: 2026 }, false, NOW, { month: 11, year: 2026 });
    expect(fromCurrent.has("ate")).toBe(false);
    expect(fromCurrent.toString()).toBe("");
  });

  it("ano todo ignora o fim do período", () => {
    const params = buildTransactionParams(DEFAULT_TRANSACTION_FILTERS, { month: 1, year: 2026 }, true, NOW, { month: 3, year: 2026 });
    expect(params.get("ano")).toBe("2026");
    expect(params.has("ate")).toBe(false);
  });

  it("ida e volta do período de vários meses", () => {
    const params = buildTransactionParams(DEFAULT_TRANSACTION_FILTERS, { month: 11, year: 2025 }, false, NOW, { month: 2, year: 2026 });

    expect(parseTransactionFilters(params, NOW)).toMatchObject({ month: 11, year: 2025, endMonth: 2, endYear: 2026, wholeYear: false });
  });

  it("ida e volta: o que se escreve é o que se lê", () => {
    const filters = { search: "mercado livre", category: "c1", subCategory: "s1", account: "a1", type: "income" as const, onlyReview: false };
    const params = buildTransactionParams(filters, { month: 8, year: 2025 }, false, NOW);

    expect(parseTransactionFilters(params, NOW)).toEqual({ filters, month: 8, year: 2025, wholeYear: false });
  });
});

describe("transactionsPath", () => {
  it("sem filtro, é só a página", () => {
    expect(transactionsPath({}, undefined, NOW)).toBe("/transactions");
  });

  it("monta o endereço com os filtros pedidos (e o mês, se não for o atual)", () => {
    expect(transactionsPath({ category: "c1", type: "expense" }, undefined, NOW)).toBe("/transactions?categoria=c1&tipo=despesa");
    expect(transactionsPath({ category: "c1" }, { month: 3, year: 2026 }, NOW)).toBe("/transactions?categoria=c1&mes=2026-03");
  });

  it("escapa o texto da busca", () => {
    expect(transactionsPath({ search: "Mercado Livre & cia" }, undefined, NOW)).toBe("/transactions?busca=Mercado+Livre+%26+cia");
  });
});
