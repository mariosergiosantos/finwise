import { useEffect, useState, type ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { ApiError } from "@/lib/api";
import { currentPeriod, nextPeriod, previousPeriod } from "@/lib/period";
import { PeriodProvider, usePeriod } from "@/hooks/usePeriod";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";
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
import { useAccounts, useOwnAccounts } from "@/hooks/useAccounts";
import Transactions from "@/pages/Transactions";
import { useTransferSuggestions, useResolveTransferSuggestion, useDismissTransferSuggestions } from "@/hooks/useTransferSuggestions";
import { useIsMobile } from "@/hooks/use-mobile";
import { toast as sonnerToast } from "sonner";

/** Última chamada registrada de um mock (o `Array.prototype.at` não está na lib do tsconfig do hub). */
function lastOf<T>(calls: T[]): T | undefined {
  return calls[calls.length - 1];
}

vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ rows: [] }) }));
vi.mock("sonner", () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
  return { toast };
});

const { needsReview: realNeedsReview } = await vi.importActual<typeof import("@/hooks/useTransactions")>("@/hooks/useTransactions");

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useDataScope", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/useDataScope")>("@/hooks/useDataScope")),
  useDataScope: vi.fn(),
}));
vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/useTransferSuggestions");
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: vi.fn(() => false) }));
vi.mock("@/lib/download", () => ({ saveBlob: vi.fn() }));
const toastMock = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: toastMock }), toast: toastMock }));
vi.mock("@/hooks/useRecurring", () => ({
  useRecurring: () => ({ data: [], isLoading: false }),
  useCreateRecurring: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSetRecurringActive: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRecurring: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({
    data: [
      { id: "cat-a", name: "Alimentação", parentId: null },
      { id: "sub-a", name: "Supermercado", parentId: "cat-a" },
    ],
    isLoading: false,
  }),
}));
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useAccounts: vi.fn(), useOwnAccounts: vi.fn(() => ({ data: [] })) };
});

const scopeValue = (scope: string) => ({ scope, setScope: vi.fn(), members: [], isFamilyAvailable: false, ownerLabel: () => null, isReadOnly: () => false, canShare: false });
const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockTransactions = [
  {
    id: "t1", description: "Supermercado", amount: 250.5,
    type: "expense" as const, category: "Alimentação", subCategory: "Supermercado",
    transactionDate: "2026-04-01", createdAt: "2026-04-01T21:26:00.000Z", status: "confirmed" as const,
  },
  {
    id: "t2", description: "Salário", amount: 5000,
    type: "income" as const, category: "Receitas", subCategory: "Salário/Pró-labore",
    transactionDate: "2026-04-05", status: "confirmed" as const,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useTransactions).mockReturnValue(
    q({ data: mockTransactions, meta: { page: 1, limit: 20, total: mockTransactions.length } })
  );
  vi.mocked(useTransactionsSummary).mockReturnValue(
    q({
      totalExpenses: 250.5,
      totalIncome: 5000,
      balance: 4749.5,
      categoryBreakdown: [{ name: "AlimentaÃ§Ã£o", total: 250.5 }],
    })
  );
  vi.mocked(useCreateTransaction).mockReturnValue(m());
  vi.mocked(useCreateTransfer).mockReturnValue(m());
  vi.mocked(useUpdateTransaction).mockReturnValue(m());
  vi.mocked(useDeleteTransaction).mockReturnValue(m());
  vi.mocked(useApplyCategoryToSimilar).mockReturnValue(m());
  vi.mocked(useExportTransactions).mockReturnValue(m());
  vi.mocked(needsReview).mockImplementation(realNeedsReview);
  vi.mocked(useAccounts).mockReturnValue(q([]));
  vi.mocked(useDataScope).mockReturnValue(scopeValue("self") as never);
  vi.mocked(useTransferSuggestions).mockReturnValue(q([]));
  vi.mocked(useResolveTransferSuggestion).mockReturnValue(m());
  vi.mocked(useDismissTransferSuggestions).mockReturnValue(m());
});

describe("Transactions page — transacoes conectadas", () => {
  const connected = {
    ...mockTransactions[0],
    id: "t3",
    description: "Compra no banco",
    source: "open_finance" as const,
    excludedFromTotals: false,
  };

  beforeEach(() => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [connected], meta: { page: 1, limit: 20, total: 1 } }));
  });

  it("nao oferece excluir", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "Excluir transação" })).toBeNull();
  });

  it("trava os dados do banco e oferece tirar dos totais ao editar", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Editar transação" }));

    expect(screen.getByPlaceholderText("Ex: Supermercado")).toBeDisabled();
    expect(screen.getByRole("switch", { name: /não contar nos totais/i })).toBeDefined();
  });

  it("transacao manual segue editavel e sem a opcao de totais", async () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [mockTransactions[0]], meta: { page: 1, limit: 20, total: 1 } }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Editar transação" }));

    expect(screen.getByPlaceholderText("Ex: Supermercado")).not.toBeDisabled();
    expect(screen.queryByRole("switch", { name: /não contar nos totais/i })).toBeNull();
  });
});

it("campo Data do modal mostra o dia com o HH:MM do lancamento", async () => {
  vi.mocked(useTransactions).mockReturnValue(q({ data: [mockTransactions[0]], meta: { page: 1, limit: 20, total: 1 } }));
  render(<MemoryRouter><Transactions /></MemoryRouter>);
  await userEvent.click(screen.getByRole("button", { name: "Editar transação" }));

  expect(screen.getByDisplayValue(/^01\/04\/2026 \d{2}:\d{2}$/)).toBeDefined();
});

describe("Transactions page — mês por fatura (cartão)", () => {
  const card = { id: "card-1", name: "Itaú Personnalité", type: "credit_card", institutionId: "i1" };
  const checking = { id: "chk-1", name: "Conta Itaú", type: "checking", institutionId: "i1" };

  beforeEach(() => {
    vi.mocked(useAccounts).mockReturnValue(q([card, checking]));
  });

  const chooseAccount = async (current: RegExp, name: RegExp) => {
    await userEvent.click(screen.getAllByRole("combobox").find((el) => current.test(el.textContent ?? ""))!);
    await userEvent.click(await screen.findByRole("option", { name }));
  };

  it("sem cartão selecionado não oferece a escolha e usa o mês da fatura", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.queryByRole("combobox", { name: "Mês por" })).toBeNull();
    expect(lastOf(vi.mocked(useTransactions).mock.calls)?.[10]).toBe("reference");
  });

  it("com um cartão o padrão é o mês da fatura, e cada visão vai explícita para a lista e o resumo", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await chooseAccount(/Todas contas/, /Itaú Personnalité/);
    const view = screen.getByRole("combobox", { name: "Mês por" });
    expect(view).toHaveTextContent("Vencimento da fatura");

    for (const [name, value] of [["Data do lançamento", "purchase"], ["Vencimento da fatura", "reference"]]) {
      await userEvent.click(view);
      await userEvent.click(await screen.findByRole("option", { name }));
      expect(lastOf(vi.mocked(useTransactions).mock.calls)?.[10]).toBe(value);
      expect(lastOf(vi.mocked(useTransactionsSummary).mock.calls)?.[7]).toBe(value);
    }
  });

  it("com um cartão selecionado oferece 'Vencimento da fatura' e mostra o total da fatura", async () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(
      q({ totalExpenses: 15747.71, totalIncome: 5454.1, balance: -10293.61, categoryBreakdown: [], invoiceTotal: 10293.61 }),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await chooseAccount(/Todas contas/, /Itaú Personnalité/);


    expect(lastOf(vi.mocked(useTransactions).mock.calls)?.[10]).toBe("reference");
    expect(lastOf(vi.mocked(useTransactionsSummary).mock.calls)?.[7]).toBe("reference");
    expect(screen.getByText("Total da fatura")).toBeInTheDocument();
    expect(screen.getByText(/10\.293,61/)).toBeInTheDocument();
  });

  it("avisa quando o total do banco para a fatura é maior que o das transações", async () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(
      q({ totalExpenses: 3968.73, totalIncome: 101, balance: -3867.73, categoryBreakdown: [], invoiceTotal: 3867.73, invoiceBankTotal: 5058.5, invoiceDifference: 1190.77 }),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await chooseAccount(/Todas contas/, /Itaú Personnalité/);

    const note = screen.getByRole("status");
    expect(note).toHaveTextContent(/5\.058,50/);
    expect(note).toHaveTextContent(/3\.867,73/);
    expect(note).toHaveTextContent(/1\.190,77 da fatura não estão nas transações/);
  });

  it("avisa quando as transações somam mais que o banco e some o aviso quando a fatura fecha", async () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(
      q({ totalExpenses: 400, totalIncome: 0, balance: -400, categoryBreakdown: [], invoiceTotal: 400, invoiceBankTotal: 350, invoiceDifference: -50 }),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await chooseAccount(/Todas contas/, /Itaú Personnalité/);
    expect(screen.getByRole("status")).toHaveTextContent(/50,00 a mais que o total do banco/);
  });

  it("não mostra aviso quando a fatura fecha nem fora da visão por fatura", async () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(
      q({ totalExpenses: 10, totalIncome: 0, balance: -10, categoryBreakdown: [], invoiceTotal: 10, invoiceBankTotal: 10 }),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await chooseAccount(/Todas contas/, /Itaú Personnalité/);
    await userEvent.click(screen.getByRole("combobox", { name: "Mês por" }));
    await userEvent.click(await screen.findByRole("option", { name: "Vencimento da fatura" }));

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("voltar para uma conta que não é cartão desfaz a visão por fatura", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await chooseAccount(/Todas contas/, /Itaú Personnalité/);
    await userEvent.click(screen.getByRole("combobox", { name: "Mês por" }));
    await userEvent.click(await screen.findByRole("option", { name: "Vencimento da fatura" }));

    await chooseAccount(/Itaú Personnalité/, /Conta Itaú/);

    expect(screen.queryByRole("combobox", { name: "Mês por" })).toBeNull();
    expect(lastOf(vi.mocked(useTransactions).mock.calls)?.[10]).toBe("reference");
  });
});

