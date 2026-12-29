import { beforeEach, describe, expect, it, vi } from "vitest";
import { createContext, useContext, type ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { NewTransactionDialog } from "@/components/transactions/NewTransactionDialog";
import { useAuth } from "@/hooks/useAuth";
import { useOwnAccounts } from "@/hooks/useAccounts";
import { useCreateTransaction } from "@/hooks/useTransactions";
import { useCreateRecurring } from "@/hooks/useRecurring";
import { useToast } from "@/hooks/use-toast";
import { ApiError } from "@/lib/api";

vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/useRecurring");
vi.mock("@/hooks/use-toast");
vi.mock("@/hooks/useAccounts", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts")),
  useOwnAccounts: vi.fn(),
}));
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({
    data: [
      { id: "cat-a", name: "Moradia", parentId: null },
      { id: "sub-a", name: "Aluguel", parentId: "cat-a" },
    ],
  }),
}));

// O Select do Radix depende de recursos de ponteiro que o jsdom não tem: aqui cada opção vira um botão.
const SelectContext = createContext<(value: string) => void>(() => undefined);
vi.mock("@/components/ui/select", () => ({
  Select: ({ onValueChange, children }: { onValueChange?: (value: string) => void; children: ReactNode }) => (
    <SelectContext.Provider value={onValueChange ?? (() => undefined)}><div>{children}</div></SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: { children: ReactNode }) => <div {...props}>{children}</div>,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
  SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectItem: function SelectItem({ value, children, disabled }: { value: string; children: ReactNode; disabled?: boolean }) {
    const onValueChange = useContext(SelectContext);
    return <button type="button" disabled={disabled} onClick={() => onValueChange(value)}>{children}</button>;
  },
}));

const toast = vi.fn();
const createTx = vi.fn();
const createRecurring = vi.fn();
const onClose = vi.fn();

const MENSAGEM = "Esta conta é sincronizada com o banco: os lançamentos vêm do banco. Para lançar à mão, use uma conta manual.";

const accounts = [
  { id: "a1", name: "Conta Corrente", type: "checking", source: "manual" },
  { id: "a2", name: "Banco conectado", type: "checking", source: "open_finance" },
];

function renderDialog() {
  return render(
    <MemoryRouter>
      <NewTransactionDialog open onClose={onClose} />
    </MemoryRouter>,
  );
}

async function fillRequired() {
  await userEvent.type(screen.getByPlaceholderText("Ex: Supermercado"), "Aluguel");
  await userEvent.type(screen.getByPlaceholderText("0,00"), "100");
  await userEvent.click(screen.getByRole("button", { name: "Moradia" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1" } } as never);
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useOwnAccounts).mockReturnValue({ data: accounts } as never);
  vi.mocked(useCreateTransaction).mockReturnValue({ mutateAsync: createTx, isPending: false } as never);
  vi.mocked(useCreateRecurring).mockReturnValue({ mutateAsync: createRecurring, isPending: false } as never);
  createTx.mockResolvedValue({});
});

describe("NewTransactionDialog: conta conectada ao banco (TX-06)", () => {
  it("mostra a conta conectada desabilitada, com o motivo, e a manual liberada", () => {
    renderDialog();

    expect(screen.getByRole("button", { name: "Conta Corrente | Conta corrente" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Banco conectado | Conta corrente (sincronizada com o banco)" })).toBeDisabled();
  });

  it("explica, perto do seletor, que a conta conectada recebe os lançamentos do banco", () => {
    renderDialog();

    expect(screen.getByText(/Contas sincronizadas com o banco recebem os lançamentos direto do banco/)).toBeInTheDocument();
  });

  it("sem conta conectada, não mostra o aviso", () => {
    vi.mocked(useOwnAccounts).mockReturnValue({ data: [accounts[0]] } as never);
    renderDialog();

    expect(screen.queryByText(/recebem os lançamentos direto do banco/)).not.toBeInTheDocument();
  });

  it("mostra a mensagem do 409 do servidor no aviso, em vez do erro genérico", async () => {
    createTx.mockRejectedValue(new ApiError(MENSAGEM, 409, { message: MENSAGEM, code: "CONNECTED_ACCOUNT_MANUAL_ENTRY" }));
    renderDialog();
    await fillRequired();
    await userEvent.click(screen.getByRole("button", { name: "Conta Corrente | Conta corrente" }));

    await userEvent.click(screen.getByRole("button", { name: "Salvar Transação" }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: "Esta conta não aceita lançamento manual",
      description: MENSAGEM,
      variant: "destructive",
    }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("outros erros seguem com o aviso genérico", async () => {
    createTx.mockRejectedValue(new ApiError("Falhou", 500, {}));
    renderDialog();
    await fillRequired();

    await userEvent.click(screen.getByRole("button", { name: "Salvar Transação" }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Erro ao salvar transação", variant: "destructive" }));
  });

  it("o 409 também aparece com clareza ao criar lançamento fixo ou parcelado", async () => {
    createRecurring.mockRejectedValue(new ApiError(MENSAGEM, 409, { message: MENSAGEM, code: "CONNECTED_ACCOUNT_MANUAL_ENTRY" }));
    renderDialog();
    await fillRequired();
    await userEvent.click(screen.getByRole("button", { name: "Todo mês (fixo)" }));

    await userEvent.click(screen.getByRole("button", { name: "Criar lançamento fixo" }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: "Esta conta não aceita lançamento manual",
      description: MENSAGEM,
      variant: "destructive",
    }));
  });
});

describe("NewTransactionDialog: fatura do cartão", () => {
  const card = { id: "c1", name: "Cartão", type: "credit_card", source: "manual", closingDay: 25, dueDay: 5 };
  const CARD_OPTION = "Cartão | Cartão de crédito";

  async function chooseCard(extra: Record<string, unknown> = {}) {
    vi.mocked(useOwnAccounts).mockReturnValue({ data: [accounts[0], { ...card, ...extra }] } as never);
    renderDialog();
    const date = screen.getByPlaceholderText("DD/MM/AAAA");
    await userEvent.clear(date);
    await userEvent.type(date, "29112026");
    await userEvent.click(screen.getByRole("button", { name: CARD_OPTION }));
  }

  it("diz em qual fatura a compra entra e quando vence", async () => {
    await chooseCard();
    expect(screen.getByText("Entra na fatura de janeiro/2027, vence em 05/01/2027")).toBeInTheDocument();
  });

  it("em lançamento repetido, fala da primeira", async () => {
    await chooseCard();
    await userEvent.click(screen.getByRole("button", { name: "Todo mês (fixo)" }));
    expect(screen.getByText("A primeira entra na fatura de janeiro/2027, vence em 05/01/2027")).toBeInTheDocument();
  });

  it("não diz nada no cartão sem ciclo nem fora de cartão", async () => {
    await chooseCard({ closingDay: null, dueDay: null });
    expect(screen.queryByText(/na fatura de/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Conta Corrente | Conta corrente" }));
    expect(screen.queryByText(/na fatura de/)).not.toBeInTheDocument();
  });
});
