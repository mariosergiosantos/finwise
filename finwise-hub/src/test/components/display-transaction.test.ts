import { describe, expect, it } from "vitest";
import { isForecast, statusBadgeLabel, statusBadgeTitle, invoiceInfo } from "@/components/transactions/display-transaction";

const NOW = new Date(2026, 10, 22, 15, 30); // 22/11/2026

describe("isForecast", () => {
  it("pendente com data depois de hoje é prevista", () => {
    expect(isForecast({ status: "pending", date: "2026-11-23T00:00:00.000Z" }, NOW)).toBe(true);
    expect(isForecast({ status: "pending", date: "2027-02-10" }, NOW)).toBe(true);
  });

  it("pendente de hoje ou do passado não é prevista", () => {
    expect(isForecast({ status: "pending", date: "2026-11-22" }, NOW)).toBe(false);
    expect(isForecast({ status: "pending", date: "2026-03-10T00:00:00.000Z" }, NOW)).toBe(false);
  });

  it("confirmada ou em revisão nunca é prevista, mesmo com data futura", () => {
    expect(isForecast({ status: "confirmed", date: "2027-02-10" }, NOW)).toBe(false);
    expect(isForecast({ status: "review", date: "2027-02-10" }, NOW)).toBe(false);
  });

  it("sem data de referência usa hoje", () => {
    expect(isForecast({ status: "pending", date: "2999-01-01" })).toBe(true);
    expect(isForecast({ status: "pending", date: "2000-01-01" })).toBe(false);
  });
});

describe("statusBadgeLabel / statusBadgeTitle", () => {
  it("'Prevista' com dica para a parcela futura", () => {
    const tx = { status: "pending" as const, date: "2999-01-01" };
    expect(statusBadgeLabel(tx)).toBe("Prevista");
    expect(statusBadgeTitle(tx)).toMatch(/Ainda não cobrada/);
  });

  it("'Pendente' e 'Em revisão' seguem como eram, sem dica", () => {
    expect(statusBadgeLabel({ status: "pending", date: "2000-01-01" })).toBe("Pendente");
    expect(statusBadgeLabel({ status: "review", date: "2999-01-01" })).toBe("Em revisão");
    expect(statusBadgeTitle({ status: "pending", date: "2000-01-01" })).toBeUndefined();
  });
});

describe("invoiceInfo", () => {
  it("rotula o mês da fatura e destaca quando difere do mês da compra", () => {
    expect(invoiceInfo({ date: "2026-11-29", billingMonth: "2026-12-01", invoiceDueDate: "2027-01-05" }))
      .toEqual({ label: "Fatura dez/2026", otherMonth: true, dueDate: "2027-01-05" });
    expect(invoiceInfo({ date: "2026-11-10T00:00:00.000Z", billingMonth: "2026-11-01T00:00:00.000Z" }))
      .toEqual({ label: "Fatura nov/2026", otherMonth: false, dueDate: null });
  });

  it("sem billingMonth não há o que mostrar", () => {
    expect(invoiceInfo({ date: "2026-11-29", billingMonth: null })).toBeNull();
    expect(invoiceInfo({ date: "2026-11-29" })).toBeNull();
  });
});