describe("Transactions page — lista em cartões no celular", () => {
  beforeEach(() => {
    vi.mocked(useIsMobile).mockReturnValue(true);
  });

  afterEach(() => {
    vi.mocked(useIsMobile).mockReturnValue(false);
  });

  it("troca a tabela por cartões, sem rolagem lateral", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.queryByRole("table")).toBeNull();
    const list = screen.getByRole("list", { name: "Transações" });
    expect(within(list).getByText("Supermercado")).toBeDefined();
    expect(within(list).getByText("Salário")).toBeDefined();
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("tocar no cartão abre a edição", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Editar Supermercado" }));

    expect(screen.getByPlaceholderText("Ex: Supermercado")).toBeDefined();
  });

  it("mostra estado vazio e carregando", () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [], meta: { page: 1, limit: 20, total: 0 } }));
    const { unmount } = render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.getByText("Nenhuma transação encontrada")).toBeDefined();
    unmount();

    vi.mocked(useTransactions).mockReturnValue({ data: undefined, isLoading: true, isError: false, error: null } as never);
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.getByRole("list", { name: "Transações" }).querySelectorAll("li").length).toBe(6);
  });

  it("transferência e transação conectada não abrem edição e a conectada não oferece excluir", () => {
    vi.mocked(useTransactions).mockReturnValue(q({
      data: [
        { ...mockTransactions[0], id: "t9", description: "Pix enviado", transferGroupId: "g1", excludedFromTotals: true },
        { ...mockTransactions[1], id: "t8", description: "Compra no banco", source: "open_finance" },
      ],
      meta: { page: 1, limit: 20, total: 2 },
    }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.queryByRole("button", { name: "Editar Pix enviado" })).toBeNull();
    expect(screen.getByText("Transferência")).toBeDefined();
    expect(screen.getAllByRole("button", { name: "Excluir transação" })).toHaveLength(1);
  });
});

describe("Transactions page — smoke tests", () => {
  it("renders without crashing", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders with transaction data", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders loading state", () => {
    vi.mocked(useTransactions).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders empty transaction list", () => {
    vi.mocked(useTransactions).mockReturnValue(
      q({ data: [], meta: { page: 1, limit: 20, total: 0 } })
    );
    vi.mocked(useTransactionsSummary).mockReturnValue(
      q({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] })
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });
});

