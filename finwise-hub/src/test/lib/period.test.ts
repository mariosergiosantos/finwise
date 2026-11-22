import { describe, expect, it } from "vitest";
import {
  compareWithPrevious,
  currentPeriod,
  isCurrentOrFuture,
  isSamePeriod,
  monthName,
  nextPeriod,
  periodLabel,
  previousPeriod,
  yearOptions, isEarliestPeriod, shiftYear, FIRST_SELECTABLE_YEAR,
  isBeforePeriod, shortPeriodLabel, periodRangeLabel,
  lastSelectablePeriod, MAX_FUTURE_MONTHS } from "@/lib/period";

describe("currentPeriod", () => {
  it("devolve o mês (1-12) e o ano da data", () => {
    expect(currentPeriod(new Date(2026, 10, 14))).toEqual({ month: 11, year: 2026 });
  });

  it("sem argumento usa hoje", () => {
    const now = new Date();
    expect(currentPeriod()).toEqual({ month: now.getMonth() + 1, year: now.getFullYear() });
  });
});

describe("previousPeriod / nextPeriod", () => {
  it("andam um mês, virando o ano nos dois sentidos", () => {
    expect(previousPeriod({ month: 11, year: 2026 })).toEqual({ month: 10, year: 2026 });
    expect(previousPeriod({ month: 1, year: 2027 })).toEqual({ month: 12, year: 2026 });
    expect(nextPeriod({ month: 11, year: 2026 })).toEqual({ month: 12, year: 2026 });
    expect(nextPeriod({ month: 12, year: 2026 })).toEqual({ month: 1, year: 2027 });
  });
});

describe("isSamePeriod / isCurrentOrFuture", () => {
  const now = new Date(2026, 10, 14);

  it("compara mês e ano", () => {
    expect(isSamePeriod({ month: 11, year: 2026 }, { month: 11, year: 2026 })).toBe(true);
    expect(isSamePeriod({ month: 11, year: 2026 }, { month: 11, year: 2025 })).toBe(false);
  });

  it("o mês atual e os futuros não deixam avançar; os passados deixam", () => {
    expect(isCurrentOrFuture({ month: 11, year: 2026 }, now)).toBe(true);
    expect(isCurrentOrFuture({ month: 1, year: 2027 }, now)).toBe(true);
    expect(isCurrentOrFuture({ month: 10, year: 2026 }, now)).toBe(false);
    expect(isCurrentOrFuture({ month: 12, year: 2025 }, now)).toBe(false);
  });

  it("sem data usa hoje", () => {
    expect(isCurrentOrFuture(currentPeriod())).toBe(true);
  });
});

describe("monthName / periodLabel", () => {
  it("nome do mês em português, sem depender do fuso", () => {
    expect(monthName(1)).toBe("janeiro");
    expect(monthName(3)).toBe("março");
    expect(monthName(12)).toBe("dezembro");
  });

  it("rótulo com a inicial maiúscula e o ano", () => {
    expect(periodLabel({ month: 11, year: 2026 })).toBe("Novembro de 2026");
  });
});

describe("compareWithPrevious", () => {
  it("aumento e queda em percentual arredondado, citando o mês anterior", () => {
    expect(compareWithPrevious(1120, 1000, 10)).toBe("+12% em relação a outubro");
    expect(compareWithPrevious(920, 1000, 10)).toBe("−8% em relação a outubro");
    expect(compareWithPrevious(1004, 1000, 10)).toBe("Igual a outubro");
  });

  it("base negativa (resultado do mês que era prejuízo): a variação usa o valor absoluto da base", () => {
    expect(compareWithPrevious(-50, -100, 10)).toBe("+50% em relação a outubro");
    expect(compareWithPrevious(100, -100, 10)).toBe("+200% em relação a outubro");
  });

  it("sem base de comparação não inventa percentual", () => {
    expect(compareWithPrevious(500, 0, 10)).toBe("Sem dados em outubro para comparar");
    expect(compareWithPrevious(0, 0, 10)).toBe("Sem movimento em outubro");
  });
});

