import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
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