describe("Transactions page — fila A revisar e aprendizado", () => {
  const uncertain = {
    ...mockTransactions[0],
    id: "t9",
    description: "Loja Desconhecida",
    categoryId: "cat-outros",
    subCategoryId: "sub-outros",
    categorySource: "ai" as const,
    categoryConfidence: 0.3,
  };

  const summaryWith = (needsReviewCount: number) =>
    q({ totalExpenses: 1, totalIncome: 1, balance: 0, categoryBreakdown: [], needsReviewCount });

  it("não mostra o filtro quando não há nada a revisar", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: /a revisar/i })).toBeNull();
  });

  it("mostra a contagem e filtra dentro do período escolhido ao ativar", async () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(summaryWith(3));
    render(<MemoryRouter initialEntries={["/transactions?mes=2026-03"]}><Transactions /></MemoryRouter>);

    const button = screen.getByRole("button", { name: /a revisar \(3\)/i });
    expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(button);

    const lastCall = lastOf(vi.mocked(useTransactions).mock.calls)!;
    expect(lastCall[0]).toBe("3");
    expect(lastCall[1]).toBe("2026");
    expect(lastCall[9]).toBe(true);
    expect(screen.getByRole("button", { name: /a revisar \(3\)/i })).toHaveAttribute("aria-pressed", "true");
  });

  // Antes: com a fila ligada o saldo e o gráfico seguiam somando tudo, e a lista podia estar vazia.
  it("o resumo (saldo, totais e gráfico) segue a fila: pede só o que está a revisar", async () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(summaryWith(3));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(lastOf(vi.mocked(useTransactionsSummary).mock.calls)![10]).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: /a revisar \(3\)/i }));

    expect(lastOf(vi.mocked(useTransactionsSummary).mock.calls)![10]).toBe(true);
  });

  it("marca a sugestão da IA e confirma com a mesma categoria", async () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [uncertain], meta: { page: 1, limit: 20, total: 1 } }));
    const update = m();
    update.mutateAsync.mockResolvedValue({});
    vi.mocked(useUpdateTransaction).mockReturnValue(update);
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByText("Sugestão da IA")).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar categoria" }));

    expect(update.mutateAsync).toHaveBeenCalledWith({ id: "t9", categoryId: "cat-outros", subCategoryId: "sub-outros" });
  });

  it("não oferece confirmar para quem já escolheu ou para confiança alta", () => {
    vi.mocked(useTransactions).mockReturnValue(q({
      data: [
        { ...uncertain, id: "a", categorySource: "user" as const },
        { ...uncertain, id: "b", categoryConfidence: 0.95 },
      ],
      meta: { page: 1, limit: 20, total: 2 },
    }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.queryByRole("button", { name: "Confirmar categoria" })).toBeNull();
    expect(screen.queryByText("Sugestão da IA")).toBeNull();
  });

  it("avisa quando a confirmação falha", async () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [uncertain], meta: { page: 1, limit: 20, total: 1 } }));
    const update = m();
    update.mutateAsync.mockRejectedValue(new Error("x"));
    vi.mocked(useUpdateTransaction).mockReturnValue(update);
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Confirmar categoria" }));

    expect(update.mutateAsync).toHaveBeenCalled();
  });

  describe("ao salvar uma edição", () => {
    async function editAndSave(similarCount: number | undefined) {
      const update = m();
      update.mutateAsync.mockResolvedValue(similarCount === undefined ? undefined : { similarCount });
      vi.mocked(useUpdateTransaction).mockReturnValue(update);
      const apply = m();
      apply.mutateAsync.mockResolvedValue({ updated: 2 });
      vi.mocked(useApplyCategoryToSimilar).mockReturnValue(apply);
      vi.mocked(useTransactions).mockReturnValue(q({
        data: [{ ...mockTransactions[0], categoryId: "cat-a", subCategoryId: "sub-a" }],
        meta: { page: 1, limit: 20, total: 1 },
      }));

      render(<MemoryRouter><Transactions /></MemoryRouter>);
      await userEvent.click(screen.getByRole("button", { name: "Editar transação" }));
      await userEvent.click(screen.getByRole("button", { name: /salvar/i }));
      // O salvamento e assincrono: espera o fim da mutation antes de olhar os toasts.
      await vi.waitFor(() => expect(update.mutateAsync).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { apply };
    }

    it("só reenvia a categoria quando ela mudou (editar o valor não confirma sugestão nem cria regra)", async () => {
      await editAndSave(0);

      const sent = vi.mocked(useUpdateTransaction).mock.results[0].value.mutateAsync.mock.calls[0][0];
      expect(sent).not.toHaveProperty("categoryId");
      expect(sent).not.toHaveProperty("subCategoryId");
      expect(sent).toMatchObject({ id: "t1", description: "Supermercado" });
    });

    it("oferece aplicar às parecidas e aplica ao confirmar", async () => {
      const { apply } = await editAndSave(2);

      const [message, options] = vi.mocked(sonnerToast).mock.calls[0] as unknown as [string, { description: string; action: { label: string; onClick: () => void } }];
      expect(message).toContain("Supermercado");
      expect(options.description).toBe("Há 2 transações parecidas com outra categoria.");
      expect(options.action.label).toBe("Aplicar às outras 2");

      options.action.onClick();
      await vi.waitFor(() => expect(sonnerToast.success).toHaveBeenCalledWith("2 transações atualizadas."));
      expect(apply.mutateAsync).toHaveBeenCalledWith("t1");
    });

    it("singular quando só há uma parecida", async () => {
      await editAndSave(1);
      const [, options] = vi.mocked(sonnerToast).mock.calls[0] as unknown as [string, { description: string; action: { label: string } }];
      expect(options.description).toBe("Há 1 transação parecida com outra categoria.");
      expect(options.action.label).toBe("Aplicar à outra");
    });

    it("não oferece nada quando não há parecidas", async () => {
      await editAndSave(0);
      expect(sonnerToast).not.toHaveBeenCalled();
    });

    it("tolera resposta sem similarCount", async () => {
      await editAndSave(undefined);
      expect(sonnerToast).not.toHaveBeenCalled();
    });

    // Aplicar às parecidas exige o plano com IA: o FREE via um aviso genérico de erro, sem saber que era o plano.
    it("se o plano não inclui, mostra o aviso do plano com atalho em vez do erro genérico", async () => {
      const { apply } = await editAndSave(3);
      apply.mutateAsync.mockRejectedValue(new ApiError("Plano superior", 402, null));

      const [, options] = vi.mocked(sonnerToast).mock.calls[0] as unknown as [string, { action: { onClick: () => void } }];
      options.action.onClick();

      await vi.waitFor(() => expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Disponível nos planos pagos" })));
      expect(sonnerToast.error).not.toHaveBeenCalled();
    });

    it("informa quando aplicar às parecidas falha", async () => {
      const { apply } = await editAndSave(3);
      apply.mutateAsync.mockRejectedValue(new Error("x"));

      const [, options] = vi.mocked(sonnerToast).mock.calls[0] as unknown as [string, { action: { onClick: () => void } }];
      options.action.onClick();

      await vi.waitFor(() => expect(sonnerToast.error).toHaveBeenCalledWith("Não foi possível aplicar às transações parecidas."));
    });
  });
});

describe("Transactions page — transferências", () => {
  const transferLeg = {
    id: "tr1",
    description: "Transferência para Cartão Roxo",
    amount: 400,
    type: "expense" as const,
    category: undefined,
    transactionDate: "2026-11-10",
    status: "confirmed" as const,
    excludedFromTotals: true,
    transferGroupId: "g1",
  };

  it("marca a ponta da transferência, sem oferecer edição, e abre a transferência ao clicar na linha sem efeito", async () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [transferLeg], meta: { page: 1, limit: 20, total: 1 } }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByText("Transferência")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar transação" })).toBeNull();

    // Clicar na linha não abre o editor (as duas pontas andam juntas).
    await userEvent.click(screen.getByText("Transferência para Cartão Roxo"));
    expect(screen.queryByText("Editar Transação")).toBeNull();
  });

  it("a entrada da transferência não aparece em verde como se fosse receita", () => {
    vi.mocked(useTransactions).mockReturnValue(
      q({ data: [{ ...transferLeg, id: "tr2", type: "income" as const }], meta: { page: 1, limit: 20, total: 1 } }),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    const amount = screen.getByText(/\+/);
    expect(amount.className).not.toContain("text-positive");
  });

  it("excluir uma transferência avisa que as duas contas são afetadas", async () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [transferLeg], meta: { page: 1, limit: 20, total: 1 } }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Excluir transação" }));

    expect(screen.getByText("Excluir transferência")).toBeInTheDocument();
    expect(screen.getByText(/excluída nas duas contas e os saldos voltam ao que eram/)).toBeInTheDocument();
  });

  describe("aporte em meta", () => {
    const contributionLeg = { ...transferLeg, id: "ap1", description: "Aporte na meta Reserva", goalContributionId: "c1" };

    it("marca como 'Aporte em meta' (e não 'Transferência'), sem oferecer edição", () => {
      vi.mocked(useTransactions).mockReturnValue(q({ data: [contributionLeg], meta: { page: 1, limit: 20, total: 1 } }));
      render(<MemoryRouter><Transactions /></MemoryRouter>);

      expect(screen.getByText("Aporte em meta")).toBeInTheDocument();
      expect(screen.queryByText("Transferência")).toBeNull();
      expect(screen.queryByRole("button", { name: "Editar transação" })).toBeNull();
    });

    it("excluir avisa que o aporte inteiro é desfeito (movimento e progresso da meta)", async () => {
      vi.mocked(useTransactions).mockReturnValue(q({ data: [contributionLeg], meta: { page: 1, limit: 20, total: 1 } }));
      render(<MemoryRouter><Transactions /></MemoryRouter>);

      await userEvent.click(screen.getByRole("button", { name: "Excluir transação" }));

      expect(screen.getByText("Excluir aporte em meta")).toBeInTheDocument();
      expect(screen.getByText(/aporte inteiro será desfeito/)).toBeInTheDocument();
      expect(screen.queryByText(/excluída nas duas contas/)).toBeNull();
    });

    it("no celular o cartão também mostra o selo de aporte", () => {
      vi.mocked(useIsMobile).mockReturnValue(true);
      vi.mocked(useTransactions).mockReturnValue(q({ data: [contributionLeg], meta: { page: 1, limit: 20, total: 1 } }));
      render(<MemoryRouter><Transactions /></MemoryRouter>);

      expect(within(screen.getByRole("list", { name: "Transações" })).getByText("Aporte em meta")).toBeInTheDocument();
      vi.mocked(useIsMobile).mockReturnValue(false);
    });
  });

  describe("aporte ou resgate de investimento", () => {
    // Só há uma ponta (a outra metade é a própria posição), então não é "nas duas contas".
    const investmentLeg = { ...transferLeg, id: "inv1", description: "Aporte em CDB Teste", exclusionReason: "investment" as const };

    it("excluir avisa que o movimento da posição também é desfeito", async () => {
      vi.mocked(useTransactions).mockReturnValue(q({ data: [investmentLeg], meta: { page: 1, limit: 20, total: 1 } }));
      render(<MemoryRouter><Transactions /></MemoryRouter>);

      await userEvent.click(screen.getByRole("button", { name: "Excluir transação" }));

      expect(screen.getByText("Excluir movimento de investimento")).toBeInTheDocument();
      expect(screen.getByText(/movimento inteiro será desfeito.*valor da posição/)).toBeInTheDocument();
      expect(screen.queryByText(/excluída nas duas contas/)).toBeNull();
    });
  });

  it("uma transação comum continua com o texto de exclusão de sempre", async () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [mockTransactions[0]], meta: { page: 1, limit: 20, total: 1 } }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Excluir transação" }));

    expect(screen.getByText("Excluir Transação")).toBeInTheDocument();
    expect(screen.queryByText("Excluir transferência")).toBeNull();
  });

});

