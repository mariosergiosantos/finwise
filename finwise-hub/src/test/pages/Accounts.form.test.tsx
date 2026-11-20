import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
import { useToast } from "@/hooks/use-toast";
import Accounts from "@/pages/Accounts";

vi.mock("@/hooks/useOpenFinance", () => ({
  useOpenFinanceConnections: () => ({ enabled: false, connections: [] }),
}));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/open-finance/BankConnectionsPanel", () => ({ BankConnectionsPanel: () => null }));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/use-toast");
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [{ id: "i-1", name: "Itaú", sigla: "ITA", color: "#f59e0b" }] }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
// O seletor real é testado à parte; aqui só importa o valor entregue ao formulário.
vi.mock("@/components/institutions/InstitutionSelect", () => ({
  InstitutionSelect: ({ onChange, required }: { onChange: (id: string | null) => void; required?: boolean }) => (
    <button type="button" data-required={String(!!required)} onClick={() => onChange("i-1")}>escolher-instituição</button>
  ),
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
const m = (mutateAsync = vi.fn().mockResolvedValue({})) => ({ mutate: vi.fn(), mutateAsync, isPending: false }) as any;

const base = { userId: "u1", color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "" };
const toast = vi.fn();
const create = vi.fn();
const update = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  create.mockResolvedValue({});
  update.mockResolvedValue({});
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useToast).mockReturnValue({ toast } as any);
  vi.mocked(useAccounts).mockReturnValue(q([
    { ...base, id: "a1", name: "Sem banco", type: "checking", institutionId: null, institution: null },
  ]));
  vi.mocked(useAccountsSummary).mockReturnValue(q({ totalBalance: 0, accounts: [] }));
  vi.mocked(useCreateAccount).mockReturnValue(m(create));
  vi.mocked(useUpdateAccount).mockReturnValue(m(update));
  vi.mocked(useArchiveAccount).mockReturnValue(m());
  vi.mocked(useUnarchiveAccount).mockReturnValue(m());
  vi.mocked(useDeleteAccount).mockReturnValue(m());
});

const openNew = async () => {
  render(<MemoryRouter><Accounts /></MemoryRouter>);
  await userEvent.click(screen.getByRole("button", { name: /Nova Conta/ }));
  return screen.findByRole("dialog");
};

describe("Accounts — formulário de conta", () => {
  it("pede a instituição (obrigatória) e oferece o saldo atual como opcional", async () => {
    const dialog = await openNew();

    expect(within(dialog).getByText("Instituição *")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "escolher-instituição" })).toHaveAttribute("data-required", "true");
    // Não é "saldo inicial" (a conta continua nascendo zerada): o saldo informado vira um ajuste.
    expect(within(dialog).queryByText(/Saldo Inicial/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Saldo atual (opcional)")).toBeInTheDocument();
  });

  it("cartão de crédito não tem saldo para informar: o valor dele é a dívida", async () => {
    const dialog = await openNew();
    expect(within(dialog).getByLabelText("Saldo atual (opcional)")).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Cartão de crédito" }));

    expect(within(dialog).queryByLabelText("Saldo atual (opcional)")).not.toBeInTheDocument();
  });

  it("envia o saldo atual digitado como openingBalance", async () => {
    const dialog = await openNew();

    await userEvent.type(within(dialog).getByPlaceholderText("Ex.: Cartão Roxo"), "Conta principal");
    await userEvent.click(within(dialog).getByRole("button", { name: "escolher-instituição" }));
    await userEvent.type(within(dialog).getByLabelText("Saldo atual (opcional)"), "1.500,50");
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar Conta" }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({ name: "Conta principal", institutionId: "i-1", openingBalance: 1500.5 });
    expect(create.mock.calls[0][0]).not.toHaveProperty("initialBalance");
  });

  it("não cria com um saldo que não é número", async () => {
    const dialog = await openNew();

    await userEvent.type(within(dialog).getByPlaceholderText("Ex.: Cartão Roxo"), "Conta principal");
    await userEvent.click(within(dialog).getByRole("button", { name: "escolher-instituição" }));
    await userEvent.type(within(dialog).getByLabelText("Saldo atual (opcional)"), "abc");
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar Conta" }));

    expect(toast).toHaveBeenCalledWith({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
    expect(create).not.toHaveBeenCalled();
  });

  it("ao editar, não há campo de saldo: depois de criada, o saldo muda pelo 'Ajustar saldo'", async () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Editar conta" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).queryByLabelText("Saldo atual (opcional)")).not.toBeInTheDocument();
  });

  it("não cria sem instituição", async () => {
    const dialog = await openNew();

    await userEvent.type(within(dialog).getByPlaceholderText("Ex.: Cartão Roxo"), "Carteira");
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar Conta" }));

    expect(toast).toHaveBeenCalledWith({ title: "Selecione a instituição", variant: "destructive" });
    expect(create).not.toHaveBeenCalled();
  });

  it("cria com a instituição escolhida e sem saldo inicial", async () => {
    const dialog = await openNew();

    await userEvent.type(within(dialog).getByPlaceholderText("Ex.: Cartão Roxo"), "Conta principal");
    await userEvent.click(within(dialog).getByRole("button", { name: "escolher-instituição" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar Conta" }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const payload = create.mock.calls[0][0];
    expect(payload).toMatchObject({ name: "Conta principal", type: "checking", institutionId: "i-1" });
    expect(payload).not.toHaveProperty("initialBalance");
    // Saldo em branco: a conta nasce zerada e nada de saldo é enviado.
    expect(payload).not.toHaveProperty("openingBalance");
  });

  it("ao editar uma conta antiga sem instituição, também exige escolher uma", async () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Editar conta" }));
    const dialog = await screen.findByRole("dialog");

    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar Alterações" }));
    expect(toast).toHaveBeenCalledWith({ title: "Selecione a instituição", variant: "destructive" });
    expect(update).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "escolher-instituição" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar Alterações" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][0]).toMatchObject({ id: "a1", institutionId: "i-1" });
    expect(update.mock.calls[0][0]).not.toHaveProperty("initialBalance");
  });

  it("conta conectada ao banco edita sem precisar escolher instituição", async () => {
    vi.mocked(useAccounts).mockReturnValue(q([
      { ...base, id: "a2", name: "Conta Itaú", type: "checking", institutionId: "i-1", source: "open_finance", institution: { id: "i-1", name: "Itaú", sigla: "ITA", color: "#f59e0b" } },
    ]));
    render(<MemoryRouter><Accounts /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Editar conta" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).queryByRole("button", { name: "escolher-instituição" })).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar Alterações" }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
    expect(update.mock.calls[0][0]).not.toHaveProperty("institutionId");
  });
});
