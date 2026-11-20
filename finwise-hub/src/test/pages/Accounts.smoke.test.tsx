import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  useAccounts,
  useAccountsSummary,
  useCreateAccount,
  useUpdateAccount,
  useArchiveAccount,
  useUnarchiveAccount,
  useDeleteAccount,
} from "@/hooks/useAccounts";
import Accounts from "@/pages/Accounts";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/components/open-finance/BankConnectionsPanel", () => ({
  BankConnectionsPanel: () => <div data-testid="bank-connections" />,
}));
vi.mock("@/components/open-finance/CardBillsDialog", () => ({
  CardBillsDialog: ({ account }: { account: { name: string } | null }) =>
    account ? <div>Faturas de {account.name}</div> : null,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return {
    ...actual,
    useAccounts: vi.fn(),
    useAccountsSummary: vi.fn(),
    useCreateAccount: vi.fn(),
    useUpdateAccount: vi.fn(),
    useArchiveAccount: vi.fn(),
    useUnarchiveAccount: vi.fn(),
    useDeleteAccount: vi.fn(),
  };
});

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockAccounts = [
  { id: "a1", userId: "u1", name: "Nubank", type: "checking", institutionName: null, color: null, initialBalance: 100, archivedAt: null, createdAt: "", updatedAt: "" },
  { id: "a2", userId: "u1", name: "Poupança Itaú", type: "savings", institutionName: "Itaú", color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "" },
];
const mockSummary = {
  totalBalance: 350,
  accounts: [
    { ...mockAccounts[0], balance: 300 },
    { ...mockAccounts[1], balance: 50 },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useAccounts).mockReturnValue(q(mockAccounts));
  vi.mocked(useAccountsSummary).mockReturnValue(q(mockSummary));
  vi.mocked(useCreateAccount).mockReturnValue(m());
  vi.mocked(useUpdateAccount).mockReturnValue(m());
  vi.mocked(useArchiveAccount).mockReturnValue(m());
  vi.mocked(useUnarchiveAccount).mockReturnValue(m());
  vi.mocked(useDeleteAccount).mockReturnValue(m());
});

describe("Accounts page — contas conectadas", () => {
  const connected = {
    ...mockAccounts[0],
    id: "a3",
    name: "Visa Nubank",
    type: "credit_card",
    source: "open_finance",
    connectionId: "c1",
  };

  beforeEach(() => {
    vi.mocked(useAccounts).mockReturnValue(q([connected]));
  });

  it("mostra o painel de bancos", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(screen.getByTestId("bank-connections")).toBeDefined();
  });

  it("identifica a conta conectada", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(screen.getByText("Conectada")).toBeDefined();
  });

  it("nao oferece excluir conta conectada", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "Excluir conta" })).toBeNull();
  });

  it("segue oferecendo excluir conta manual", () => {
    vi.mocked(useAccounts).mockReturnValue(q(mockAccounts));
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(screen.getAllByRole("button", { name: "Excluir conta" })).toHaveLength(2);
  });

  it("abre as faturas do cartao conectado", async () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Ver faturas" }));
    expect(screen.getByText("Faturas de Visa Nubank")).toBeDefined();
  });

  it("nao permite mudar tipo nem saldo no formulario de conta conectada", async () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Editar conta" }));
    expect(screen.queryByText("Saldo Inicial (R$)")).toBeNull();
    expect(screen.queryByText("Tipo")).toBeNull();
  });
});

describe("Accounts page — smoke tests", () => {
  it("renders without crashing", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders account list when data is loaded", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(screen.getByText("Nubank")).toBeDefined();
    expect(screen.getByText("Poupança Itaú")).toBeDefined();
  });

  it("renders total balance from summary", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(document.body.innerHTML).toContain("350");
  });

  it("renders loading state", () => {
    vi.mocked(useAccounts).mockReturnValue({ data: undefined, isLoading: true } as any);
    vi.mocked(useAccountsSummary).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders empty state when no accounts exist", () => {
    vi.mocked(useAccounts).mockReturnValue(q([]));
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    expect(screen.getByText(/Nenhuma conta cadastrada/i)).toBeDefined();
  });
});

