import { movesBetweenAccounts } from '@/components/transactions/display-transaction';
import { describe, expect, it } from "vitest";
import { isForecast, statusBadgeLabel, statusBadgeTitle } from "@/components/transactions/display-transaction";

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

describe('movesBetweenAccounts', () => {
  const base = { isTransfer: true, isInvestmentMovement: false, excludedFromTotals: true };

  it('é neutro em transferência e em aporte que fica fora dos totais', () => {
    expect(movesBetweenAccounts(base)).toBe(true);
    expect(movesBetweenAccounts({ ...base, isInvestmentMovement: true })).toBe(true);
  });

  it('não é neutro quando o aporte ou resgate conta nos totais, nem em lançamento comum', () => {
    expect(movesBetweenAccounts({ ...base, isInvestmentMovement: true, excludedFromTotals: false })).toBe(false);
    expect(movesBetweenAccounts({ ...base, isTransfer: false })).toBe(false);
  });
});
