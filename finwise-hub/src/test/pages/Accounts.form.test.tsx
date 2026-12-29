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

  describe("cartão de crédito: ciclo da fatura", () => {
    const chooseCard = async (dialog: HTMLElement) => {
      await userEvent.click(within(dialog).getByRole("combobox"));
      await userEvent.click(await screen.findByRole("option", { name: "Cartão de crédito" }));
    };
    const fillBasics = async (dialog: HTMLElement) => {
      await userEvent.type(within(dialog).getByPlaceholderText("Ex.: Cartão Roxo"), "Nubank");
      await userEvent.click(within(dialog).getByRole("button", { name: "escolher-instituição" }));
    };

    it("só o cartão pede fechamento, vencimento e limite", async () => {
      const dialog = await openNew();
      expect(within(dialog).queryByLabelText(/dia de fechamento/i)).toBeNull();

      await chooseCard(dialog);

      expect(within(dialog).getByLabelText(/dia de fechamento/i)).toBeInTheDocument();
      expect(within(dialog).getByLabelText(/dia de vencimento/i)).toBeInTheDocument();
      expect(within(dialog).getByLabelText(/limite/i)).toBeInTheDocument();
    });

    it("envia fechamento, vencimento e limite digitados", async () => {
      const dialog = await openNew();
      await chooseCard(dialog);
      await fillBasics(dialog);
      await userEvent.type(within(dialog).getByLabelText(/dia de fechamento/i), "10");
      await userEvent.type(within(dialog).getByLabelText(/dia de vencimento/i), "17");
      await userEvent.type(within(dialog).getByLabelText(/limite/i), "5.000,00");
      await userEvent.click(within(dialog).getByRole("button", { name: "Criar Conta" }));

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
      expect(create.mock.calls[0][0]).toMatchObject({ type: "credit_card", closingDay: 10, dueDay: 17, creditLimit: 5000 });
    });

    it("tudo em branco: cria sem ciclo (continua opcional)", async () => {
      const dialog = await openNew();
      await chooseCard(dialog);
      await fillBasics(dialog);
      await userEvent.click(within(dialog).getByRole("button", { name: "Criar Conta" }));

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
      expect(create.mock.calls[0][0]).not.toHaveProperty("closingDay");
      expect(create.mock.calls[0][0]).not.toHaveProperty("creditLimit");
    });

    it("fechamento sem vencimento (ou o inverso) não cria e explica", async () => {
      const dialog = await openNew();
      await chooseCard(dialog);
      await fillBasics(dialog);
      await userEvent.type(within(dialog).getByLabelText(/dia de fechamento/i), "10");
      await userEvent.click(within(dialog).getByRole("button", { name: "Criar Conta" }));

      expect(toast).toHaveBeenCalledWith({ title: "Informe o dia de fechamento e o de vencimento juntos", variant: "destructive" });
      expect(create).not.toHaveBeenCalled();
    });

    it.each(["0", "32", "1,5"])("dia %s é inválido (1 a 31)", async (day) => {
      const dialog = await openNew();
      await chooseCard(dialog);
      await fillBasics(dialog);
      await userEvent.type(within(dialog).getByLabelText(/dia de fechamento/i), day);
      await userEvent.type(within(dialog).getByLabelText(/dia de vencimento/i), "10");
      await userEvent.click(within(dialog).getByRole("button", { name: "Criar Conta" }));

      expect(toast).toHaveBeenCalledWith({ title: "O dia deve ser um número de 1 a 31", variant: "destructive" });
      expect(create).not.toHaveBeenCalled();
    });

    it("ao editar um cartão manual, traz o ciclo salvo e permite limpar", async () => {
      vi.mocked(useAccounts).mockReturnValue(q([
        { ...base, id: "c1", name: "Nubank", type: "credit_card", institutionId: "i-1", institution: null, source: "manual", closingDay: 10, dueDay: 17, creditLimit: 5000 },
      ]));
      render(<MemoryRouter><Accounts /></MemoryRouter>);
      await userEvent.click(screen.getByRole("button", { name: "Editar conta" }));
      const dialog = await screen.findByRole("dialog");

      expect(within(dialog).getByLabelText(/dia de fechamento/i)).toHaveValue("10");
      expect(within(dialog).getByLabelText(/dia de vencimento/i)).toHaveValue("17");

      await userEvent.clear(within(dialog).getByLabelText(/dia de fechamento/i));
      await userEvent.clear(within(dialog).getByLabelText(/dia de vencimento/i));
      await userEvent.click(within(dialog).getByRole("button", { name: /Salvar|Atualizar/ }));

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
      expect(update.mock.calls[0][0]).toMatchObject({ id: "c1", closingDay: null, dueDay: null });
    });

    const connectedCard = (extra: Record<string, unknown> = {}) => {
      vi.mocked(useAccounts).mockReturnValue(q([
        { ...base, id: "c2", name: "Banco", type: "credit_card", source: "open_finance", institutionId: null, institution: null, closingDay: null, dueDay: null, creditLimit: 9000, closeDate: null, dueDate: "2027-01-03T00:00:00.000Z", ...extra },
      ]));
    };
    const openConnected = async () => {
      render(<MemoryRouter><Accounts /></MemoryRouter>);
      await userEvent.click(screen.getByRole("button", { name: "Editar conta" }));
      return screen.findByRole("dialog");
    };

    it("cartão conectado sem closeDate salva o ciclo, com o vencimento sugerido pelo banco e sem limite", async () => {
      connectedCard();
      const dialog = await openConnected();
      expect(within(dialog).getByLabelText("Dia de vencimento")).toHaveValue("3");
      expect(within(dialog).queryByLabelText("Limite (opcional)")).not.toBeInTheDocument();

      await userEvent.type(within(dialog).getByLabelText("Dia de fechamento"), "26");
      await userEvent.click(within(dialog).getByRole("button", { name: "Salvar Alterações" }));

      await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: "c2", closingDay: 26, dueDay: 3 })));
      expect(update.mock.calls[0][0]).not.toHaveProperty("creditLimit");
      expect(update.mock.calls[0][0]).not.toHaveProperty("institutionId");
    });

    it("a sugestão de vencimento intocada não obriga a informar o fechamento", async () => {
      connectedCard();
      const dialog = await openConnected();
      await userEvent.click(within(dialog).getByRole("button", { name: "Salvar Alterações" }));

      await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ closingDay: null, dueDay: null })));
    });

    it("vencimento alterado sem fechamento continua pedindo os dois", async () => {
      connectedCard();
      const dialog = await openConnected();
      const due = within(dialog).getByLabelText("Dia de vencimento");
      await userEvent.clear(due);
      await userEvent.type(due, "10");
      await userEvent.click(within(dialog).getByRole("button", { name: "Salvar Alterações" }));

      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Informe o dia de fechamento e o de vencimento juntos" }));
      expect(update).not.toHaveBeenCalled();
    });

    it("explica a regra do fechamento e que salvar reorganiza o histórico", async () => {
      connectedCard();
      const dialog = await openConnected();
      expect(within(dialog).getByText(/no dia do fechamento ou depois vai para a próxima fatura/)).toBeInTheDocument();
      expect(within(dialog).getByText(/Salvar reorganiza o histórico deste cartão/)).toBeInTheDocument();
    });

    it("avisa no cartão sem ciclo que vale a data da compra", () => {
      connectedCard();
      render(<MemoryRouter><Accounts /></MemoryRouter>);
      expect(screen.getByText(/as compras contam pela data da compra/)).toBeInTheDocument();
    });

    it.each([
      ["informado pela pessoa", { closingDay: 26, dueDay: 3 }],
      ["vindo do banco", { closeDate: "2026-12-26T00:00:00.000Z" }],
    ])("sem aviso com o ciclo %s", (_origin, cycle) => {
      connectedCard(cycle);
      render(<MemoryRouter><Accounts /></MemoryRouter>);
      expect(screen.queryByText(/as compras contam pela data da compra/)).not.toBeInTheDocument();
    });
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
