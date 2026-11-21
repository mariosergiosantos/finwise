import { beforeEach, describe, expect, it, vi } from "vitest";
import { createContext, useContext, type ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  useTransactions,
  useTransactionsSummary,
  useCreateTransaction,
  useCreateTransfer,
  useUpdateTransaction,
  useDeleteTransaction,
  useApplyCategoryToSimilar,
  useExportTransactions,
  needsReview,
} from "@/hooks/useTransactions";
import { useCreateRecurring } from "@/hooks/useRecurring";
import { useAccounts, useOwnAccounts } from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";
import { ApiError } from "@/lib/api";
import Transactions from "@/pages/Transactions";

const { needsReview: realNeedsReview } = await vi.importActual<typeof import("@/hooks/useTransactions")>("@/hooks/useTransactions");

vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ rows: [] }) }));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/useTransferSuggestions", () => ({
  useTransferSuggestions: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useResolveTransferSuggestion: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDismissTransferSuggestions: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useRecurring", () => ({
  useCreateRecurring: vi.fn(),
  useRecurring: () => ({ data: [], isLoading: false }),
  useSetRecurringActive: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRecurring: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/use-toast");
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useAccounts: vi.fn(), useOwnAccounts: vi.fn() };
});
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({
    data: [
      { id: "cat-a", name: "Moradia", parentId: null },
      { id: "sub-a", name: "Aluguel e condomínio", parentId: "cat-a" },
    ],
    isLoading: false,
  }),
}));

// O Select do Radix depende de recursos de ponteiro que o jsdom não tem: cada opção vira um botão.
const SelectContext = createContext<(value: string) => void>(() => undefined);
vi.mock("@/components/ui/select", () => ({
  Select: ({ onValueChange, children }: { onValueChange?: (value: string) => void; children: ReactNode }) => (
    <SelectContext.Provider value={onValueChange ?? (() => undefined)}><div>{children}</div></SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: { children: ReactNode }) => <div {...props}>{children}</div>,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
  SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectItem: function SelectItem({ value, children }: { value: string; children: ReactNode }) {
    const onValueChange = useContext(SelectContext);
    return <button type="button" onClick={() => onValueChange(value)}>{children}</button>;
  },
}));

const toast = vi.fn();
const createRecurring = vi.fn();
const createTx = vi.fn();
const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as never;
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false } as never);
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useTransactions).mockReturnValue(q({ data: [], meta: { page: 1, limit: 20, total: 0 } }));
  vi.mocked(useTransactionsSummary).mockReturnValue(q({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] }));
  vi.mocked(useCreateTransaction).mockReturnValue({ mutate: vi.fn(), mutateAsync: createTx, isPending: false } as never);
  vi.mocked(useCreateTransfer).mockReturnValue(m());
  vi.mocked(useUpdateTransaction).mockReturnValue(m());
  vi.mocked(useDeleteTransaction).mockReturnValue(m());
  vi.mocked(useApplyCategoryToSimilar).mockReturnValue(m());
  vi.mocked(useExportTransactions).mockReturnValue(m());
  vi.mocked(needsReview).mockImplementation(realNeedsReview);
  vi.mocked(useAccounts).mockReturnValue(q([]));
  vi.mocked(useOwnAccounts).mockReturnValue(q([{ id: "acc-1", name: "Conta Corrente", source: "manual" }]));
  vi.mocked(useCreateRecurring).mockReturnValue({ mutateAsync: createRecurring, isPending: false } as never);
  createRecurring.mockResolvedValue({ generatedNow: 1 });
  createTx.mockResolvedValue({});
});

async function openForm() {
  render(<MemoryRouter><Transactions /></MemoryRouter>);
  await userEvent.click(screen.getByRole("button", { name: /Nova Transação/ }));
}

async function fillBasics(amount = "400") {
  await userEvent.type(screen.getByPlaceholderText("Ex: Supermercado"), "Notebook");
  await userEvent.type(screen.getByPlaceholderText("0,00"), amount);
  await userEvent.click(screen.getByRole("button", { name: "Moradia" }));
}