describe("Transactions page — conta na lista", () => {
  it("mostra o tipo da conta na tabela, para diferenciar contas do mesmo banco", () => {
    vi.mocked(useTransactions).mockReturnValue(
      q({
        data: [
          { ...mockTransactions[0], id: "c1", account: "Banco Bradesco", accountType: "checking" },
          { ...mockTransactions[1], id: "c2", account: "Banco Bradesco", accountType: "savings" },
        ],
        meta: { page: 1, limit: 20, total: 2 },
      }),
    );

    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getAllByText("Banco Bradesco | Conta corrente").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Banco Bradesco | Poupança").length).toBeGreaterThan(0);
  });
});

describe("Transactions: sugestões de transferência", () => {
  const suggestion = { id: "s1", kind: "pair", reason: "own_transfer", expense: { id: "e1", date: "2026-04-02", amount: 100, description: "PIX enviado", accountName: "Conta A" }, income: { id: "i1", date: "2026-04-02", amount: 100, description: "PIX recebido", accountName: "Conta B" } };

  it("não mostra a faixa quando não há sugestões", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.queryByText(/possíve(l|is) transferência/)).not.toBeInTheDocument();
  });

  it("mostra a faixa com o total e abre o diálogo em Revisar", async () => {
    vi.mocked(useTransferSuggestions).mockReturnValue(q([suggestion, { ...suggestion, id: "s2", expense: { ...suggestion.expense, id: "e2" } }]));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.getByText("2 possíveis transferências entre suas contas")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Revisar" }));
    expect(await screen.findByRole("heading", { name: "Possíveis transferências" })).toBeInTheDocument();
  });

  it("conta por saída: uma saída ambígua com duas entradas candidatas é 1 possível transferência", () => {
    vi.mocked(useTransferSuggestions).mockReturnValue(
      q([suggestion, { ...suggestion, id: "s2", income: { ...suggestion.income, id: "i2" } }]),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.getByText("1 possível transferência entre suas contas")).toBeInTheDocument();
  });

  it("usa o singular com uma sugestão", () => {
    vi.mocked(useTransferSuggestions).mockReturnValue(q([suggestion]));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.getByText("1 possível transferência entre suas contas")).toBeInTheDocument();
  });

  it("esconde a faixa fora do escopo próprio mesmo com itens", () => {
    vi.mocked(useDataScope).mockReturnValue(scopeValue("family") as never);
    vi.mocked(useTransferSuggestions).mockReturnValue(q([suggestion]));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.queryByText(/possíve(l|is) transferência/)).not.toBeInTheDocument();
  });

  it("esconde a faixa enquanto carrega", () => {
    vi.mocked(useTransferSuggestions).mockReturnValue({ ...q([suggestion]), isLoading: true });
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.queryByText(/possíve(l|is) transferência/)).not.toBeInTheDocument();
  });

  it.each([["bill_payment", "Pagamento de fatura"], ["balance_adjustment", "Ajuste de saldo"]] as const)("mostra o motivo da exclusão ao lado da transação: %s", (exclusionReason, label) => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [{ ...mockTransactions[0], excludedFromTotals: true, exclusionReason }], meta: { page: 1, limit: 20, total: 1 } }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  });
});

describe("Transactions page — busca, paginação e limpar filtros", () => {
  const checking = { id: "chk-1", name: "Conta Itaú", type: "checking", institutionId: "i1" };
  const lastArg = (index: number) => {
    const { calls } = vi.mocked(useTransactions).mock;
    return calls[calls.length - 1]?.[index];
  };
  const searchBox = () => screen.getByPlaceholderText("Buscar transações...");

  beforeEach(() => {
    vi.mocked(useAccounts).mockReturnValue(q([checking]));
    // 100 transações em páginas de 20: a paginação aparece.
    vi.mocked(useTransactions).mockReturnValue(q({ data: mockTransactions, meta: { page: 1, limit: 20, total: 100 } }));
  });

  // Antes, cada tecla disparava duas requisições e a tabela piscava em skeleton.
  it("não busca a cada tecla: espera o usuário parar de digitar", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    fireEvent.change(searchBox(), { target: { value: "mercado" } });

    expect(lastArg(6)).toBe("");
    await waitFor(() => expect(lastArg(6)).toBe("mercado"));
  });

  // Antes, quem estava na página 5 e filtrava via uma lista vazia: a página 5 do filtro novo não existe.
  it("volta para a página 1 ao digitar uma busca", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByText("2", { selector: "a" }));
    expect(lastArg(2)).toBe(2);

    fireEvent.change(searchBox(), { target: { value: "x" } });

    expect(lastArg(2)).toBe(1);
  });

  it("volta para a página 1 ao escolher uma conta", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByText("2", { selector: "a" }));
    expect(lastArg(2)).toBe(2);

    await userEvent.click(screen.getAllByRole("combobox").find((el) => /Todas contas/.test(el.textContent ?? ""))!);
    await userEvent.click(await screen.findByRole("option", { name: /Conta Itaú/ }));

    expect(lastArg(2)).toBe(1);
    expect(lastArg(8)).toBe("chk-1");
  });

  it("só oferece 'Limpar filtros' quando há filtro ativo", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: /limpar filtros/i })).toBeNull();

    fireEvent.change(searchBox(), { target: { value: "x" } });

    expect(await screen.findByRole("button", { name: /limpar filtros/i })).toBeInTheDocument();
  });

  it("'Limpar filtros' zera busca, conta e volta para a página 1", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    fireEvent.change(searchBox(), { target: { value: "mercado" } });
    await userEvent.click(screen.getAllByRole("combobox").find((el) => /Todas contas/.test(el.textContent ?? ""))!);
    await userEvent.click(await screen.findByRole("option", { name: /Conta Itaú/ }));
    await userEvent.click(screen.getByText("2", { selector: "a" }));
    await waitFor(() => expect(lastArg(6)).toBe("mercado"));

    await userEvent.click(screen.getByRole("button", { name: /limpar filtros/i }));

    expect(searchBox()).toHaveValue("");
    expect(lastArg(6)).toBe("");
    expect(lastArg(8)).toBe("all");
    expect(lastArg(2)).toBe(1);
    expect(screen.queryByRole("button", { name: /limpar filtros/i })).toBeNull();
  });
});

describe("Transactions page — seletor de período padrão", () => {
  const lastArg = (index: number) => {
    const { calls } = vi.mocked(useTransactions).mock;
    return calls[calls.length - 1]?.[index];
  };

  it("usa o mesmo navegador de mês das outras telas, no mês atual", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    const current = currentPeriod();
    expect(screen.getByRole("group", { name: "Período" })).toBeInTheDocument();
    expect(lastArg(0)).toBe(String(current.month));
    expect(lastArg(1)).toBe(String(current.year));
  });

  it("voltar um mês refaz a lista com o mês anterior e volta para a página 1", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    const previous = previousPeriod(currentPeriod());
    expect(lastArg(0)).toBe(String(previous.month));
    expect(lastArg(1)).toBe(String(previous.year));
    expect(lastArg(2)).toBe(1);
  });

  it("'Ano todo' pede o ano inteiro e o navegador passa a andar de ano em ano", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Ano todo" }));

    expect(lastArg(0)).toBe("all");
    expect(lastArg(1)).toBe(String(currentPeriod().year));
    expect(screen.getByText(`Ano de ${currentPeriod().year}`)).toBeInTheDocument();
  });

  it("voltar a 'Mês' devolve o mês que estava escolhido", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Ano todo" }));

    await userEvent.click(screen.getByRole("button", { name: "Por mês" }));

    expect(lastArg(0)).toBe(String(currentPeriod().month));
  });
});