describe("yearOptions", () => {
  it("vai do ano atual até 2024, do mais recente para o mais antigo", () => {
    expect(yearOptions(new Date(2026, 10, 14))).toEqual([2026, 2025, 2024]);
  });

  it("vira o ano sem ninguém precisar mexer no código", () => {
    expect(yearOptions(new Date(2027, 0, 5))).toEqual([2027, 2026, 2025, 2024]);
    expect(yearOptions(new Date(2030, 5, 1))).toEqual([2030, 2029, 2028, 2027, 2026, 2025, 2024]);
  });

  it("sempre inclui o ano corrente, que é o selecionado por padrão", () => {
    const now = new Date();
    expect(yearOptions(now)).toContain(now.getFullYear());
  });

  it("com relógio anterior ao lançamento, ainda oferece o ano corrente", () => {
    expect(yearOptions(new Date(2023, 5, 1))).toEqual([2023]);
  });

  it("com um último período futuro, oferece também os anos até ele", () => {
    const now = new Date(2026, 10, 14);
    expect(yearOptions(now, { month: 11, year: 2028 })).toEqual([2028, 2027, 2026, 2025, 2024]);
  });

  it("um último período antes do ano atual não corta o ano corrente", () => {
    expect(yearOptions(new Date(2026, 10, 14), { month: 3, year: 2025 })).toEqual([2026, 2025, 2024]);
  });
});

describe("lastSelectablePeriod", () => {
  it("é o mês atual mais MAX_FUTURE_MONTHS meses, virando o ano", () => {
    expect(MAX_FUTURE_MONTHS).toBe(24);
    expect(lastSelectablePeriod(new Date(2026, 10, 14))).toEqual({ month: 11, year: 2028 });
    expect(lastSelectablePeriod(new Date(2026, 0, 31))).toEqual({ month: 1, year: 2028 });
  });

  it("sem data usa hoje", () => {
    const now = currentPeriod();
    expect(lastSelectablePeriod()).toEqual({ month: now.month, year: now.year + 2 });
  });
});

describe("isEarliestPeriod / shiftYear", () => {
  it("o primeiro mês navegável é janeiro do primeiro ano do produto", () => {
    expect(isEarliestPeriod({ month: 1, year: FIRST_SELECTABLE_YEAR })).toBe(true);
    expect(isEarliestPeriod({ month: 2, year: FIRST_SELECTABLE_YEAR })).toBe(false);
    expect(isEarliestPeriod({ month: 1, year: FIRST_SELECTABLE_YEAR - 1 })).toBe(true);
  });

  it("muda o ano mantendo o mês", () => {
    expect(shiftYear({ month: 5, year: 2026 }, -1)).toEqual({ month: 5, year: 2025 });
    expect(shiftYear({ month: 5, year: 2025 }, 1)).toEqual({ month: 5, year: 2026 });
  });
});

describe("isBeforePeriod", () => {
  it("compara por ano e mês", () => {
    expect(isBeforePeriod({ month: 1, year: 2026 }, { month: 3, year: 2026 })).toBe(true);
    expect(isBeforePeriod({ month: 12, year: 2025 }, { month: 1, year: 2026 })).toBe(true);
    expect(isBeforePeriod({ month: 3, year: 2026 }, { month: 1, year: 2026 })).toBe(false);
    expect(isBeforePeriod({ month: 3, year: 2026 }, { month: 3, year: 2026 })).toBe(false);
  });
});

describe("shortPeriodLabel / periodRangeLabel", () => {
  it("abrevia o mês sem o ponto: Jan/2026", () => {
    expect(shortPeriodLabel({ month: 1, year: 2026 })).toBe("Jan/2026");
    expect(shortPeriodLabel({ month: 5, year: 2026 })).toBe("Mai/2026");
    expect(shortPeriodLabel({ month: 9, year: 2026 })).toBe("Set/2026");
  });

  it("junta o início e o fim: Jan/2026 – Mar/2026", () => {
    expect(periodRangeLabel({ month: 1, year: 2026 }, { month: 3, year: 2026 })).toBe("Jan/2026 – Mar/2026");
  });
});
