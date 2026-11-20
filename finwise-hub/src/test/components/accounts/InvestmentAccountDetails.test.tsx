import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { InvestmentAccountDetails } from "@/components/accounts/InvestmentAccountDetails";
import { useInvestmentsSummary } from "@/hooks/useInvestments";

vi.mock("@/hooks/useInvestments");
vi.mock("@/hooks/useValuesVisibility", () => ({
  useFormatCurrency: () => (value: number) => `R$ ${value.toFixed(2)}`,
}));

const summary = (data: unknown, extra: Record<string, unknown> = {}) =>
  ({ data, isLoading: false, isError: false, ...extra }) as unknown as ReturnType<typeof useInvestmentsSummary>;

beforeEach(() => vi.clearAllMocks());

describe("InvestmentAccountDetails", () => {
  it("mostra só o valor investido nesta conta, sem caixa, link nem texto de ajuda", () => {
    vi.mocked(useInvestmentsSummary).mockReturnValue(
      summary({ byAccount: { "acc-1": { invested: 1000, current: 1100 }, "acc-2": { invested: 5, current: 5 } } }),
    );
    const { container } = render(<InvestmentAccountDetails accountId="acc-1" />);

    expect(screen.getByText("Investido")).toBeInTheDocument();
    // Valor atual das posições desta conta, não o de outras contas.
    expect(screen.getByText("R$ 1100.00")).toBeInTheDocument();
    expect(screen.queryByText("Caixa")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.querySelectorAll("p")).toHaveLength(2);
  });

  it("sem posições nessa conta, o investido é zero", () => {
    vi.mocked(useInvestmentsSummary).mockReturnValue(summary({ byAccount: {} }));
    render(<InvestmentAccountDetails accountId="acc-1" />);

    expect(screen.getByText("R$ 0.00")).toBeInTheDocument();
  });

  it("resumo antigo sem byAccount também mostra zero", () => {
    vi.mocked(useInvestmentsSummary).mockReturnValue(summary({}));
    render(<InvestmentAccountDetails accountId="acc-1" />);

    expect(screen.getByText("R$ 0.00")).toBeInTheDocument();
  });

  it("enquanto carrega mostra um esqueleto, sem número inventado", () => {
    vi.mocked(useInvestmentsSummary).mockReturnValue(summary(undefined, { isLoading: true }));
    const { container } = render(<InvestmentAccountDetails accountId="acc-1" />);

    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    expect(screen.queryByText("R$ 0.00")).not.toBeInTheDocument();
  });

  it("se o patrimônio não estiver disponível (plano ou erro), avisa em vez de mostrar zero", () => {
    vi.mocked(useInvestmentsSummary).mockReturnValue(summary(undefined, { isError: true }));
    render(<InvestmentAccountDetails accountId="acc-1" />);

    expect(screen.getByText(/Indisponível no seu plano ou no momento/)).toBeInTheDocument();
    expect(screen.queryByText("R$ 0.00")).not.toBeInTheDocument();
  });
});
