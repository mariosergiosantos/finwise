import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ForecastTooltip } from "@/components/forecast/ForecastChart";
import { ForecastCard } from "@/components/dashboard/ForecastCard";
import { useCashForecast, useIgnoreForecastItem, type CashForecast } from "@/hooks/useCashForecast";
import { ApiError } from "@/lib/api";
import Forecast from "@/pages/Forecast";

vi.mock("@/hooks/useCashForecast", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/useCashForecast")>("@/hooks/useCashForecast")),
  useCashForecast: vi.fn(),
  useIgnoreForecastItem: vi.fn(),
}));
vi.mock("@/hooks/useValuesVisibility", () => ({
  useFormatCurrency: () => (value: number) => `R$ ${value}`,
  useValuesVisibility: () => ({ hidden: false }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/UpgradeRequiredCard", () => ({ UpgradeRequiredCard: ({ title }: { title: string }) => <div>Upgrade: {title}</div> }));

const item = (over: Partial<CashForecast["items"][number]>): CashForecast["items"][number] => ({
  key: "k", date: "2027-01-05", description: "Aluguel", type: "expense", amount: 800, origin: "recurring", partial: false, ignored: false, ...over,
});
const forecast: CashForecast = {
  hasCashAccount: true,
  startBalance: 1000,
  days: [{ date: "2026-12-28", certain: 1000, realistic: 1000 }, { date: "2027-01-27", certain: 200, realistic: -150 }],
  negativeOn: { certain: null, realistic: "2027-01-20" },
  items: [
    item({ key: "salario", description: "Salário", type: "income", amount: 3000, origin: "detected" }),
    item({ key: "aluguel" }),
    item({ key: "fatura", description: "Fatura Nubank", amount: 500, origin: "card_bill", partial: true }),
    item({ key: "academia", description: "Academia", amount: 90, ignored: true }),
  ],
  averageMonthlySpending: { accounts: 200, cards: 150 },
  cardsWithoutCycle: ["XP"],
};

const mutate = vi.fn();
const refetch = vi.fn();
const query = (over: Record<string, unknown>) =>
  vi.mocked(useCashForecast).mockReturnValue({ data: forecast, isLoading: false, error: null, refetch, ...over } as never);
const renderPage = () => render(<MemoryRouter><Forecast /></MemoryRouter>);
const renderCard = () => render(<MemoryRouter><ForecastCard /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useIgnoreForecastItem).mockReturnValue({ mutate, isPending: false } as never);
  query({});
});

describe("Previsão", () => {
  it("mostra o saldo previsto, o dia em que fica negativo, os totais sem os ignorados e o cartão de fora", () => {
    renderPage();
    expect(screen.getByText("Saldo previsto em 27/01/2027").parentElement).toHaveTextContent("R$ -150");
    expect(screen.getByText("Com os gastos do dia a dia, o saldo fica negativo em 20/01/2027.")).toBeInTheDocument();
    expect(screen.getByText("A receber").parentElement).toHaveTextContent("R$ 3000");
    expect(screen.getByText("A pagar").parentElement).toHaveTextContent("R$ 1300");
    expect(screen.getByText("Gasto médio por mês").parentElement).toHaveTextContent("R$ 350");
    expect(screen.getByText(/falta do dia de vencimento: XP/)).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Saldo previsto por dia" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Dia", "Só compromissos", "Com gastos do dia a dia"]);
  });

  it("mostra a origem de cada item, ignora e volta a contar", async () => {
    renderPage();
    expect(screen.getByText("Detectado")).toBeInTheDocument();
    expect(screen.getByText("parcial, ainda recebe compras")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ignorar: Aluguel, 05/01/2027" }));
    expect(mutate).toHaveBeenLastCalledWith({ itemKey: "aluguel", ignored: true });
    await userEvent.click(screen.getByRole("button", { name: "Voltar a contar: Academia, 05/01/2027" }));
    expect(mutate).toHaveBeenLastCalledWith({ itemKey: "academia", ignored: false });
  });

  it("troca o período", async () => {
    renderPage();
    expect(useCashForecast).toHaveBeenLastCalledWith(30);
    await userEvent.click(screen.getByRole("button", { name: "90 dias" }));
    expect(useCashForecast).toHaveBeenLastCalledWith(90);
    expect(screen.getByRole("button", { name: "90 dias" })).toHaveAttribute("aria-pressed", "true");
  });

  it("com pouco histórico só existe a linha dos compromissos; sem item, explica como aparecem", () => {
    query({
      data: {
        ...forecast, items: [], averageMonthlySpending: null, cardsWithoutCycle: [], negativeOn: { certain: "2027-01-10", realistic: null },
        days: forecast.days.map((day) => ({ ...day, realistic: null })),
      },
    });
    renderPage();
    expect(screen.getByText(/Com 30 dias de histórico/)).toBeInTheDocument();
    expect(screen.getByText("Só com os compromissos, o saldo fica negativo em 10/01/2027.")).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
    expect(screen.getByText("Nada previsto neste período")).toBeInTheDocument();
    expect(screen.queryByText("Gasto médio por mês")).not.toBeInTheDocument();
  });

  it("saldo que já está negativo não ganha data futura", () => {
    query({ data: { ...forecast, startBalance: -10, negativeOn: { certain: "2026-12-28", realistic: "2026-12-28" } } });
    renderPage();
    expect(screen.getByText("O saldo já está negativo hoje.")).toBeInTheDocument();
    expect(screen.queryByText(/fica negativo em/)).not.toBeInTheDocument();
  });

  it("sem conta de dinheiro explica o que falta, sem saldo inventado", () => {
    query({ data: { ...forecast, hasCashAccount: false } });
    renderPage();
    expect(screen.getByText("Nenhuma conta com saldo para prever")).toBeInTheDocument();
    expect(screen.queryByText(/Saldo previsto/)).not.toBeInTheDocument();
  });

  it("carregando, erro com nova tentativa e plano sem acesso", async () => {
    query({ data: undefined, isLoading: true });
    const { unmount } = renderPage();
    expect(screen.getByLabelText("Carregando previsão")).toBeInTheDocument();
    unmount();

    query({ data: undefined, error: new Error("x") });
    const failed = renderPage();
    await userEvent.click(screen.getByRole("button", { name: /tentar/i }));
    expect(refetch).toHaveBeenCalled();
    failed.unmount();

    query({ data: undefined, error: new ApiError("plano", 402, {}) });
    renderPage();
    expect(screen.getByText("Upgrade: Previsão de caixa")).toBeInTheDocument();
  });
});

describe("ForecastTooltip", () => {
  it("mostra as linhas que existem; inativo não mostra nada", () => {
    const { container, rerender } = render(<ForecastTooltip />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ForecastTooltip active payload={[{ payload: { date: "2027-01-05", certain: 10, realistic: null } }]} />);
    expect(screen.getByText("05/01/2027")).toBeInTheDocument();
    expect(screen.queryByText("Com gastos do dia a dia")).not.toBeInTheDocument();
  });
});

describe("ForecastCard", () => {
  it("resume os 30 dias e leva à página", () => {
    renderCard();
    expect(screen.getByRole("region", { name: "Previsão de caixa" })).toHaveTextContent("R$ -150");
    expect(screen.getByRole("link", { name: "Ver previsão" })).toHaveAttribute("href", "/forecast");
  });

  it.each([
    ["plano sem acesso ou erro", { data: undefined, error: new ApiError("plano", 402, {}) }],
    ["sem conta de dinheiro", { data: { ...forecast, hasCashAccount: false } }],
  ])("some: %s", (_name, state) => {
    query(state);
    const { container } = renderCard();
    expect(container).toBeEmptyDOMElement();
  });
});