describe("Transactions page — meses futuros (parcelas do cartão a vencer)", () => {
  const lastArg = (index: number) => lastOf(vi.mocked(useTransactions).mock.calls)?.[index];
  const pad = (month: number) => String(month).padStart(2, "0");
  const next = nextPeriod(currentPeriod());
  const nextParam = `${next.year}-${pad(next.month)}`;

  function Probe() {
    const location = useLocation();
    return <output data-testid="url">{location.search}</output>;
  }
  function SharedPeriod() {
    const { period } = usePeriod();
    return <output data-testid="shared">{`${period.year}-${pad(period.month)}`}</output>;
  }
  const renderAt = (url: string) =>
    render(
      <PeriodProvider>
        <MemoryRouter initialEntries={[url]}>
          <Probe />
          <SharedPeriod />
          <Transactions />
        </MemoryRouter>
      </PeriodProvider>,
    );

  it("deixa avançar para o mês seguinte, refaz a lista com ele e guarda o mês na URL", async () => {
    renderAt("/transactions");

    const forward = screen.getByRole("button", { name: "Próximo mês" });
    expect(forward).toBeEnabled();
    await userEvent.click(forward);

    expect(lastArg(0)).toBe(String(next.month));
    expect(lastArg(1)).toBe(String(next.year));
    expect(screen.getByTestId("url")).toHaveTextContent(`mes=${nextParam}`);
    expect(screen.getByRole("button", { name: "Mês atual" })).toBeInTheDocument();
  });

  it("o mês futuro não vira o período das outras telas (que não navegam até lá)", async () => {
    renderAt("/transactions");
    const current = currentPeriod();

    await userEvent.click(screen.getByRole("button", { name: "Próximo mês" }));

    expect(screen.getByTestId("shared")).toHaveTextContent(`${current.year}-${pad(current.month)}`);
  });

  it("abre direto num mês futuro vindo da URL sem mexer no período compartilhado", () => {
    renderAt(`/transactions?mes=${nextParam}`);
    const current = currentPeriod();

    expect(lastArg(0)).toBe(String(next.month));
    expect(lastArg(1)).toBe(String(next.year));
    expect(screen.getByTestId("shared")).toHaveTextContent(`${current.year}-${pad(current.month)}`);
  });

  it("'Mês atual' volta do futuro e limpa o mês da URL", async () => {
    renderAt(`/transactions?mes=${nextParam}`);

    await userEvent.click(screen.getByRole("button", { name: "Mês atual" }));

    expect(lastArg(0)).toBe(String(currentPeriod().month));
    expect(screen.getByTestId("url")).not.toHaveTextContent("mes=");
  });

  it("um mês além do limite na URL é ignorado e a lista abre no mês atual", () => {
    renderAt(`/transactions?mes=${currentPeriod().year + 5}-01`);

    expect(lastArg(0)).toBe(String(currentPeriod().month));
    expect(lastArg(1)).toBe(String(currentPeriod().year));
  });

  it("no período 'De/Até' aceita meses futuros", async () => {
    renderAt("/transactions");

    await userEvent.click(screen.getByRole("button", { name: /^Período$/ }));
    await userEvent.click(screen.getByRole("combobox", { name: /Ano final/ }));

    // O seletor oferece o ano seguinte (e o seguinte a ele, até 24 meses à frente).
    expect(await screen.findByRole("option", { name: String(currentPeriod().year + 1) })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: String(currentPeriod().year + 2) })).toBeInTheDocument();
  });

  describe("selo da linha ainda não cobrada", () => {
    const futureDate = `${nextParam}-15`;
    const forecastRow = {
      ...mockTransactions[0], id: "f1", description: "SAMSUNG NO ITAU 3/21", source: "open_finance" as const,
      status: "pending" as const, transactionDate: futureDate, installmentNumber: 3, installmentsTotal: 21,
    };
    const pastPending = { ...forecastRow, id: "p1", description: "Compra pendente", transactionDate: "2024-03-10" };

    it("pendente com data futura aparece como 'Prevista', e a pendente de hoje para trás segue 'Pendente'", () => {
      vi.mocked(useTransactions).mockReturnValue(q({ data: [forecastRow, pastPending], meta: { page: 1, limit: 20, total: 2 } }));
      renderAt(`/transactions?mes=${nextParam}`);

      expect(screen.getByText("Prevista")).toHaveAttribute("title", expect.stringContaining("Ainda não cobrada"));
      expect(screen.getByText("Pendente")).toBeInTheDocument();
    });

    it("no celular o cartão também mostra 'Prevista'", () => {
      vi.mocked(useIsMobile).mockReturnValue(true);
      vi.mocked(useTransactions).mockReturnValue(q({ data: [forecastRow], meta: { page: 1, limit: 20, total: 1 } }));
      renderAt(`/transactions?mes=${nextParam}`);

      expect(screen.getByText("Prevista")).toBeInTheDocument();
      vi.mocked(useIsMobile).mockReturnValue(false);
    });
  });
});

describe("Transactions page — filtros na URL", () => {
  const lastArg = (index: number) => {
    const { calls } = vi.mocked(useTransactions).mock;
    return calls[calls.length - 1]?.[index];
  };
  const accountsFixture = [{ id: "acc-1", name: "Conta Itaú", type: "checking", institutionId: "i1" }];

  function Probe() {
    const location = useLocation();
    return <output data-testid="url">{location.search}</output>;
  }
  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Probe />
        <Transactions />
      </MemoryRouter>,
    );

  beforeEach(() => {
    vi.mocked(useAccounts).mockReturnValue(q(accountsFixture));
  });

  // Antes a página ignorava a URL: os links de Análise e Insights caíam em /transactions sem filtro nenhum.
  it("abre já filtrada pelo que vem na URL", () => {
    renderAt("/transactions?categoria=cat-a&subcategoria=sub-a&conta=acc-1&tipo=despesa&busca=uber&mes=2026-03");

    expect(lastArg(0)).toBe("3");
    expect(lastArg(1)).toBe("2026");
    expect(lastArg(4)).toBe("cat-a");
    expect(lastArg(5)).toBe("expense");
    expect(lastArg(6)).toBe("uber");
    expect(lastArg(7)).toBe("sub-a");
    expect(lastArg(8)).toBe("acc-1");
    expect(screen.getByPlaceholderText("Buscar transações...")).toHaveValue("uber");
  });

  it("sem parâmetros não suja o endereço", () => {
    renderAt("/transactions");

    expect(screen.getByTestId("url")).toHaveTextContent("");
  });

  it("digitar na busca escreve na URL, sem empilhar histórico", () => {
    renderAt("/transactions");

    fireEvent.change(screen.getByPlaceholderText("Buscar transações..."), { target: { value: "padaria" } });

    expect(screen.getByTestId("url")).toHaveTextContent("busca=padaria");
  });

  it("mudar o mês e o 'Ano todo' escrevem o período na URL", async () => {
    renderAt("/transactions");
    const previous = previousPeriod(currentPeriod());

    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(screen.getByTestId("url")).toHaveTextContent(`mes=${previous.year}-${String(previous.month).padStart(2, "0")}`);

    await userEvent.click(screen.getByRole("button", { name: "Ano todo" }));
    expect(screen.getByTestId("url")).toHaveTextContent(`ano=${previous.year}`);
    expect(screen.getByTestId("url")).not.toHaveTextContent("mes=");
  });

  it("'Limpar filtros' tira os filtros da URL e mantém o período", async () => {
    renderAt("/transactions?busca=uber&categoria=cat-a&mes=2026-03");

    await userEvent.click(screen.getByRole("button", { name: /limpar filtros/i }));

    expect(screen.getByTestId("url")).toHaveTextContent("mes=2026-03");
    expect(screen.getByTestId("url")).not.toHaveTextContent("busca");
    expect(screen.getByTestId("url")).not.toHaveTextContent("categoria");
    expect(lastArg(4)).toBe("all");
  });

  // Um link para /transactions?... clicado com a página já aberta (ex.: do Painel pelo menu) tem que valer.
  it("navegar para outra URL com a página aberta aplica os novos filtros e volta à página 1", async () => {
    function Jump() {
      const navigate = useNavigate();
      return <button onClick={() => navigate("/transactions?categoria=cat-a")}>ir</button>;
    }
    render(
      <MemoryRouter initialEntries={["/transactions"]}>
        <Jump />
        <Transactions />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole("button", { name: "ir" }));

    expect(lastArg(4)).toBe("cat-a");
    expect(lastArg(2)).toBe(1);
  });
});


