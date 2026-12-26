import { describe, expect, it } from "vitest";
import {
  billingMonthForPurchase,
  billingMonthLabel,
  billingMonthOptions,
  dueDateForBillingMonth,
  effectiveCycle,
  previewBilling,
} from "@/lib/billing-month";

// Os mesmos exemplos de core-finance-service/src/modules/accounts/card-cycle.test.ts.
describe("billingMonthForPurchase", () => {
  it.each([
    ["2026-11-24", 25, "2026-11-01"],
    ["2026-11-25", 25, "2026-12-01"],
    ["2026-11-29", 25, "2026-12-01"],
    ["2026-11-29", 26, "2026-12-01"],
    ["2026-12-28", 25, "2027-01-01"],
    // Fechamento 31 em mês curto: fecha no último dia do mês.
    ["2027-02-27", 31, "2027-02-01"],
    ["2027-02-28", 31, "2027-03-01"],
    ["2028-02-28", 31, "2028-02-01"],
    ["2028-02-29", 31, "2028-03-01"],
    // Fechamento no dia 1: tudo vai para o mês seguinte.
    ["2026-11-01", 1, "2026-12-01"],
  ])("compra em %s com fechamento %i e vencimento 31 no mês em que fecha: %s", (date, closingDay, month) => {
    // Vencimento depois do fechamento: fecha e vence no mesmo mês.
    expect(billingMonthForPurchase(date, { closingDay, dueDay: 32 })).toBe(month);
  });
});

describe("mês do vencimento", () => {
  it.each([
    ["2026-10-27", 27, 3, "2026-12-01"],
    ["2026-11-26", 27, 3, "2026-12-01"],
    ["2026-11-27", 27, 3, "2027-01-01"],
    ["2026-11-29", 25, 5, "2027-01-01"],
  ])("compra em %s, fecha %i e vence %i: %s", (date, closingDay, dueDay, month) => {
    expect(billingMonthForPurchase(date, { closingDay, dueDay })).toBe(month);
  });
});

describe("dueDateForBillingMonth", () => {
  it.each([
    ["2027-01-01", 25, 5, "2027-01-05"],
    ["2027-01-01", 26, 3, "2027-01-03"],
    ["2026-12-01", 10, 17, "2026-12-17"],
    ["2027-01-01", 26, 31, "2027-01-31"],
    ["2027-02-01", 10, 31, "2027-02-28"],
  ])("fatura %s, fecha %i e vence %i: %s", (month, closingDay, dueDay, due) => {
    expect(dueDateForBillingMonth(month, { closingDay, dueDay })).toBe(due);
  });
});

describe("effectiveCycle", () => {
  it("sem ciclo quando falta um dos dois dias", () => {
    expect(effectiveCycle({})).toBeNull();
    expect(effectiveCycle({ dueDate: "2026-12-03T00:00:00.000Z" })).toBeNull();
  });

  it("usa as datas do banco, sem deslocar o dia pelo fuso", () => {
    expect(effectiveCycle({ closeDate: "2026-12-26T00:00:00.000Z", dueDate: "2027-01-03T00:00:00.000Z" }))
      .toEqual({ closingDay: 26, dueDay: 3 });
  });

  it("o dia informado pela pessoa vale sobre o do banco, campo a campo", () => {
    expect(effectiveCycle({ closingDay: 25, dueDate: "2027-01-03T00:00:00.000Z" }))
      .toEqual({ closingDay: 25, dueDay: 3 });
  });
});

describe("rótulo e prévia", () => {
  it("mês por extenso com o ano", () => {
    expect(billingMonthLabel("2026-12-01")).toBe("dezembro/2026");
    expect(billingMonthLabel("2027-03")).toBe("março/2027");
  });

  it("prevê fatura e vencimento, e não arrisca com data incompleta", () => {
    expect(previewBilling({ closingDay: 25, dueDay: 5 }, "2026-11-29"))
      .toEqual({ billingMonth: "2027-01-01", dueDate: "2027-01-05" });
    expect(previewBilling({ closingDay: 25, dueDay: 5 }, "")).toBeNull();
    expect(previewBilling(null, "2026-11-29")).toBeNull();
  });
});

describe("billingMonthOptions", () => {
  it("oferece dois meses para cada lado, virando o ano", () => {
    expect(billingMonthOptions("2026-12-01T00:00:00.000Z")).toEqual([
      { value: "2026-10", label: "outubro/2026" },
      { value: "2026-11", label: "novembro/2026" },
      { value: "2026-12", label: "dezembro/2026" },
      { value: "2027-01", label: "janeiro/2027" },
      { value: "2027-02", label: "fevereiro/2027" },
    ]);
  });
});