describe("Accounts page — cartões de crédito", () => {
  const card = {
    ...mockAccounts[0],
    id: "card-1",
    name: "PERSONNALITE MC BLACK",
    type: "credit_card",
    source: "open_finance",
    connectionId: "c1",
    creditLimit: 22000,
    availableCreditLimit: 1015.87,
  };

  beforeEach(() => {
    vi.mocked(useAccounts).mockReturnValue(q([...mockAccounts, card]));
    vi.mocked(useAccountsSummary).mockReturnValue(
      q({
        totalBalance: 350,
        creditCardDebt: 20984.13,
        creditCards: [
          {
            accountId: "card-1",
            connected: true,
            creditLimit: 22000,
            availableCreditLimit: 1015.87,
            usedLimit: 20984.13,
            outstanding: 20984.13,
            lastClosedBill: { dueDate: "2026-11-03", totalAmount: 12085.29 },
            openBill: { month: "2026-12", estimatedAmount: 7300, partial: true },
          },
        ],
        accounts: [...mockSummary.accounts, { ...card, balance: -20984.13 }],
      }),
    );
  });

  it("deixa claro que o saldo em contas nao inclui cartoes", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.getByText("Não inclui cartões de crédito")).toBeInTheDocument();
  });

  it("mostra o cartao numa secao propria, com a divida total", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    const section = screen.getByRole("region", { name: "Cartões de crédito" });
    expect(within(section).getByText("PERSONNALITE MC BLACK")).toBeInTheDocument();
    expect(within(section).getByText("Total em aberto nos cartões")).toBeInTheDocument();
    expect(within(section).queryByText(/não entra no saldo em contas/i)).not.toBeInTheDocument();
    expect(within(section).getByText("Limite utilizado")).toBeInTheDocument();
    expect(within(section).getByText("Fatura em aberto")).toBeInTheDocument();
    expect(within(section).getByText("Última fatura fechada")).toBeInTheDocument();
    // contas comuns nao vao para a secao de cartoes
    expect(within(section).queryByText("Nubank")).not.toBeInTheDocument();
  });

  it("mostra sempre os dois totais, com as faturas em aberto antes da divida total", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    const section = screen.getByRole("region", { name: "Cartões de crédito" });

    const faturas = within(section).getByText("Faturas em aberto");
    const divida = within(section).getByText("Total em aberto nos cartões");
    // soma das estimativas de todos os cartoes conectados (aqui, um cartao de R$ 7.300)
    expect(faturas.closest("div")).toHaveTextContent(/7\.300,00/);
    expect(divida.closest("div")).toHaveTextContent(/20\.984,13/);
    expect(within(section).getByText("Estimativa do ciclo atual")).toBeInTheDocument();
    expect(faturas.compareDocumentPosition(divida) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(section).queryByRole("switch")).not.toBeInTheDocument();
  });

  it("soma as faturas em aberto de varios cartoes e ignora os sem fatura", () => {
    vi.mocked(useAccountsSummary).mockReturnValue(
      q({
        totalBalance: 0,
        creditCardDebt: 100,
        creditCards: [
          { accountId: "card-1", connected: true, creditLimit: null, availableCreditLimit: null, usedLimit: 0, outstanding: 0, lastClosedBill: null, openBill: { month: "2026-12", estimatedAmount: 1000.1, partial: true } },
          { accountId: "card-2", connected: true, creditLimit: null, availableCreditLimit: null, usedLimit: 0, outstanding: 0, lastClosedBill: null, openBill: { month: "2026-12", estimatedAmount: 250.2, partial: true } },
          { accountId: "manual", connected: false, creditLimit: null, availableCreditLimit: null, usedLimit: 100, outstanding: 100, lastClosedBill: null, openBill: null },
        ],
        accounts: [],
      }),
    );
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.getByText("Faturas em aberto").closest("div")).toHaveTextContent(/1\.250,30/);
  });


  it("cartao nao aparece na grade de contas", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    const accountsGrid = screen.getByRole("region", { name: "Contas" });
    expect(within(accountsGrid).getByText("Nubank")).toBeInTheDocument();
    expect(within(accountsGrid).queryByText("PERSONNALITE MC BLACK")).not.toBeInTheDocument();
  });

  it("so cartoes cadastrados: avisa que nao ha conta bancaria", () => {
    vi.mocked(useAccounts).mockReturnValue(q([card]));
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.getByText("Nenhuma conta bancária cadastrada")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Cartões de crédito" })).toBeInTheDocument();
  });

  it("sem cartao nao mostra a secao", () => {
    vi.mocked(useAccounts).mockReturnValue(q(mockAccounts));
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.queryByRole("region", { name: "Cartões de crédito" })).not.toBeInTheDocument();
  });

  it("enquanto o resumo do cartao nao chega, usa o saldo da conta como gasto", () => {
    const manual = { ...card, id: "manual-1", name: "Cartão Inter", source: "manual", creditLimit: null, availableCreditLimit: null };
    vi.mocked(useAccounts).mockReturnValue(q([manual]));
    vi.mocked(useAccountsSummary).mockReturnValue(q({ totalBalance: 0, accounts: [{ ...manual, balance: -350.4 }] }));
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.getByText("Gasto acumulado")).toBeInTheDocument();
    expect(document.body.innerHTML).toMatch(/350,40/);
  });
});


describe("Accounts page — falha ao carregar", () => {
  // Antes a falha aparecia como "Nenhuma conta cadastrada", e a pessoa achava que tinha perdido o que cadastrou.
  it("mostra o erro com 'Tentar de novo' em vez de 'Nenhuma conta cadastrada'", () => {
    const refetch = vi.fn();
    vi.mocked(useAccounts).mockReturnValue(({ data: undefined, isLoading: false, isError: true, error: new Error("boom"), refetch } as any));
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar as contas/i);
    expect(screen.queryByText("Nenhuma conta cadastrada")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });
});
