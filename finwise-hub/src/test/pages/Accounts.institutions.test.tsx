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
import Accounts from "@/pages/Accounts";

vi.mock("@/hooks/useOpenFinance", () => ({
  useOpenFinanceConnections: () => ({ enabled: false, connections: [] }),
}));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/components/open-finance/BankConnectionsPanel", () => ({
  BankConnectionsPanel: () => <div data-testid="bank-connections" />,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({
    data: [
      { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1" },
      { id: "i-2", name: "Itaú", sigla: "ITA", color: "#f59e0b" },
    ],
  }),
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

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const nubank = { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1" };
const itau = { id: "i-2", name: "Itaú", sigla: "ITA", color: "#f59e0b" };
const base = { userId: "u1", color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "" };
const accounts = [
  { ...base, id: "a1", name: "Cartão Roxo", type: "credit_card", institutionId: "i-1", institution: nubank },
  { ...base, id: "a2", name: "Conta", type: "checking", institutionId: "i-1", institution: nubank },
  { ...base, id: "a3", name: "Poupança", type: "savings", institutionId: "i-2", institution: itau },
  { ...base, id: "a4", name: "Carteira", type: "cash", institutionId: null, institution: null },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useAccounts).mockReturnValue(q(accounts));
  vi.mocked(useAccountsSummary).mockReturnValue(q({ totalBalance: 0, accounts: [] }));
  vi.mocked(useCreateAccount).mockReturnValue(m());
  vi.mocked(useUpdateAccount).mockReturnValue(m());
  vi.mocked(useArchiveAccount).mockReturnValue(m());
  vi.mocked(useUnarchiveAccount).mockReturnValue(m());
  vi.mocked(useDeleteAccount).mockReturnValue(m());
});

describe("Accounts — agrupadas por instituição", () => {
  it("agrupa as contas por instituição (sem instituição por último) e leva o cartão para a seção própria", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Itaú", "Nubank", "Sem instituição", "Cartões de crédito", "Instituições"]);

    const contas = screen.getByRole("region", { name: "Contas" });
    expect(within(contas).getByText("Conta")).toBeInTheDocument();
    expect(within(contas).getByText("Carteira")).toBeInTheDocument();
    expect(within(contas).queryByText("Cartão Roxo")).not.toBeInTheDocument();

    // Fora do grupo, o cartão continua dizendo de qual banco é.
    const cartoes = screen.getByRole("region", { name: "Cartões de crédito" });
    expect(within(cartoes).getByText("Cartão Roxo")).toBeInTheDocument();
    expect(within(cartoes).getByText("Nubank")).toBeInTheDocument();
  });

  it("abre a edição da instituição pelo botão do grupo", async () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Editar instituição Nubank" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Editar instituição")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Nome")).toHaveValue("Nubank");
  });

  it("não oferece editar a instituição de outro membro da família", () => {
    vi.mocked(useAccounts).mockReturnValue(q([
      { ...base, id: "a9", userId: "partner", name: "Conta da casa", type: "checking", institutionId: "i-outro", institution: { id: "i-outro", name: "Inter", sigla: "INT", color: "#f60" } },
    ]));
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.getByRole("heading", { level: 2, name: "Inter" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar instituição Inter" })).not.toBeInTheDocument();
  });
});