describe("Transactions page — período de vários meses", () => {
  // Argumentos posicionais dos hooks: lista = [..., view(10), endMonth(11), endYear(12)]; resumo = [..., view(7), endMonth(8), endYear(9)].
  const listArg = (index: number) => lastOf(vi.mocked(useTransactions).mock.calls)?.[index];
  const summaryArg = (index: number) => lastOf(vi.mocked(useTransactionsSummary).mock.calls)?.[index];

  function Probe() {
    const location = useLocation();
    return <output data-testid="url">{location.search}</output>;
  }
  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Probe />
        <Transactions />
      </MemoryRouter>,
    );
  const pick = async (name: RegExp, option: string) => {
    await userEvent.click(screen.getByRole("combobox", { name }));
    await userEvent.click(await screen.findByRole("option", { name: option }));
  };
  const applyJanToMar = async () => {
    await userEvent.click(screen.getByRole("button", { name: /^Período$/ }));
    await pick(/Ano inicial/, "2026");
    await pick(/Mês inicial/, "Janeiro");
    await pick(/Ano final/, "2026");
    await pick(/Mês final/, "Março");
    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));
  };

  it("abre pela URL (mes + ate): a lista e o resumo usam o período e o rótulo mostra os dois meses", () => {
    renderAt("/transactions?mes=2026-01&ate=2026-03");

    expect([listArg(0), listArg(1), listArg(11), listArg(12)]).toEqual(["1", "2026", "3", "2026"]);
    expect([summaryArg(0), summaryArg(1), summaryArg(8), summaryArg(9)]).toEqual(["1", "2026", "3", "2026"]);
    expect(screen.getByText("Jan/2026 – Mar/2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mês anterior" })).not.toBeInTheDocument();
  });

  it("sem período de vários meses, o fim não é enviado", () => {
    renderAt("/transactions?mes=2026-01");

    expect([listArg(11), listArg(12)]).toEqual([undefined, undefined]);
    expect([summaryArg(8), summaryArg(9)]).toEqual([undefined, undefined]);
  });

  it("escolher de janeiro de 2026 a março de 2026 refaz a lista, volta à página 1 e escreve na URL", async () => {
    renderAt("/transactions");

    await applyJanToMar();

    expect([listArg(0), listArg(1), listArg(11), listArg(12)]).toEqual(["1", "2026", "3", "2026"]);
    expect(listArg(2)).toBe(1);
    expect(screen.getByTestId("url")).toHaveTextContent("mes=2026-01&ate=2026-03");
    expect(screen.getByText("Jan/2026 – Mar/2026")).toBeInTheDocument();
  });

  it("os outros filtros não desfazem o período", async () => {
    renderAt("/transactions?mes=2026-01&ate=2026-03");

    fireEvent.change(screen.getByPlaceholderText("Buscar transações..."), { target: { value: "padaria" } });

    expect(screen.getByTestId("url")).toHaveTextContent("busca=padaria");
    expect(screen.getByTestId("url")).toHaveTextContent("ate=2026-03");
    expect(listArg(12)).toBe("2026");
  });

  it("o X volta para um mês só (o inicial) e tira o fim da URL", async () => {
    renderAt("/transactions?mes=2026-01&ate=2026-03");

    await userEvent.click(screen.getByRole("button", { name: "Voltar para um mês só" }));

    expect(screen.getByTestId("url")).toHaveTextContent("mes=2026-01");
    expect(screen.getByTestId("url")).not.toHaveTextContent("ate=");
    expect([listArg(0), listArg(1), listArg(11)]).toEqual(["1", "2026", undefined]);
    expect(screen.getByRole("button", { name: "Mês anterior" })).toBeInTheDocument();
  });

  it("'Ano todo' sai do período de vários meses", async () => {
    renderAt("/transactions?mes=2026-01&ate=2026-03");

    await userEvent.click(screen.getByRole("button", { name: "Ano todo" }));

    expect(screen.getByTestId("url")).toHaveTextContent("ano=2026");
    expect(screen.getByTestId("url")).not.toHaveTextContent("ate=");
    expect([listArg(0), listArg(1), listArg(11)]).toEqual(["all", "2026", undefined]);
  });

  it("aplicar o mesmo mês nos dois lados vale como mês único", async () => {
    renderAt("/transactions");

    await userEvent.click(screen.getByRole("button", { name: /^Período$/ }));
    await pick(/Ano inicial/, "2026");
    await pick(/Mês inicial/, "Fevereiro");
    await pick(/Ano final/, "2026");
    await pick(/Mês final/, "Fevereiro");
    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(screen.getByTestId("url")).toHaveTextContent("mes=2026-02");
    expect(screen.getByTestId("url")).not.toHaveTextContent("ate=");
    expect(listArg(11)).toBeUndefined();
    expect(screen.getByRole("button", { name: "Mês anterior" })).toBeInTheDocument();
  });

  it("a partir do 'Ano todo', escolher um período sai do ano todo e vale o intervalo", async () => {
    renderAt("/transactions?ano=2026");

    await applyJanToMar();

    expect(screen.getByTestId("url")).toHaveTextContent("mes=2026-01&ate=2026-03");
    expect(screen.getByTestId("url")).not.toHaveTextContent("ano=");
    expect([listArg(0), listArg(1), listArg(11), listArg(12)]).toEqual(["1", "2026", "3", "2026"]);
  });

  it("a partir do 'Ano todo', aplicar um mês só vira mês único", async () => {
    renderAt("/transactions?ano=2026");

    await userEvent.click(screen.getByRole("button", { name: /^Período$/ }));
    await pick(/Mês inicial/, "Fevereiro");
    await pick(/Mês final/, "Fevereiro");
    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(screen.getByTestId("url")).toHaveTextContent("mes=2026-02");
    expect(screen.getByTestId("url")).not.toHaveTextContent("ano=");
    expect(listArg(0)).toBe("2");
  });

  it("na visão por fatura, o período fala em 'faturas' (várias somadas)", () => {
    vi.mocked(useAccounts).mockReturnValue(q([{ id: "card-1", name: "Cartão", type: "credit_card", institutionId: "i1" }]));
    vi.mocked(useTransactionsSummary).mockReturnValue(
      q({ totalExpenses: 10, totalIncome: 0, balance: -10, categoryBreakdown: [], invoiceTotal: 10, invoiceBankTotal: 25, invoiceDifference: 15 }),
    );
    renderAt("/transactions?mes=2026-01&ate=2026-03&conta=card-1");

    return userEvent.click(screen.getByRole("combobox", { name: "Mês por" }))
      .then(() => userEvent.click(screen.getByRole("option", { name: "Vencimento da fatura" })))
      .then(() => {
        expect(screen.getByText("Total das faturas")).toBeInTheDocument();
        expect(screen.getByText(/para estas faturas/)).toBeInTheDocument();
      });
  });

});

