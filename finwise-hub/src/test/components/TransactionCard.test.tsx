import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TransactionCard } from "@/components/transactions/TransactionCard";
import type { DisplayTransaction } from "@/components/transactions/display-transaction";

vi.mock("@/hooks/useValuesVisibility", () => ({
  useFormatCurrency: () => (value: number) => `R$ ${value}`,
}));
vi.mock("@/hooks/useDataScope", () => ({
  useDataScope: () => ({ isReadOnly: () => false }),
}));
vi.mock("@/components/OwnerBadge", () => ({ OwnerBadge: () => null }));

const tx: DisplayTransaction = {
  id: "t1",
  date: "2026-11-10",
  description: "Pix recebido",
  category: "Receitas",
  subCategory: null,
  type: "income",
  amount: 100,
  account: "Banco Bradesco",
  accountType: "savings",
  status: "confirmed",
  connected: false,
  excludedFromTotals: false,
  isTransfer: false,
  isGoalContribution: false,
  installment: null,
  needsReview: false,
};

const renderCard = (overrides: Partial<DisplayTransaction> = {}) =>
  render(
    <MemoryRouter>
      <ul>
        <TransactionCard tx={{ ...tx, ...overrides }} onOpen={vi.fn()} onConfirm={vi.fn()} onDelete={vi.fn()} />
      </ul>
    </MemoryRouter>,
  );

describe("TransactionCard — conta", () => {
  it("mostra o tipo da conta junto do nome", () => {
    renderCard();

    expect(screen.getByText(/Banco Bradesco \| Poupança/)).toBeInTheDocument();
  });

  it("sem tipo mostra só o nome, e sem conta não sobra separador", () => {
    const { unmount } = renderCard({ accountType: undefined });
    expect(screen.getByText(/Banco Bradesco/)).toBeInTheDocument();
    expect(screen.queryByText(/\|/)).not.toBeInTheDocument();
    unmount();

    renderCard({ account: "", accountType: undefined });
    expect(screen.getByText("Receitas")).toBeInTheDocument();
  });
});

describe("TransactionCard — motivo da exclusão", () => {
  it.each([
    ["bill_payment", "Pagamento de fatura"],
    ["own_transfer", "Transferência entre suas contas"],
    ["investment", "Aplicação"],
    ["goal_contribution", "Aporte em meta"],
    ["manual", "Marcada por você"],
  ] as const)("mostra a etiqueta de %s", (reason, label) => {
    renderCard({ excludedFromTotals: true, exclusionReason: reason });

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("sem motivo não mostra etiqueta", () => {
    renderCard({ excludedFromTotals: true, exclusionReason: null });

    expect(screen.queryByText("Pagamento de fatura")).not.toBeInTheDocument();
  });
});

describe("TransactionCard — mês da fatura", () => {
  it("mostra a data da compra com a fatura ao lado quando caem em meses diferentes", () => {
    renderCard({ date: "2026-11-29", invoiceMonth: "Fatura de Dez/2026" });

    expect(screen.getByText(/29\/11.*Fatura de Dez\/2026/)).toBeInTheDocument();
  });

  it("sem nota mostra só a data", () => {
    renderCard({ date: "2026-11-05", invoiceMonth: null });

    expect(screen.getByText(/^05\/11\/2026$/)).toBeInTheDocument();
  });
});
