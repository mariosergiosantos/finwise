import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CreditCardDetails } from "@/components/accounts/CreditCardDetails";
import type { CreditCardOverview } from "@/hooks/useAccounts";

vi.mock("@/hooks/useValuesVisibility", () => ({
  useFormatCurrency: () => (value: number) => `R$ ${value.toFixed(2)}`,
}));

const connected: CreditCardOverview = {
  accountId: "card-1",
  connected: true,
  creditLimit: 22000,
  availableCreditLimit: 1015.87,
  usedLimit: 20984.13,
  outstanding: 20984.13,
  lastClosedBill: { dueDate: "2026-11-03", totalAmount: 12085.29 },
  openBill: { month: "2026-12", estimatedAmount: 7300, partial: true },
};

describe("CreditCardDetails", () => {
  it("cartao conectado: limite utilizado, disponivel, fatura em aberto parcial e ultima fatura", () => {
    render(<CreditCardDetails overview={connected} onShowBills={vi.fn()} />);

    expect(screen.getByText("Limite utilizado")).toBeInTheDocument();
    expect(screen.getByText("R$ 20984.13")).toBeInTheDocument();
    expect(screen.getByText(/de R\$ 22000.00/)).toBeInTheDocument();
    expect(screen.getByText(/Disponível R\$ 1015.87/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Limite utilizado" })).toHaveAttribute("aria-valuetext", "95% do limite");

    expect(screen.getByText("Fatura em aberto")).toBeInTheDocument();
    expect(screen.getByText("parcial")).toBeInTheDocument();
    expect(screen.getByText("R$ 7300.00")).toBeInTheDocument();
    expect(screen.getByText(/dezembro de 2026/)).toBeInTheDocument();

    expect(screen.getByText("Última fatura fechada")).toBeInTheDocument();
    expect(screen.getByText("R$ 12085.29")).toBeInTheDocument();
    expect(screen.getByText(/vence 03\/11\/2026/)).toBeInTheDocument();
  });

  it("a fatura em aberto vem antes do limite e da ultima fatura", () => {
    render(<CreditCardDetails overview={connected} onShowBills={vi.fn()} />);

    const before = (first: string, second: string) =>
      Boolean(screen.getByText(first).compareDocumentPosition(screen.getByText(second)) & Node.DOCUMENT_POSITION_FOLLOWING);

    expect(before("Fatura em aberto", "Limite utilizado")).toBe(true);
    expect(before("Limite utilizado", "Última fatura fechada")).toBe(true);
  });

  it("explica que a fatura em aberto e estimada", () => {
    render(<CreditCardDetails overview={connected} onShowBills={vi.fn()} />);

    expect(screen.getByText(/o banco informa o valor final quando a fatura fecha/i)).toBeInTheDocument();
  });

  it("abre o historico de faturas", () => {
    const onShowBills = vi.fn();
    render(<CreditCardDetails overview={connected} onShowBills={onShowBills} />);

    fireEvent.click(screen.getByRole("button", { name: "Ver faturas" }));

    expect(onShowBills).toHaveBeenCalled();
  });

  it("sem limite do banco mostra o total em aberto e avisa", () => {
    render(
      <CreditCardDetails
        overview={{ ...connected, creditLimit: null, availableCreditLimit: null, usedLimit: 11605.88, outstanding: 11605.88 }}
        onShowBills={vi.fn()}
      />,
    );

    expect(screen.getByText("Total em aberto")).toBeInTheDocument();
    expect(screen.getByText("R$ 11605.88")).toBeInTheDocument();
    expect(screen.getByText("Limite não informado pelo banco")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("sem fatura fechada ainda avisa em vez de mostrar valor", () => {
    render(<CreditCardDetails overview={{ ...connected, lastClosedBill: null }} onShowBills={vi.fn()} />);

    expect(screen.getByText("Nenhuma fatura fechada ainda")).toBeInTheDocument();
  });

  it("cartao manual mostra so o gasto acumulado, sem fatura nem botao de faturas", () => {
    render(
      <CreditCardDetails
        overview={{ ...connected, connected: false, creditLimit: null, availableCreditLimit: null, usedLimit: 350.4, outstanding: 350.4, lastClosedBill: null, openBill: null }}
        onShowBills={vi.fn()}
      />,
    );

    expect(screen.getByText("Gasto acumulado")).toBeInTheDocument();
    expect(screen.getByText("R$ 350.40")).toBeInTheDocument();
    expect(screen.queryByText("Fatura em aberto")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver faturas" })).not.toBeInTheDocument();
  });
});
