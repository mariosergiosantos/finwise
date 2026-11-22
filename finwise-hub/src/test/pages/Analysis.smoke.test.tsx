import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Analysis from "@/pages/Analysis";
import { useAnalyticsOverview, useUpdateIncomePlan } from "@/hooks/useAnalytics";
import { ApiError } from "@/lib/api";
import { currentPeriod, previousPeriod } from "@/lib/period";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({
    children,
    title,
    subtitle,
  }: {
    children: React.ReactNode;
    title: string;
    subtitle?: string;
  }) => (
    <div data-testid="layout">
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </div>
  ),
}));

vi.mock("recharts", () => ({
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  Legend: () => null,
}));

vi.mock("@/hooks/useAnalytics");

const q = (data: unknown, isLoading = false) =>
  ({ data, isLoading, isError: false, error: null } as any);

const mockOverview = {
  period: { month: 5, year: 2026 },
  totalSpent: 3200,
  totalIncome: 8000,
  plan: { essentialPct: 60, lifestylePct: 20, futurePct: 20, preset: "60-20-20", isCustomized: true },
  buckets: [
    { key: "essential", amount: 3500, percent: 43.8, targetPct: 60, targetAmount: 4800, status: "ok" },
    { key: "lifestyle", amount: 2000, percent: 25, targetPct: 20, targetAmount: 1600, status: "over" },
    { key: "future", amount: 1200, percent: 15, targetPct: 20, targetAmount: 1600, status: "under" },
  ],
  unclassified: {
    amount: 380,
    percent: 4.8,
    categories: [
      { id: "c-pets", name: "Pets", isSystem: false, amount: 300 },
      { id: "c-alim", name: "Alimentação", isSystem: true, amount: 80 },
    ],
  },
  changes: {
    monthsCompared: 3,
    previousAverage: 2857.14,
    deltaPercent: 12,
    categories: [
      { category: "Restaurantes", current: 900, average: 480, delta: 420 },
      { category: "Transporte", current: 200, average: 350, delta: -150 },
    ],
  },
  savingsOpportunities: [
    { kind: "subscription_increased", name: "NETFLIX", amount: 44.9, previousAmount: 39.9 },
    { kind: "subscription_duplicate", name: "SPOTIFY", amount: 21.9, previousAmount: 21.9 },
    { kind: "budget_over", name: "Lazer", amount: 650, budgetLimit: 500, excess: 150 },
  ],
  spendingByCategory: [{ category: "Mercado", amount: 650, percentage: 20 }],
  topSubcategories: [{ subcategory: "Supermercado", category: "Mercado", amount: 650, percentage: 20 }],
};

const mutateAsync = vi.fn();

function renderPage() {
  return render(<MemoryRouter><Analysis /></MemoryRouter>);
}

