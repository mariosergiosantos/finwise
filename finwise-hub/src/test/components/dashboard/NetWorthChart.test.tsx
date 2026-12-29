import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ApiError } from "@/lib/api";
import { useNetWorthHistory, type NetWorthMonth } from "@/hooks/useAnalytics";
import { NetWorthChart, NetWorthTooltip } from "@/components/dashboard/NetWorthChart";
import { HIDDEN_VALUE_MASK, ValuesVisibilityProvider } from "@/hooks/useValuesVisibility";

vi.mock("@/hooks/useAnalytics");

const refetch = vi.fn();
const query = (over: object) =>
  vi.mocked(useNetWorthHistory).mockReturnValue({ data: undefined, isLoading: false, isError: false, error: null, refetch, ...over } as never);

const month = (over: Partial<NetWorthMonth>): NetWorthMonth => ({
  month: "2026-12", accounts: 1000, investments: 2000, financings: 500, creditCards: 0, total: 2500, estimated: false, current: false, ...over,
});
const HISTORY = [
  month({ month: "2026-10", accounts: 900, investments: null, financings: null, total: null, estimated: true }),
  month({ month: "2026-11" }),
  month({ current: true }),
];

/** `toLocaleString` separa "R$" do valor com espaço rígido. */
const text = (element: HTMLElement) => element.textContent?.replace(/\u00a0/g, " ");

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("NetWorthChart", () => {
  it("lista cada mês na tabela acessível, com dívida negativa e sem inventar o que falta", () => {
    query({ data: { months: HISTORY } });
    render(<NetWorthChart />);

    const cells = (name: RegExp) => within(screen.getByRole("row", { name })).getAllByRole("cell").map(text);
    expect(cells(/out\/26/)).toEqual(["R$ 900,00", "Sem registro", "Sem registro", "R$ 0,00", "Sem registro"]);
    expect(cells(/dez\/26/)).toEqual(["R$ 1.000,00", "R$ 2.000,00", "-R$ 500,00", "R$ 0,00", "R$ 2.500,00"]);
    expect(screen.getByText(/Até out\/26 há meses sem total/)).toBeInTheDocument();
  });

  it("avisa também quando o mês sem registro está no meio", () => {
    query({ data: { months: [HISTORY[1], { ...HISTORY[0], month: "2026-11" }, HISTORY[2]] } });
    render(<NetWorthChart />);
    expect(screen.getByText(/Até nov\/26 há meses sem total/)).toBeInTheDocument();
  });

  it("sem meses parciais não mostra o aviso", () => {
    query({ data: { months: HISTORY.slice(1) } });
    render(<NetWorthChart />);
    expect(screen.queryByText(/meses sem total/)).not.toBeInTheDocument();
  });

  it("com um mês só explica quando o histórico começa", () => {
    query({ data: { months: [month({ current: true })] } });
    render(<NetWorthChart />);
    expect(screen.getByText("O histórico começa neste mês")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("carregando não mostra vazio nem erro", () => {
    query({ isLoading: true });
    render(<NetWorthChart />);
    expect(screen.queryByText("O histórico começa neste mês")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("erro oferece tentar de novo", () => {
    query({ isError: true, error: new Error("falhou") });
    render(<NetWorthChart />);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("plano sem acesso (402) não ocupa espaço", () => {
    query({ isError: true, error: new ApiError("plano", 402, {}) });
    const { container } = render(<NetWorthChart />);
    expect(container).toBeEmptyDOMElement();
  });

  it("ocultar valores mascara a tabela", () => {
    localStorage.setItem("finwise-hide-values", "1");
    query({ data: { months: HISTORY } });
    render(<ValuesVisibilityProvider><NetWorthChart /></ValuesVisibilityProvider>);
    expect(within(screen.getByRole("row", { name: /dez\/26/ })).getAllByRole("cell").map(text)).toEqual(Array(5).fill(HIDDEN_VALUE_MASK));
  });
});

describe("NetWorthTooltip", () => {
  const row = { label: "out/26", source: HISTORY[0], accounts: 900, investments: null, financings: null, creditCards: -50, total: null };

  it("mostra as partes e marca a estimativa", () => {
    const { container } = render(<NetWorthTooltip active payload={[{ payload: row }]} />);
    expect(text(container)).toContain("out/26 · estimativa");
    expect(text(container)).toContain("Cartões-R$ 50,00");
    expect(text(container)).toContain("TotalSem registro");
  });

  it("não aparece fora do gráfico", () => {
    const { container } = render(<NetWorthTooltip active={false} payload={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
