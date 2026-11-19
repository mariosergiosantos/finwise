import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Investments from "@/pages/Investments";
import { useAuth } from "@/hooks/useAuth";
import {
  useCreateInvestment,
  useDeleteInvestment,
  useInvestments,
  useInvestmentsSummary,
  useUpdateInvestment,
} from "@/hooks/useInvestments";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));

vi.mock("recharts", () => ({
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: () => null,
  Legend: () => null,
}));

// Radix Select não abre de forma confiável no jsdom: um <select> nativo basta para testar o filtro.
vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    children,
    "aria-label": ariaLabel,
  }: {
    value: string;
    onValueChange: (v: string) => void;
    children: React.ReactNode;
    "aria-label"?: string;
  }) => (
    <select aria-label={ariaLabel} value={value} onChange={(e) => onValueChange(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => (
    <option value={value}>{children}</option>
  ),
}));

vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({
    data: [
      { id: "i1", name: "XP", sigla: "XP", color: "#000" },
      { id: "i2", name: "Nubank", sigla: "NU", color: "#800" },
    ],
    isLoading: false,
  }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
const accountsMock = vi.hoisted(() => ({
  accounts: [
    { id: "acc-it", name: "Investimentos", type: "investment", institutionId: "inst-it", institution: { id: "inst-it", name: "Itaú", sigla: "ITA", color: "#f59e0b" } },
  ] as unknown[],
}));
vi.mock("@/hooks/useAccounts", () => ({
  useAccounts: () => ({ data: accountsMock.accounts }),
  useOwnAccounts: () => ({ data: accountsMock.accounts }),
}));
vi.mock("@/components/accounts/InvestmentAccountSelect", () => ({
  InvestmentAccountSelect: ({ value, onChange }: { value: string | null; onChange: (account: unknown) => void }) => (
    <div>
      <span data-testid="selected-account">{value ?? "nenhuma"}</span>
      <button type="button" onClick={() => onChange(accountsMock.accounts[0])}>escolher-conta</button>
    </div>
  ),
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useInvestments");
vi.mock("@/hooks/use-toast");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as any;

const cdb = {
  id: "i1",
  name: "CDB Banco X",
  type: "fixed_income",
  institution: "Banco X",
  amount: 1000,
  currentValue: 1100,
  startDate: "2026-01-10",
  status: "active",
};

const lastFilters = () => {
  const calls = vi.mocked(useInvestments).mock.calls;
  return calls[calls.length - 1][2];
};
const lastPage = () => {
  const calls = vi.mocked(useInvestments).mock.calls;
  return calls[calls.length - 1][0];
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <Investments />
    </MemoryRouter>,
  );

describe("Investments page — filtros", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    vi.mocked(useInvestments).mockReturnValue(q({ data: [cdb], meta: { page: 1, limit: 20, total: 1 } }));
    vi.mocked(useInvestmentsSummary).mockReturnValue(
      q({
        totalInvested: 1000,
        totalCurrentValue: 1100,
        totalReturns: 100,
        returnPercentage: 10,
        count: 1,
        byType: {},
        byInstitution: {},
      }),
    );
    const mutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any;
    vi.mocked(useCreateInvestment).mockReturnValue(mutation);
    vi.mocked(useUpdateInvestment).mockReturnValue(mutation);
    vi.mocked(useDeleteInvestment).mockReturnValue(mutation);
    vi.mocked(useToast).mockReturnValue({ toast: vi.fn() } as any);
  });

  it("começa sem filtros e com resgatados ocultos", () => {
    renderPage();

    expect(lastFilters()).toEqual({ search: "", institution: "", type: "", includeRedeemed: false });
    expect(screen.getByLabelText("Mostrar resgatados")).not.toBeChecked();
    expect(screen.queryByRole("button", { name: /Limpar filtros/i })).not.toBeInTheDocument();
  });

  it("filtra por nome só depois da pausa na digitação", async () => {
    renderPage();

    fireEvent.change(screen.getByLabelText("Buscar por nome"), { target: { value: "tesouro" } });
    expect(lastFilters()?.search).toBe("");

    await waitFor(() => expect(lastFilters()?.search).toBe("tesouro"));
  });

  it("filtra por instituição escolhida no combo, e 'Todas' remove o filtro", () => {
    renderPage();
    const select = screen.getByLabelText("Filtrar por instituição");

    expect(screen.getByRole("option", { name: "Nubank" })).toBeTruthy();
    fireEvent.change(select, { target: { value: "XP" } });
    expect(lastFilters()?.institution).toBe("XP");

    fireEvent.change(select, { target: { value: "all" } });
    expect(lastFilters()?.institution).toBe("");
  });

  it("mostra o total da busca só com filtro, consultando o resumo filtrado", () => {
    renderPage();
    expect(screen.queryByRole("region", { name: "Total da busca" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Filtrar por instituição"), { target: { value: "XP" } });

    const total = screen.getByRole("region", { name: "Total da busca" });
    expect(total.textContent).toContain("1 ativo(s)");
    expect(total.textContent).toContain("Valor atual");
    expect(useInvestmentsSummary).toHaveBeenLastCalledWith({
      enabled: true,
      filters: { search: "", institution: "XP", type: "" },
    });
  });

  it("'Limpar filtros' volta o combo de instituição para 'Todas'", () => {
    renderPage();
    const select = screen.getByLabelText("Filtrar por instituição") as HTMLSelectElement;

    fireEvent.change(select, { target: { value: "XP" } });
    fireEvent.click(screen.getByRole("button", { name: /Limpar filtros/i }));

    expect(select.value).toBe("all");
    expect(screen.queryByRole("region", { name: "Total da busca" })).toBeNull();
  });

  it("filtra por tipo de alocação e 'Todos os tipos' remove o filtro", () => {
    renderPage();
    const select = screen.getByLabelText("Tipo de alocação");

    fireEvent.change(select, { target: { value: "crypto" } });
    expect(lastFilters()?.type).toBe("crypto");

    fireEvent.change(select, { target: { value: "all" } });
    expect(lastFilters()?.type).toBe("");
  });

  it("traz os resgatados ao ligar 'Mostrar resgatados'", () => {
    renderPage();

    fireEvent.click(screen.getByLabelText("Mostrar resgatados"));

    expect(lastFilters()?.includeRedeemed).toBe(true);
    expect(screen.getByRole("button", { name: /Limpar filtros/i })).toBeInTheDocument();
  });

  it("volta para a página 1 ao mudar um filtro", () => {
    vi.mocked(useInvestments).mockReturnValue(q({ data: [cdb], meta: { page: 1, limit: 1, total: 3 } }));
    renderPage();

    fireEvent.click(screen.getByText("2"));
    expect(lastPage()).toBe(2);

    fireEvent.click(screen.getByLabelText("Mostrar resgatados"));
    expect(lastPage()).toBe(1);
  });

  it("'Limpar filtros' restaura tudo", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Buscar por nome"), { target: { value: "cdb" } });
    fireEvent.change(screen.getByLabelText("Tipo de alocação"), { target: { value: "funds" } });
    fireEvent.click(screen.getByLabelText("Mostrar resgatados"));
    await waitFor(() => expect(lastFilters()?.search).toBe("cdb"));

    fireEvent.click(screen.getByRole("button", { name: /Limpar filtros/i }));

    expect(lastFilters()).toEqual({ search: "", institution: "", type: "", includeRedeemed: false });
    expect(screen.getByLabelText("Buscar por nome")).toHaveValue("");
  });

  it("sem resultado com filtro ativo mostra mensagem de busca, não o convite a cadastrar", async () => {
    vi.mocked(useInvestments).mockReturnValue(q({ data: [], meta: { page: 1, limit: 20, total: 0 } }));
    renderPage();
    fireEvent.change(screen.getByLabelText("Buscar por nome"), { target: { value: "xyz" } });
    await waitFor(() => expect(lastFilters()?.search).toBe("xyz"));

    expect(screen.getByText("Nenhum investimento encontrado")).toBeInTheDocument();
    expect(screen.queryByText("Adicionar primeiro investimento")).not.toBeInTheDocument();
  });

  it("sem filtro e sem dados explica que resgatados ficam ocultos", () => {
    vi.mocked(useInvestments).mockReturnValue(q({ data: [], meta: { page: 1, limit: 20, total: 0 } }));
    renderPage();

    expect(screen.getByText("Nenhum investimento cadastrado")).toBeInTheDocument();
    expect(screen.getByText(/resgatados ficam ocultos/i)).toBeInTheDocument();
  });
});
