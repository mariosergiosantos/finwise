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

vi.mock("@/components/ui/alert-dialog", () => ({
  AlertDialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AlertDialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: { children: React.ReactNode }) => <h3>{children}</h3>,
  AlertDialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  AlertDialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogCancel: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
  AlertDialogAction: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

vi.mock("recharts", () => ({
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: () => null,
  Legend: () => null,
}));

vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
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

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);

describe("Investments page — behavior", () => {
  const toast = vi.fn();
  const createMutateAsync = vi.fn();
  const updateMutateAsync = vi.fn();
  const deleteMutateAsync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    vi.mocked(useInvestments).mockReturnValue(
      q({
        data: [
          {
            id: "i1",
            name: "CDB Banco X",
            type: "fixed_income",
            institution: "Itaú",
            institution_id: "inst-it",
            account_id: "acc-it",
            amount: 1000,
            currentValue: 1100,
            startDate: "2026-01-10",
            endDate: "2027-01-10",
            rate: 12.5,
            rateType: "prefixado",
            status: "active",
            description: "Aplicacao inicial",
          },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    vi.mocked(useInvestmentsSummary).mockReturnValue(
      q({
        totalInvested: 1000,
        totalCurrentValue: 1100,
        totalReturns: 100,
        returnPercentage: 10,
        count: 1,
        byType: { fixed_income: { current: 1100 } },
        byInstitution: { "Banco X": { current: 1100 } },
      }),
    );
    vi.mocked(useCreateInvestment).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: createMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useUpdateInvestment).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: updateMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useDeleteInvestment).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: deleteMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useToast).mockReturnValue({ toast } as any);
    accountsMock.accounts = [
      { id: "acc-it", name: "Investimentos", type: "investment", institutionId: "inst-it", institution: { id: "inst-it", name: "Itaú", sigla: "ITA", color: "#f59e0b" } },
    ];
  });

  it("creates a new investment", async () => {
    render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Novo Investimento/i }));
    fireEvent.change(screen.getByPlaceholderText("Ex: CDB Banco X"), { target: { value: "Tesouro Selic" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[0], { target: { value: "5000" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[1], { target: { value: "5200" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[2], { target: { value: "11,8" } });

    fireEvent.click(screen.getByRole("button", { name: "escolher-conta" }));
    fireEvent.click(screen.getByRole("button", { name: /Criar Investimento/i }));

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled());
    // Atrelado direto à conta; a instituição (cópia) vem da conta escolhida.
    expect(createMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Tesouro Selic",
        account_id: "acc-it",
        institution: "Itaú",
        institution_id: "inst-it",
        amount: 5000,
        current_value: 5200,
        rate: 11.8,
      }),
    );
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/criado/i) });
  });

  it("WEA-03: o formulário explica como usar o caixa da corretora (criar a posição e aportar pela conta)", () => {
    render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Novo Investimento/i }));

    expect(screen.getByText(/Para usar o caixa da corretora, crie a posição e faça o aporte pela conta/i)).toBeInTheDocument();
  });

  it("não salva sem escolher a conta de investimentos", async () => {
    render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Novo Investimento/i }));
    fireEvent.change(screen.getByPlaceholderText("Ex: CDB Banco X"), { target: { value: "Tesouro" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[0], { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar Investimento/i }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ title: "Selecione a conta de investimentos", variant: "destructive" }),
    );
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it("mostra a conta e a instituição dela na lista, e marca o legado sem conta", () => {
    vi.mocked(useInvestments).mockReturnValue(
      q({
        data: [
          { id: "n1", name: "CDB novo", type: "fixed_income", institution: "Itaú", institution_id: "inst-it", account_id: "acc-it", amount: 1000, currentValue: 1000, startDate: "2026-01-10", status: "active" },
          { id: "l1", name: "CDB antigo", type: "fixed_income", institution: "Banco Antigo", amount: 1000, currentValue: 1000, startDate: "2026-01-10", status: "active" },
        ],
        meta: { page: 1, limit: 20, total: 2 },
      }),
    );
    render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    expect(screen.getByText("Investimentos · Itaú")).toBeInTheDocument();
    expect(screen.getByText("Banco Antigo")).toBeInTheDocument();
    expect(screen.getByText("Sem conta")).toBeInTheDocument();
  });

  it("posição com perda total mostra valor atual R$ 0,00 e rendimento negativo, não o valor aplicado (WEA-04)", () => {
    vi.mocked(useInvestments).mockReturnValue(
      q({
        data: [
          { id: "z1", name: "Cripto zerada", type: "crypto", institution: "Itaú", institution_id: "inst-it", account_id: "acc-it", amount: 1000, currentValue: 0, startDate: "2026-01-10", status: "active" },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    expect(screen.getByText("Atual").nextElementSibling?.textContent).toMatch(/R\$\s*0,00/);
    expect(screen.getByText("Atual").parentElement?.nextElementSibling?.textContent).toMatch(/\(-100\.0%\)/);
  });

  it("ao editar um investimento com conta, mantém a conta atual", async () => {
    vi.mocked(useInvestments).mockReturnValue(
      q({
        data: [
          { id: "i2", name: "LCI Banco Y", type: "fixed_income", institution: "Itaú", institution_id: "inst-it", account_id: "acc-it", amount: 1000, currentValue: 1000, startDate: "2026-01-10", status: "active" },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    const { container } = render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    fireEvent.click(container.querySelector("svg.lucide-pencil")?.closest("button") as HTMLElement);
    expect(screen.getByTestId("selected-account")).toHaveTextContent("acc-it");
    fireEvent.change(screen.getByDisplayValue("LCI Banco Y"), { target: { value: "LCI Ajustada" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar Altera/i }));

    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalled());
    expect(updateMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ id: "i2", account_id: "acc-it", institution: "Itaú", institution_id: "inst-it" }),
    );
  });

  it("ao editar um legado sem conta, sugere a conta de investimentos da mesma instituição", () => {
    vi.mocked(useInvestments).mockReturnValue(
      q({
        data: [
          { id: "l2", name: "Fundo antigo", type: "funds", institution: "Itaú", institution_id: "inst-it", amount: 500, currentValue: 500, startDate: "2026-01-10", status: "active" },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    const { container } = render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    fireEvent.click(container.querySelector("svg.lucide-pencil")?.closest("button") as HTMLElement);

    expect(screen.getByTestId("selected-account")).toHaveTextContent("acc-it");
  });

  it("ao editar um legado de outra instituição, deixa a conta em branco para escolher", () => {
    vi.mocked(useInvestments).mockReturnValue(
      q({
        data: [
          { id: "l3", name: "Fundo X", type: "funds", institution: "Outro", institution_id: "inst-outro", amount: 500, currentValue: 500, startDate: "2026-01-10", status: "active" },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    const { container } = render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    fireEvent.click(container.querySelector("svg.lucide-pencil")?.closest("button") as HTMLElement);

    expect(screen.getByTestId("selected-account")).toHaveTextContent("nenhuma");
  });

  it("edits and deletes an investment", async () => {
    const { container } = render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    const editButton = container.querySelector("svg.lucide-pencil")?.closest("button");
    if (!editButton) {
      throw new Error("Edit button not found");
    }

    fireEvent.click(editButton);
    fireEvent.change(screen.getByDisplayValue("CDB Banco X"), { target: { value: "CDB Ajustado" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar Altera/i }));

    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalled());
    expect(updateMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "i1",
        name: "CDB Ajustado",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledWith("i1"));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/exclu/i) });
  });
});
