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
  useAdjustAccountBalance,
} from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";
import Accounts from "@/pages/Accounts";

vi.mock("@/hooks/useOpenFinance", () => ({
  useOpenFinanceConnections: () => ({ enabled: false, connections: [] }),
}));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/open-finance/BankConnectionsPanel", () => ({ BankConnectionsPanel: () => null }));
vi.mock("@/components/open-finance/CardBillsDialog", () => ({ CardBillsDialog: () => null }));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/use-toast");
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [] }),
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
    useAdjustAccountBalance: vi.fn(),
  };
});

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as any;
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }) as any;

const base = { userId: "u1", color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "", institutionId: "i1" };
const nubank = { ...base, id: "a1", name: "Nubank", type: "checking" };

function setAccounts(accounts: unknown[]) {
  vi.mocked(useAccounts).mockReturnValue(q(accounts));
  vi.mocked(useAccountsSummary).mockReturnValue(
    q({ totalBalance: 300, creditCardDebt: 0, creditCards: [], accounts: (accounts as { id: string }[]).map((a) => ({ ...a, balance: 300 })) }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useToast).mockReturnValue({ toast: vi.fn() } as any);
  vi.mocked(useCreateAccount).mockReturnValue(m());
  vi.mocked(useUpdateAccount).mockReturnValue(m());
  vi.mocked(useArchiveAccount).mockReturnValue(m());
  vi.mocked(useUnarchiveAccount).mockReturnValue(m());
  vi.mocked(useDeleteAccount).mockReturnValue(m());
  vi.mocked(useAdjustAccountBalance).mockReturnValue(m());
  setAccounts([nubank]);
});

const renderPage = () => render(<MemoryRouter><Accounts /></MemoryRouter>);

describe("Accounts — Ajustar saldo", () => {
  it("conta manual tem o botão e ele abre o ajuste com o saldo calculado", async () => {
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Ajustar saldo de Nubank" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Nubank");
    expect(dialog).toHaveTextContent(/300,00/);
  });

  it("conta conectada ao banco não tem o botão: o saldo vem do banco", () => {
    setAccounts([{ ...nubank, source: "open_finance" }]);
    renderPage();

    expect(screen.queryByRole("button", { name: /ajustar saldo/i })).toBeNull();
  });

  it("cartão de crédito não tem o botão: o valor dele é a dívida", () => {
    setAccounts([{ ...base, id: "c1", name: "Cartão Roxo", type: "credit_card" }]);
    renderPage();

    expect(screen.queryByRole("button", { name: /ajustar saldo/i })).toBeNull();
  });

  it("conta arquivada não tem o botão", () => {
    setAccounts([{ ...nubank, archivedAt: "2026-11-01T00:00:00.000Z" }]);
    renderPage();

    expect(screen.queryByRole("button", { name: /ajustar saldo/i })).toBeNull();
  });
});