describe("Transactions page — ordenação da tabela", () => {
  // Posicional: o último argumento de useTransactions é a ordenação (índice 13).
  const sortArg = () => lastOf(vi.mocked(useTransactions).mock.calls)?.[13];
  const header = (name: string) => screen.getByRole("columnheader", { name });

  function Probe() {
    const location = useLocation();
    return <output data-testid="url">{location.search}</output>;
  }
  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Probe />
        <Transactions />
      </MemoryRouter>,
    );

  it("abre na ordem de sempre: data, da mais recente (e a URL fica limpa)", () => {
    renderAt("/transactions");

    expect(sortArg()).toEqual({ field: "date", direction: "desc" });
    expect(header("Data")).toHaveAttribute("aria-sort", "descending");
    expect(header("Valor")).toHaveAttribute("aria-sort", "none");
    expect(screen.getByTestId("url")).toHaveTextContent("");
  });

  it("clicar em Valor ordena do maior para o menor; clicar de novo inverte", async () => {
    renderAt("/transactions");

    await userEvent.click(within(header("Valor")).getByRole("button"));
    expect(sortArg()).toEqual({ field: "amount", direction: "desc" });
    expect(header("Valor")).toHaveAttribute("aria-sort", "descending");
    expect(header("Data")).toHaveAttribute("aria-sort", "none");
    expect(screen.getByTestId("url")).toHaveTextContent("ordenar=valor&ordem=desc");

    await userEvent.click(within(header("Valor")).getByRole("button"));
    expect(sortArg()).toEqual({ field: "amount", direction: "asc" });
    expect(header("Valor")).toHaveAttribute("aria-sort", "ascending");
  });

  it("clicar em Data inverte para a mais antiga e de novo volta ao padrão (URL limpa)", async () => {
    renderAt("/transactions");

    await userEvent.click(within(header("Data")).getByRole("button"));
    expect(sortArg()).toEqual({ field: "date", direction: "asc" });
    expect(screen.getByTestId("url")).toHaveTextContent("ordenar=data&ordem=asc");

    await userEvent.click(within(header("Data")).getByRole("button"));
    expect(sortArg()).toEqual({ field: "date", direction: "desc" });
    expect(screen.getByTestId("url")).toHaveTextContent("");
  });

  it("descrição, categoria e conta abrem de A a Z", async () => {
    renderAt("/transactions");

    for (const [label, field] of [["Descrição", "description"], ["Categoria", "category"], ["Conta", "account"]] as const) {
      await userEvent.click(within(header(label)).getByRole("button"));
      expect(sortArg()).toEqual({ field, direction: "asc" });
      expect(header(label)).toHaveAttribute("aria-sort", "ascending");
    }
  });

  it("abre já ordenada pelo que vem na URL", () => {
    renderAt("/transactions?ordenar=valor&ordem=asc");

    expect(sortArg()).toEqual({ field: "amount", direction: "asc" });
    expect(header("Valor")).toHaveAttribute("aria-sort", "ascending");
  });

  it("ordenar volta para a página 1", async () => {
    renderAt("/transactions");

    await userEvent.click(within(header("Valor")).getByRole("button"));

    expect(lastOf(vi.mocked(useTransactions).mock.calls)?.[2]).toBe(1);
  });

  it("a ordenação sobrevive a mudar filtro, mês e 'Limpar filtros'", async () => {
    renderAt("/transactions?ordenar=valor&ordem=asc&busca=uber");

    fireEvent.change(screen.getByPlaceholderText("Buscar transações..."), { target: { value: "padaria" } });
    expect(screen.getByTestId("url")).toHaveTextContent("ordenar=valor&ordem=asc");

    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(screen.getByTestId("url")).toHaveTextContent("ordenar=valor&ordem=asc");

    await userEvent.click(screen.getByRole("button", { name: /limpar filtros/i }));
    expect(screen.getByTestId("url")).toHaveTextContent("ordenar=valor&ordem=asc");
    expect(sortArg()).toEqual({ field: "amount", direction: "asc" });
  });

  it("chegando de outra tela num mês passado, a URL ganha o mês sem perder a ordenação", () => {
    function SeedMarch({ children }: { children: ReactNode }) {
      const { setPeriod } = usePeriod();
      const [ready, setReady] = useState(false);
      useEffect(() => { setPeriod({ month: 3, year: 2026 }); setReady(true); }, [setPeriod]);
      return ready ? <>{children}</> : null;
    }
    render(
      <PeriodProvider>
        <MemoryRouter initialEntries={["/transactions?ordenar=valor&ordem=asc"]}>
          <Probe />
          <SeedMarch><Transactions /></SeedMarch>
        </MemoryRouter>
      </PeriodProvider>,
    );

    expect(screen.getByTestId("url")).toHaveTextContent("mes=2026-03");
    expect(screen.getByTestId("url")).toHaveTextContent("ordenar=valor&ordem=asc");
  });

  describe("no celular (sem cabeçalho de tabela)", () => {
    beforeEach(() => { vi.mocked(useIsMobile).mockReturnValue(true); });
    afterEach(() => { vi.mocked(useIsMobile).mockReturnValue(false); });

    it("oferece 'Ordenar por' com campo e direção juntos", async () => {
      renderAt("/transactions");

      const select = screen.getByRole("combobox", { name: "Ordenar por" });
      expect(select).toHaveTextContent("Data (mais recente)");
      await userEvent.click(select);
      await userEvent.click(await screen.findByRole("option", { name: "Valor (menor)" }));

      expect(sortArg()).toEqual({ field: "amount", direction: "asc" });
      expect(screen.getByTestId("url")).toHaveTextContent("ordenar=valor&ordem=asc");
      expect(screen.getByRole("combobox", { name: "Ordenar por" })).toHaveTextContent("Valor (menor)");
    });

    it("não mostra o seletor no computador", () => {
      vi.mocked(useIsMobile).mockReturnValue(false);
      renderAt("/transactions");

      expect(screen.queryByRole("combobox", { name: "Ordenar por" })).not.toBeInTheDocument();
    });
  });
});

describe("Transactions page — falha ao carregar", () => {
  // Antes: "Nenhuma transação encontrada" — a mesma tela de quem não tem transação nenhuma.
  it("mostra o erro com 'Tentar de novo' em vez de 'Nenhuma transação encontrada'", () => {
    const refetch = vi.fn();
    vi.mocked(useTransactions).mockReturnValue(({ data: undefined, isLoading: false, isError: true, error: new Error("boom"), refetch } as any));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar as transações/i);
    expect(screen.queryByText("Nenhuma transação encontrada")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("no celular também", () => {
    const refetch = vi.fn();
    vi.mocked(useIsMobile).mockReturnValue(true);
    vi.mocked(useTransactions).mockReturnValue(({ data: undefined, isLoading: false, isError: true, error: new Error("boom"), refetch } as any));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar as transações/i);
  });
});

describe("Transactions page — cores dos valores", () => {
  const summaryOf = (totalIncome: number, totalExpenses: number) =>
    q({ totalIncome, totalExpenses, balance: totalIncome - totalExpenses, categoryBreakdown: [] });
  const valueOf = (label: string) => screen.getByText(label).nextElementSibling as HTMLElement;

  it("saldo positivo fica verde; recebido sempre verde e gasto sempre vermelho", () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(summaryOf(1000, 300));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(valueOf("Saldo do período").className).toContain("text-positive");
    expect(valueOf("Total Recebido").className).toContain("text-positive");
    expect(valueOf("Total Gasto").className).toContain("text-negative");
  });

  it("saldo negativo fica vermelho", () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(summaryOf(100, 400));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(valueOf("Saldo do período").className).toContain("text-negative");
  });

  it("saldo zero fica na cor padrão, e recebido/gasto mantêm verde/vermelho mesmo zerados", () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(summaryOf(0, 0));
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    const balance = valueOf("Saldo do período");
    expect(balance.className).toContain("text-foreground");
    expect(balance.className).not.toContain("text-positive");
    expect(balance.className).not.toContain("text-negative");
    expect(valueOf("Total Recebido").className).toContain("text-positive");
    expect(valueOf("Total Gasto").className).toContain("text-negative");
  });

  it("valor negativo (despesa) na lista fica vermelho e receita fica verde", () => {
    vi.mocked(useTransactions).mockReturnValue(
      q({
        data: [
          { id: "e1", description: "Mercado", amount: 50, type: "expense", category: "Alimentação", transactionDate: "2026-11-10", status: "confirmed" },
          { id: "i1", description: "Salário", amount: 900, type: "income", category: "Renda", transactionDate: "2026-11-11", status: "confirmed" },
        ],
        meta: { page: 1, limit: 20, total: 2 },
      }),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByText(/^−/).className).toContain("text-negative");
    expect(screen.getByText(/^\+/).className).toContain("text-positive");
  });

  it("gráfico por categoria exibe legenda de Entradas e Saídas e inclui receitas no fallback sem summary", () => {
    vi.mocked(useTransactionsSummary).mockReturnValue(q(undefined));
    vi.mocked(useTransactions).mockReturnValue(
      q({
        data: [
          { id: "e1", description: "Mercado", amount: 150, type: "expense", category: "Alimentação", transactionDate: "2026-11-10", status: "confirmed" },
          { id: "i1", description: "Salário", amount: 5000, type: "income", category: "Receitas", transactionDate: "2026-11-11", status: "confirmed" },
        ],
        meta: { page: 1, limit: 20, total: 2 },
      }),
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByText("Receitas e gastos por categoria")).toBeInTheDocument();
    expect(screen.getByText("Entradas")).toBeInTheDocument();
    expect(screen.getByText("Saídas")).toBeInTheDocument();
    expect(screen.queryByText("Sem movimentações no período")).toBeNull();
  });
});

