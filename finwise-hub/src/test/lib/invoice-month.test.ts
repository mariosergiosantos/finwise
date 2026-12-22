import { describe, expect, it } from "vitest";
import { invoiceMonthLabel } from "@/lib/invoice-month";

describe("invoiceMonthLabel", () => {
  it("mostra o mês da fatura quando a compra cai numa fatura de outro mês", () => {
    expect(invoiceMonthLabel("2026-11-29", "2026-12-17")).toBe("Fatura de Dez/2026");
  });

  it("não mostra nada quando a compra e a fatura estão no mesmo mês", () => {
    expect(invoiceMonthLabel("2026-11-05", "2026-11-17")).toBeNull();
  });

  it("não mostra nada sem vencimento (conta sem ciclo ou conectada)", () => {
    expect(invoiceMonthLabel("2026-11-29", undefined)).toBeNull();
    expect(invoiceMonthLabel("2026-11-29", null)).toBeNull();
  });

  it("vira o ano na fatura de janeiro", () => {
    expect(invoiceMonthLabel("2026-12-29", "2027-01-17")).toBe("Fatura de Jan/2027");
  });

  it("ignora datas malformadas", () => {
    expect(invoiceMonthLabel("2026-11", "2026-12-17")).toBeNull();
    expect(invoiceMonthLabel("2026-11-29", "x")).toBeNull();
  });
});