describe("Nova transação — conta", () => {
  it("mostra o tipo ao lado do nome para diferenciar contas do mesmo banco", async () => {
    vi.mocked(useOwnAccounts).mockReturnValue(q([
      { id: "b1", name: "Banco Bradesco", type: "checking", source: "manual" },
      { id: "b2", name: "Banco Bradesco", type: "savings", source: "manual" },
    ]));

    await openForm();

    expect(screen.getByRole("button", { name: "Banco Bradesco | Conta corrente" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Banco Bradesco | Poupança" })).toBeInTheDocument();
  });
});

describe("Nova transação — repetição", () => {
  it("por padrão não repete: salva uma transação comum", async () => {
    await openForm();
    await fillBasics();

    await userEvent.click(screen.getByRole("button", { name: "Salvar Transação" }));

    await waitFor(() => expect(createTx).toHaveBeenCalled());
    expect(createRecurring).not.toHaveBeenCalled();
  });

  // Antes o hub mandava billingDate = data da compra, o que impedia o servidor de calcular a fatura
  // pelo ciclo (fechamento e vencimento) do cartao manual.
  it("não manda billingDate: o servidor calcula a fatura pelo ciclo do cartão", async () => {
    await openForm();
    await fillBasics();

    await userEvent.click(screen.getByRole("button", { name: "Salvar Transação" }));

    await waitFor(() => expect(createTx).toHaveBeenCalled());
    expect(createTx.mock.calls[0][0]).not.toHaveProperty("billingDate");
    expect(createTx.mock.calls[0][0]).toHaveProperty("transactionDate");
  });

  it("todo mês: cria um lançamento fixo com a primeira data e sem parcelas", async () => {
    await openForm();
    await fillBasics("1.500,00");
    await userEvent.click(screen.getByRole("button", { name: "Todo mês (fixo)" }));

    expect(screen.getByText("Valor mensal (R$) *")).toBeInTheDocument();
    expect(screen.getByText("Primeira data")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("entra sozinho no mesmo dia de cada mês");
    await userEvent.click(screen.getByRole("button", { name: "Criar lançamento fixo" }));

    await waitFor(() => expect(createRecurring).toHaveBeenCalled());
    expect(createRecurring).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Notebook",
        amount: 1500,
        type: "expense",
        categoryId: "cat-a",
        totalInstallments: null,
        startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    );
    expect(createTx).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      title: "Lançamento fixo criado!",
      description: "1 lançamento já entrou nas suas transações. Os próximos entram sozinhos todo mês.",
    });
  });

  it("parcelado: pede o número de parcelas e envia o valor de cada uma", async () => {
    createRecurring.mockResolvedValue({ generatedNow: 3 });
    await openForm();
    await fillBasics("400");
    await userEvent.click(screen.getByRole("button", { name: "Parcelado" }));

    expect(screen.getByText("Valor de cada parcela (R$) *")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Número de parcelas"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Criar parcelamento" }));

    await waitFor(() => expect(createRecurring).toHaveBeenCalled());
    expect(createRecurring).toHaveBeenCalledWith(expect.objectContaining({ amount: 400, totalInstallments: 10 }));
    expect(toast).toHaveBeenCalledWith({
      title: "Parcelamento criado!",
      description: "3 lançamentos já entraram nas suas transações. Os próximos entram sozinhos todo mês.",
    });
  });

  it("o campo de parcelas só aceita dígitos", async () => {
    await openForm();
    await userEvent.click(screen.getByRole("button", { name: "Parcelado" }));

    await userEvent.type(screen.getByLabelText("Número de parcelas"), "1a2,5");

    expect(screen.getByLabelText("Número de parcelas")).toHaveValue("125");
  });

  it.each([["1"], ["61"], [""]])("recusa %s parcelas", async (installments) => {
    await openForm();
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Parcelado" }));
    if (installments) await userEvent.type(screen.getByLabelText("Número de parcelas"), installments);

    await userEvent.click(screen.getByRole("button", { name: "Criar parcelamento" }));

    expect(toast).toHaveBeenCalledWith({ title: "Informe de 2 a 60 parcelas", variant: "destructive" });
    expect(createRecurring).not.toHaveBeenCalled();
  });

  it("primeira data futura: avisa que o primeiro lançamento entra na data escolhida", async () => {
    createRecurring.mockResolvedValue({ generatedNow: 0 });
    await openForm();
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Todo mês (fixo)" }));

    await userEvent.click(screen.getByRole("button", { name: "Criar lançamento fixo" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ title: "Lançamento fixo criado!", description: "O primeiro entra sozinho na data escolhida." }),
    );
  });

  it("mostra o erro do servidor, sem fechar o formulário", async () => {
    createRecurring.mockRejectedValue(new Error("A primeira data pode ser de no maximo 12 meses atras."));
    await openForm();
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Todo mês (fixo)" }));

    await userEvent.click(screen.getByRole("button", { name: "Criar lançamento fixo" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        title: "Erro ao criar o lançamento",
        description: "A primeira data pode ser de no maximo 12 meses atras.",
        variant: "destructive",
      }),
    );
    expect(screen.getByRole("button", { name: "Criar lançamento fixo" })).toBeInTheDocument();
  });

  it("limite de transações do plano (402): avisa com o convite de upgrade, não com erro genérico", async () => {
    createRecurring.mockRejectedValue(
      new ApiError("Limite de 50 transacoes por mes atingido no plano atual.", 402, { featureKey: "transactions_per_month", limit: 50 }),
    );
    await openForm();
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Todo mês (fixo)" }));

    await userEvent.click(screen.getByRole("button", { name: "Criar lançamento fixo" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Limite do plano atingido", action: expect.objectContaining({ label: "Ver planos" }) }),
      ),
    );
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao criar o lançamento" }));
  });

  it("voltar para 'Não repete' restaura os rótulos e o botão de salvar", async () => {
    await openForm();
    await userEvent.click(screen.getByRole("button", { name: "Todo mês (fixo)" }));
    await userEvent.click(screen.getByRole("button", { name: "Não repete" }));

    expect(screen.getByText("Valor (R$) *")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar Transação" })).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("o botão 'Fixos e parcelas' abre a lista", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: /Fixos e parcelas/ }));

    expect(screen.getByText(/Nenhum lançamento fixo ou parcelado ainda/)).toBeInTheDocument();
  });
});

describe("Lista — parcelas", () => {
  it("marca a parcela de um parcelamento com '3/10'", () => {
    vi.mocked(useTransactions).mockReturnValue(
      q({
        data: [{
          id: "t1", description: "Notebook", amount: 400, type: "expense", category: "Moradia",
          transactionDate: "2026-11-10", status: "confirmed", installmentNumber: 3, installmentsTotal: 10,
        }],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByLabelText("Parcela 3/10")).toHaveTextContent("3/10");
  });
});