describe("Transactions page — fora dos totais", () => {
  const lastList = (index: number) => lastOf(vi.mocked(useTransactions).mock.calls)?.[index];
  const lastSummary = (index: number) => lastOf(vi.mocked(useTransactionsSummary).mock.calls)?.[index];

  it("mostra as fora dos totais por padrão e alterna o filtro nas consultas", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(lastList(14)).toBe(true);
    expect(lastSummary(11)).toBe(true);
    const toggle = screen.getByRole("button", { name: "Fora dos totais" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(toggle);

    expect(lastList(14)).toBe(false);
    expect(lastSummary(11)).toBe(false);
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(toggle);

    expect(lastList(14)).toBe(true);
    expect(lastSummary(11)).toBe(true);
  });
});

describe("Transactions page — data da compra no cartão", () => {
  // Parcela cobrada em novembro de uma compra feita em fevereiro.
  const parcel = {
    ...mockTransactions[0], id: "c1", description: "Compra no cartão", accountType: "credit_card",
    transactionDate: "2026-11-23", purchaseDate: "2026-02-27", billingMonth: "2026-12-01", invoiceDueDate: "2026-12-03",
  };
  const list = (...data: unknown[]) =>
    vi.mocked(useTransactions).mockReturnValue(q({ data, meta: { page: 1, limit: 20, total: data.length } }));

  afterEach(() => vi.mocked(useIsMobile).mockReturnValue(false));

  it.each([["na tabela", false], ["no cartão do celular", true]])(
    "%s, a linha mostra só o dia em que a compra foi feita",
    (_where, mobile) => {
      vi.mocked(useIsMobile).mockReturnValue(mobile);
      list(parcel);
      render(<MemoryRouter><Transactions /></MemoryRouter>);

      expect(screen.getByText("27/02/2026")).toBeInTheDocument();
      expect(screen.queryByText("23/11/2026")).not.toBeInTheDocument();
      expect(screen.queryByText(/^Fatura /)).not.toBeInTheDocument();
      expect(screen.queryByText(/vence em/)).not.toBeInTheDocument();
    },
  );

  it("os detalhes mostram a data da transação e a de efetivação", async () => {
    list(parcel);
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    await userEvent.click(screen.getByText("Compra no cartão"));

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByLabelText("Data da transação")).toHaveValue("27/02/2026");
    expect(dialog.getByLabelText("Data de efetivação")).toHaveValue("03/12/2026");
    expect(dialog.getByLabelText("Data de efetivação")).toBeDisabled();
  });

  it("fora do cartão os detalhes seguem com um campo de data só", async () => {
    list({ ...parcel, accountType: "checking", purchaseDate: null, billingMonth: null, invoiceDueDate: null });
    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByText("23/11/2026")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Compra no cartão"));

    expect(screen.queryByText("Data de efetivação")).not.toBeInTheDocument();
  });
});

describe("Transactions page — mês da fatura ajustado à mão", () => {
  const purchase = {
    ...mockTransactions[0], id: "c1", description: "Compra no cartão", accountType: "credit_card", accountId: "card-1",
    categoryId: "cat-a", subCategoryId: "sub-a",
    transactionDate: "2026-11-28", billingMonth: "2026-12-01T00:00:00.000Z", invoiceDueDate: "2026-12-05",
  };

  async function open(tx: Record<string, unknown>) {
    const update = m();
    update.mutateAsync.mockResolvedValue({});
    vi.mocked(useUpdateTransaction).mockReturnValue(update);
    vi.mocked(useTransactions).mockReturnValue(q({ data: [tx], meta: { page: 1, limit: 20, total: 1 } }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByText("Compra no cartão"));
    const dialog = within(screen.getByRole("dialog"));
    const save = async () => {
      await userEvent.click(dialog.getByRole("button", { name: /salvar/i }));
      await vi.waitFor(() => expect(update.mutateAsync).toHaveBeenCalled());
      return update.mutateAsync.mock.calls[0][0];
    };
    const choose = async (name: string | RegExp) => {
      await userEvent.click(dialog.getByRole("combobox", { name: "Mês da fatura" }));
      await userEvent.click(await screen.findByRole("option", { name }));
    };
    return { dialog, save, choose };
  }

  it("mostra o mês automático e, sem mexer, não envia o mês", async () => {
    const { dialog, save } = await open(purchase);

    expect(dialog.getByRole("combobox", { name: "Mês da fatura" })).toHaveTextContent("Automático (dezembro/2026)");
    const sent = await save();
    expect(sent).not.toHaveProperty("billingMonth");
    // As contas ainda não carregaram: a conta da transação não pode ser apagada ao salvar.
    expect(sent).toMatchObject({ accountId: "card-1" });
  });

  it("escolher outro mês envia o mês", async () => {
    const { save, choose } = await open(purchase);

    await choose("novembro/2026");

    expect(await save()).toMatchObject({ billingMonth: "2026-11" });
  });

  it("a data de efetivação acompanha o mês escolhido", async () => {
    vi.mocked(useOwnAccounts).mockReturnValue(q([{ id: "card-1", name: "Cartão", type: "credit_card", closingDay: 25, dueDay: 5 }]));
    const { dialog, choose } = await open(purchase);

    await choose("novembro/2026");

    expect(dialog.getByLabelText("Data de efetivação")).toHaveValue("05/11/2026");
    vi.mocked(useOwnAccounts).mockReturnValue(q([]));
  });

  it("em conta conectada o campo segue editável", async () => {
    const { dialog, save, choose } = await open({ ...purchase, source: "open_finance" });

    expect(dialog.getByRole("combobox", { name: "Mês da fatura" })).toBeEnabled();
    await choose("janeiro/2027");

    expect(await save()).toMatchObject({ billingMonth: "2027-01" });
  });

  it("com o mês ajustado, mostra o mês escolhido e permite voltar ao automático", async () => {
    const { dialog, save, choose } = await open({ ...purchase, billingMonthLockedAt: "2026-12-10T00:00:00.000Z" });

    expect(dialog.getByRole("combobox", { name: "Mês da fatura" })).toHaveTextContent("dezembro/2026");
    expect(dialog.getByRole("combobox", { name: "Mês da fatura" })).not.toHaveTextContent("Automático");
    await choose("Automático");

    expect(await save()).toMatchObject({ billingMonth: null });
  });

  it("fora do cartão não há o campo", async () => {
    const { dialog } = await open({ ...purchase, accountType: "checking", billingMonth: null, invoiceDueDate: null });

    expect(dialog.queryByRole("combobox", { name: "Mês da fatura" })).not.toBeInTheDocument();
  });
});