describe("Analysis page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutateAsync.mockResolvedValue({});
    vi.mocked(useAnalyticsOverview).mockReturnValue(q(mockOverview));
    vi.mocked(useUpdateIncomePlan).mockReturnValue({ mutateAsync, isPending: false } as any);
  });

  it("bloco 1: mostra as fatias contra o plano do usuário", () => {
    renderPage();

    expect(screen.getByText("Estou no plano?")).toBeInTheDocument();
    expect(screen.getByText("60-20-20")).toBeInTheDocument();
    const essential = within(screen.getByTestId("bucket-essential"));
    expect(essential.getByText("Essencial")).toBeInTheDocument();
    expect(essential.getByText("43.8%")).toBeInTheDocument();
    expect(essential.getByText("Sobram R$ 1.300,00")).toBeInTheDocument();
    expect(within(screen.getByTestId("bucket-lifestyle")).getByText("R$ 400,00 acima do plano")).toBeInTheDocument();
    expect(within(screen.getByTestId("bucket-future")).getByText("Faltam R$ 400,00")).toBeInTheDocument();
  });

  it("cores: o que sobra é verde, o que estoura ou falta é vermelho e o total de gastos é vermelho", () => {
    renderPage();

    expect(screen.getByText("Sobram R$ 1.300,00").className).toContain("text-positive");
    expect(screen.getByText("R$ 400,00 acima do plano").className).toContain("text-negative");
    expect(screen.getByText("Faltam R$ 400,00").className).toContain("text-negative");
    const spent = screen.getByText("Total de gastos no mês").nextElementSibling as HTMLElement;
    expect(spent.className).toContain("text-negative");
  });

  it("bloco 1: Futuro atingido mostra a meta da fatia cumprida", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q({
      ...mockOverview,
      buckets: [{ key: "future", amount: 2000, percent: 25, targetPct: 20, targetAmount: 1600, status: "ok" }],
    }));

    renderPage();

    expect(screen.getByText("Meta da fatia atingida")).toBeInTheDocument();
  });

  it("bloco 1: avisa o sem tipo e leva cada caso à ação certa", () => {
    renderPage();

    expect(screen.getByRole("note")).toHaveTextContent("R$ 380,00 sem tipo ficaram fora das fatias");
    expect(screen.getByRole("link", { name: "definir o tipo da categoria" })).toHaveAttribute("href", "/settings?tab=personalization");
    // Categoria do sistema não é editável: a saída é escolher a subcategoria.
    expect(screen.getByRole("link", { name: "escolher a subcategoria das transações" })).toHaveAttribute("href", "/transactions");
  });

  it("bloco 1: sem sem-tipo, não mostra o aviso", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q({ ...mockOverview, unclassified: { amount: 0, percent: 0, categories: [] } }));

    renderPage();

    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("bloco 2: compara com a média dos meses anteriores", () => {
    renderPage();

    expect(screen.getByText("O que mudou")).toBeInTheDocument();
    expect(screen.getByText(/\+12% vs\. média de 3 meses anteriores/)).toBeInTheDocument();
    const changes = within(screen.getByRole("list", { name: "Maiores variações por categoria" }));
    expect(changes.getByText("Restaurantes")).toBeInTheDocument();
    expect(changes.getByText("+R$ 420,00")).toBeInTheDocument();
    expect(changes.getByText("−R$ 150,00")).toBeInTheDocument();
  });

  it("bloco 2: um mês só de histórico usa o singular; sem histórico avisa", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q({
      ...mockOverview,
      changes: { monthsCompared: 1, previousAverage: 3000, deltaPercent: -5, categories: [] },
    }));
    const { unmount } = renderPage();
    expect(screen.getByText(/-5% vs\. média de 1 mês anterior/)).toBeInTheDocument();
    unmount();

    vi.mocked(useAnalyticsOverview).mockReturnValue(q({
      ...mockOverview,
      changes: { monthsCompared: 0, previousAverage: null, deltaPercent: null, categories: [] },
    }));
    renderPage();
    expect(screen.getByText("Sem meses anteriores para comparar")).toBeInTheDocument();
  });

  it("bloco 3: lista assinaturas que subiram ou duplicaram e orçamentos estourados", () => {
    renderPage();

    expect(screen.getByText("NETFLIX aumentou")).toBeInTheDocument();
    expect(screen.getByText("de R$ 39,90 para R$ 44,90")).toBeInTheDocument();
    expect(screen.getByText("SPOTIFY cobrada em duplicidade")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Orçamento de Lazer estourado/ })).toHaveAttribute("href", "/budgets");
    expect(screen.getByText("R$ 150,00 acima do limite de R$ 500,00")).toBeInTheDocument();
  });

  it("não mostra mais Meta de Saúde, Gastos por instituição nem a tabela Orçado x gasto", () => {
    renderPage();

    expect(screen.queryByText("Meta de Saúde")).not.toBeInTheDocument();
    expect(screen.queryByText("Gastos por instituição")).not.toBeInTheDocument();
    expect(screen.queryByText("Orçado x gasto")).not.toBeInTheDocument();
  });

  it("renders loading placeholders", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q(undefined, true));

    renderPage();

    expect(screen.getByTestId("layout")).toBeInTheDocument();
    expect(screen.queryByText("Estou no plano?")).toBeInTheDocument();
  });

  it("sem receita, explica que a divisão precisa de receitas", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q({ ...mockOverview, totalIncome: 0 }));

    renderPage();

    expect(screen.getByText(/Nenhuma receita registrada neste mês/i)).toBeInTheDocument();
    expect(screen.queryByTestId("bucket-essential")).not.toBeInTheDocument();
  });

  it("estados vazios dos gráficos e das oportunidades", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q({
      ...mockOverview,
      savingsOpportunities: [],
      spendingByCategory: [],
      topSubcategories: [],
    }));

    renderPage();

    expect(screen.getByText(/Nada fora do padrão neste mês/i)).toBeInTheDocument();
    expect(screen.getByText(/Nenhum gasto encontrado/i)).toBeInTheDocument();
    expect(screen.getByText(/Nenhuma subcategoria identificada/i)).toBeInTheDocument();
  });

  describe("editar o plano", () => {
    it("modelo pronto preenche os percentuais e salva", async () => {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /Editar plano/ }));

      const dialog = within(await screen.findByRole("dialog"));
      expect(dialog.getByRole("button", { name: /60-20-20/ })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(dialog.getByRole("button", { name: /70-20-10/ }));
      expect(dialog.getByLabelText("Essencial")).toHaveValue("70");
      expect(dialog.getByLabelText("Futuro")).toHaveValue("10");
      fireEvent.click(dialog.getByRole("button", { name: "Salvar plano" }));

      await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({
        essentialPct: 70, lifestylePct: 20, futurePct: 10, preset: "70-20-10",
      }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("percentuais próprios viram 'custom' e só salvam somando 100", async () => {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /Editar plano/ }));
      const dialog = within(await screen.findByRole("dialog"));

      fireEvent.change(dialog.getByLabelText("Essencial"), { target: { value: "65" } });
      expect(dialog.getByRole("status")).toHaveTextContent("Total: 105% — precisa somar 100%");
      expect(dialog.getByRole("button", { name: "Salvar plano" })).toBeDisabled();

      fireEvent.change(dialog.getByLabelText("Estilo de vida"), { target: { value: "15" } });
      expect(dialog.getByRole("status")).toHaveTextContent("Total: 100%");
      fireEvent.click(dialog.getByRole("button", { name: "Salvar plano" }));

      await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({
        essentialPct: 65, lifestylePct: 15, futurePct: 20, preset: "custom",
      }));
    });

    it("recusa valor que não é inteiro de 0 a 100", async () => {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /Editar plano/ }));
      const dialog = within(await screen.findByRole("dialog"));

      fireEvent.change(dialog.getByLabelText("Futuro"), { target: { value: "2.5" } });

      expect(dialog.getByRole("status")).toHaveTextContent("Use números inteiros de 0 a 100.");
      expect(dialog.getByRole("button", { name: "Salvar plano" })).toBeDisabled();
    });

    it("erro ao salvar mantém o diálogo aberto", async () => {
      mutateAsync.mockRejectedValue(new Error("falhou"));
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /Editar plano/ }));
      const dialog = within(await screen.findByRole("dialog"));

      fireEvent.click(dialog.getByRole("button", { name: "Salvar plano" }));

      await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });

  // /analytics/overview é feature paga (Análises Avançadas), de propósito. Antes desta
  // correção, a página não tratava o erro: `data` ficava undefined e todo card renderizava
  // como se o usuário simplesmente não tivesse gastos ou receitas — para alguém com
  // transações reais no período, isso é enganoso. Deve mostrar um convite pra upgrade.
  it("mostra convite para upgrade quando a API recusa por falta do plano (402)", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiError("Esta funcionalidade requer um plano superior.", 402, {
        featureKey: "advanced_analytics",
      }),
    } as any);

    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.getByText(/disponível nos planos pagos/i)).toBeInTheDocument();
    expect(screen.getByText(/requer um plano superior/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /upgrade|planos/i })).toHaveAttribute(
      "href",
      "/settings?tab=plan",
    );
    // Nao deve fingir que ha dados: os blocos nao aparecem.
    expect(screen.queryByText("Estou no plano?")).not.toBeInTheDocument();
  });

  it("não mostra o convite de upgrade para outros tipos de erro", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiError("Erro interno", 500, null),
    } as any);

    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.queryByRole("link", { name: /upgrade|planos/i })).not.toBeInTheDocument();
  });
});

