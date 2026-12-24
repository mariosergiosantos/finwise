import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { cn, formatDate, parseCurrencyInput, todayLocal, formatTime } from "@/lib/utils";

describe("parseCurrencyInput", () => {
  it("interpreta o formato pt-BR com separador de milhar", () => {
    expect(parseCurrencyInput("1.250,50")).toBe(1250.5);
    expect(parseCurrencyInput("1.000.000,00")).toBe(1000000);
  });

  it("interpreta vírgula como separador decimal", () => {
    expect(parseCurrencyInput("99,90")).toBe(99.9);
  });

  it("trata ponto como decimal quando não há vírgula", () => {
    expect(parseCurrencyInput("1250.50")).toBe(1250.5);
    expect(parseCurrencyInput("42")).toBe(42);
  });

  // Regressão: sem vírgula, "1.250" era lido como 1,25 e o valor era salvo errado em silêncio.
  it("lê ponto seguido de exatamente 3 dígitos como separador de milhar", () => {
    expect(parseCurrencyInput("1.250")).toBe(1250);
    expect(parseCurrencyInput("1.500")).toBe(1500);
    expect(parseCurrencyInput("10.500")).toBe(10500);
    expect(parseCurrencyInput("1.234.567")).toBe(1234567);
  });

  it("mantém o ponto como decimal quando não parece milhar", () => {
    expect(parseCurrencyInput("1.5")).toBe(1.5);
    expect(parseCurrencyInput("12.50")).toBe(12.5);
    expect(parseCurrencyInput("0.500")).toBe(0.5);
  });

  it("ignora o prefixo R$ e espaços", () => {
    expect(parseCurrencyInput("R$ 1.234,56")).toBe(1234.56);
    expect(parseCurrencyInput("R$100")).toBe(100);
    expect(parseCurrencyInput("  r$ 99,90  ")).toBe(99.9);
  });

  it("ignora o sinal de porcentagem (taxas)", () => {
    expect(parseCurrencyInput("12,5%")).toBe(12.5);
  });

  it("mantém o sinal negativo", () => {
    expect(parseCurrencyInput("-50,25")).toBe(-50.25);
  });

  it("devolve NaN para lixo misturado a números em vez de aproveitar o prefixo", () => {
    expect(parseCurrencyInput("10abc")).toBeNaN();
    expect(parseCurrencyInput("1,2,3")).toBeNaN();
    expect(parseCurrencyInput("1.2.3")).toBeNaN();
  });

  it("devolve NaN para entrada vazia ou inválida", () => {
    expect(parseCurrencyInput("")).toBeNaN();
    expect(parseCurrencyInput("   ")).toBeNaN();
    expect(parseCurrencyInput("abc")).toBeNaN();
  });
});

describe("formatDate", () => {
  // A API devolve datas de "só o dia" (transactionDate, startDate...) como datetime ISO de
  // meia-noite UTC. Num fuso negativo (Brasil, UTC-3), `new Date(iso).toLocaleDateString()`
  // converte pra hora local e volta um dia — 23/09 vira 22/09. O fuso do processo de teste
  // é controlado aqui pra reproduzir isso de forma determinística, sem depender de onde o
  // CI está rodando.
  const originalTZ = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = "America/Sao_Paulo";
  });

  afterAll(() => {
    process.env.TZ = originalTZ;
  });

  it("nao perde um dia num datetime ISO de meia-noite UTC (fuso negativo)", () => {
    expect(formatDate("2026-09-23T00:00:00.000Z")).toBe("23/09/2026");
  });

  it("mantem a data com um datetime ISO que ja carrega hora do meio-dia", () => {
    expect(formatDate("2026-09-23T12:00:00.000Z")).toBe("23/09/2026");
  });

  it("interpreta uma data pura (sem horário) corretamente", () => {
    expect(formatDate("2026-09-23")).toBe("23/09/2026");
  });

  it("devolve '-' para entrada vazia", () => {
    expect(formatDate("")).toBe("-");
  });

  it("devolve 'Data Inválida' para uma string que não é uma data", () => {
    expect(formatDate("não é uma data")).toBe("Data Inválida");
  });
});

describe("cn", () => {
  it("merges simple classnames", () => {
    expect(cn("foo", "bar")).toBe("foo bar");
  });

  it("handles conditional classnames via clsx", () => {
    // eslint-disable-next-line no-constant-binary-expression
    expect(cn("base", false && "hidden", "visible")).toBe("base visible");
    expect(cn("base", { active: true, disabled: false })).toBe("base active");
  });

  it("resolves Tailwind conflicts — last value wins", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
  });

  it("handles undefined and null gracefully", () => {
    expect(cn("foo", undefined, null, "bar")).toBe("foo bar");
  });

  it("returns empty string when no valid inputs", () => {
    expect(cn()).toBe("");
    expect(cn(false, undefined, null)).toBe("");
  });
});

describe("todayLocal", () => {
  beforeAll(() => {
    vi.stubEnv("TZ", "America/Sao_Paulo");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  // Regressão: `new Date().toISOString().slice(0, 10)` usa UTC. Às 23h30 em Brasília já é o
  // dia seguinte em UTC, e a data padrão do formulário saía com um dia a mais.
  it("devolve o dia do relógio local, não o de UTC, à noite", () => {
    expect(todayLocal(new Date(2026, 10, 20, 23, 30))).toBe("2026-11-20");
  });

  it("devolve o dia local de manhã cedo", () => {
    expect(todayLocal(new Date(2026, 10, 20, 0, 5))).toBe("2026-11-20");
  });

  it("completa mês e dia com zero à esquerda", () => {
    expect(todayLocal(new Date(2026, 0, 5, 12, 0))).toBe("2026-01-05");
  });
});

describe("formatTime", () => {
  it("devolve HH:MM local de um timestamp ISO", () => {
    const local = new Date(2026, 3, 30, 21, 26);
    expect(formatTime(local.toISOString())).toBe("21:26");
  });

  it("vazio para texto que so tem a data, vazio ou invalido", () => {
    expect(formatTime("2026-04-30")).toBe("");
    expect(formatTime("")).toBe("");
    expect(formatTime(undefined)).toBe("");
    expect(formatTime("nao-e-data")).toBe("");
  });
});
