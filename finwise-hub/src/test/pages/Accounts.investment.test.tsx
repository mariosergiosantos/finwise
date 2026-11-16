import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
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
import { useInvestmentsSummary } from "@/hooks/useInvestments";
import Accounts from "@/pages/Accounts";

vi.mock("@/hooks/useOpenFinance", () => ({
  useOpenFinanceConnections: () => ({ enabled: false, connections: [] }),
}));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/open-finance/BankConnectionsPanel", () => ({ BankConnectionsPanel: () => null }));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useInvestments");
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [{ id: "i-1", name: "Itaú", sigla: "ITA", color: "#f59e0b" }] }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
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

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as any;
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }) as any;

const itau = { id: "i-1", name: "Itaú", sigla: "ITA", color: "#f59e0b" };
const base = { userId: "u1", color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "", institutionId: "i-1", institution: itau };
const accounts = [
  { ...base, id: "a1", name: "Conta Itaú", type: "checking" },
  { ...base, id: "a2", name: "Investimentos", type: "investment" },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useAccounts).mockReturnValue(q(accounts));
  vi.mocked(useAccountsSummary).mockReturnValue(q({ totalBalance: 300, accounts: [{ id: "a1", balance: 100 }, { id: "a2", balance: 200 }] }));
  vi.mocked(useCreateAccount).mockReturnValue(m());
  vi.mocked(useUpdateAccount).mockReturnValue(m());
  vi.mocked(useArchiveAccount).mockReturnValue(m());
  vi.mocked(useUnarchiveAccount).mockReturnValue(m());
  vi.mocked(useDeleteAccount).mockReturnValue(m());
  vi.mocked(useInvestmentsSummary).mockReturnValue(q({ byAccount: { a2: { invested: 900, current: 1000 } } }));
});

describe("Accounts — conta de investimentos", () => {
  const grid = () => screen.getByRole("region", { name: "Contas" });

  it("esconde as contas de investimento por padrão e as mostra pelo interruptor", async () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(within(grid()).getByText("Conta Itaú")).toBeInTheDocument();
    expect(grid().querySelector('[data-account-id="a2"]')).toBeNull();

    await userEvent.click(screen.getByRole("switch", { name: "Mostrar contas de investimento" }));

    expect(grid().querySelector('[data-account-id="a2"]')).not.toBeNull();
    await userEvent.click(screen.getByRole("switch", { name: "Mostrar contas de investimento" }));
    expect(grid().querySelector('[data-account-id="a2"]')).toBeNull();
  });

  it("na conta de investimentos aparece só o valor investido", async () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    await userEvent.click(screen.getByRole("switch", { name: "Mostrar contas de investimento" }));

    const card = grid().querySelector('[data-account-id="a2"]') as HTMLElement;
    expect(within(card).getByText("Investimento")).toBeInTheDocument();
    expect(within(card).getByText("Investido")).toBeInTheDocument();
    expect(within(card).queryByText("Caixa")).not.toBeInTheDocument();
    expect(within(card).queryByRole("link")).not.toBeInTheDocument();
    expect(within(card).queryByText(/O saldo desta conta/)).not.toBeInTheDocument();
  });

  it("sem contas de investimento, o interruptor nem aparece", () => {
    vi.mocked(useAccounts).mockReturnValue(q([accounts[0]]));
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.queryByRole("switch", { name: "Mostrar contas de investimento" })).not.toBeInTheDocument();
  });

  it("só com contas de investimento, explica que estão ocultas", () => {
    vi.mocked(useAccounts).mockReturnValue(q([accounts[1]]));
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.getByText(/Suas contas de investimento estão ocultas/)).toBeInTheDocument();
  });

  it("o painel de instituições conta e lista os tipos de todas as contas, mesmo as ocultas", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    const panel = screen.getByRole("region", { name: "Instituições" });
    expect(within(panel).getByText("Investimento")).toBeInTheDocument();
    expect(within(panel).getByText("Conta corrente")).toBeInTheDocument();
    expect(within(panel).getByText("2 contas")).toBeInTheDocument();
  });
});