describe("Analysis page — falha ao carregar", () => {
  // Antes: qualquer erro que não fosse 402 deixava a tela em skeleton para sempre.
  it("mostra o erro com 'Tentar de novo' quando a análise falha (não é falta de plano)", async () => {
    const refetch = vi.fn();
    vi.mocked(useAnalyticsOverview).mockReturnValue({
      data: undefined, isLoading: false, isError: true, error: new ApiError("Erro interno", 500, null), refetch,
    } as any);
    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar/i);

    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe("Analysis page — seletor de período padrão", () => {
  const lastCall = () => {
    const { calls } = vi.mocked(useAnalyticsOverview).mock;
    return calls[calls.length - 1];
  };

  beforeEach(() => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q(mockOverview));
    vi.mocked(useUpdateIncomePlan).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as any);
  });

  it("usa o mesmo navegador de mês do Dashboard e começa no mês atual", () => {
    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.getByRole("group", { name: "Período" })).toBeInTheDocument();
    expect(lastCall()).toEqual([currentPeriod().month, currentPeriod().year]);
  });

  it("voltar um mês refaz a consulta com o mês anterior", () => {
    render(<MemoryRouter><Analysis /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    const previous = previousPeriod(currentPeriod());
    expect(lastCall()).toEqual([previous.month, previous.year]);
  });
});

describe("Analysis page — links para as transações", () => {
  // Antes todos levavam a /transactions sem filtro: a pessoa lia "Netflix aumentou" e caía na lista inteira.
  it("assinatura que subiu ou duplicou leva às transações já filtradas pelo nome", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q(mockOverview));
    vi.mocked(useUpdateIncomePlan).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as any);
    render(<MemoryRouter><Analysis /></MemoryRouter>);

    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));

    expect(hrefs).toContain("/transactions?busca=NETFLIX");
    expect(hrefs).toContain("/transactions?busca=SPOTIFY");
  });
});
