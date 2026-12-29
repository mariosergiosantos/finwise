import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import ImportInbox from "@/pages/ImportInbox";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";

function renderImportInbox() {
  return render(
    <MemoryRouter>
      <ImportInbox />
    </MemoryRouter>
  );
}
import {
  useBulkCreateTransactions,
  useDeleteImportedFile,
  useImportedFiles,
  needsReview,
} from "@/hooks/useTransactions";
import { useInvoiceUpload } from "@/hooks/useInvoiceUpload";
import { useApplyReconciliation, useReconciliationPreview } from "@/hooks/useReconciliation";
import { useOwnAccounts } from "@/hooks/useAccounts";
import { useConsents, useUpdateConsents } from "@/hooks/usePrivacy";
import { useCheckImportDuplicates } from "@/hooks/useImportDuplicates";
import { toast } from "sonner";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  }),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({
    children,
    title,
    subtitle,
  }: {
    children: React.ReactNode;
    title: string;
    subtitle?: string;
  }) => (
    <div data-testid="layout">
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </div>
  ),
}));

vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/useInvoiceUpload");
vi.mock("@/hooks/useReconciliation");
vi.mock("@/hooks/usePrivacy");
vi.mock("@/hooks/useImportDuplicates");
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
const flatCategories = vi.hoisted(() => ({ data: [] as unknown[] }));
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: flatCategories.data, isLoading: false }),
}));
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useOwnAccounts: vi.fn() };
});

const { needsReview: realNeedsReview } = await vi.importActual<typeof import("@/hooks/useTransactions")>("@/hooks/useTransactions");

const q = (data: unknown, isLoading = false) =>
  ({ data, isLoading, isError: false, error: null } as any);

describe("ImportInbox page — smoke tests", () => {
  const bulkMutateAsync = vi.fn();
  const deleteMutate = vi.fn();
  const deleteMutateAsync = vi.fn();
  const resetUpload = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({ user: null } as any);
    vi.mocked(useBulkCreateTransactions).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: bulkMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(needsReview).mockImplementation(realNeedsReview);
    vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: true } } as never);
    vi.mocked(useUpdateConsents).mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
    vi.mocked(useCheckImportDuplicates).mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ duplicates: [] }), isPending: false } as never);
    vi.mocked(useImportedFiles).mockReturnValue(q([]));
    flatCategories.data = [];
    deleteMutateAsync.mockResolvedValue(undefined);
    vi.mocked(useDeleteImportedFile).mockReturnValue({
      mutate: deleteMutate,
      mutateAsync: deleteMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useInvoiceUpload).mockReturnValue({
      upload: vi.fn(),
      isUploading: false,
      parsedTransactions: [],
      fileName: null,
      error: null,
      reset: resetUpload,
    });
    vi.mocked(useReconciliationPreview).mockReturnValue({ mutate: vi.fn(), reset: vi.fn(), data: undefined, error: null, isPending: false } as any);
    vi.mocked(useApplyReconciliation).mockReturnValue({ mutate: vi.fn(), reset: vi.fn(), data: undefined, error: null, isPending: false } as any);
    vi.mocked(useOwnAccounts).mockReturnValue(q([
      { id: "acc-1", userId: "u1", name: "Nubank", type: "checking", institutionName: null, color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "" },
    ]));
  });

  it("alterna para \"Conciliar\" e volta para \"Importar\" sem perder a tela de importação", async () => {
    renderImportInbox();
    expect(screen.queryByRole("combobox", { name: "Mês de vencimento" })).toBeNull();

    await userEvent.click(screen.getByRole("tab", { name: "Conciliar" }));
    expect(screen.getByRole("combobox", { name: "Mês de vencimento" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Selecionar arquivo de fatura")).toBeNull();

    await userEvent.click(screen.getByRole("tab", { name: "Importar" }));
    expect(screen.getByLabelText("Selecionar arquivo de fatura")).toBeInTheDocument();
  });

  it("não deixa escolher conta conectada ao banco para importar por arquivo (TX-06) e leva para \"Conciliar\"", async () => {
    vi.mocked(useOwnAccounts).mockReturnValue(q([
      { id: "card-1", userId: "u1", name: "Cartão Itaú", type: "credit_card", source: "open_finance", institutionName: null, color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "" },
      { id: "acc-2", userId: "u1", name: "Carteira", type: "cash", source: "manual", institutionName: null, color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "" },
    ]));
    renderImportInbox();

    expect(screen.getByText(/Contas sincronizadas com o banco não aceitam importação por arquivo/)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("combobox")[0]);
    const connectedOption = await screen.findByRole("option", { name: /Cartão Itaú.*sincronizada com o banco/ });
    expect(connectedOption).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("option", { name: /Carteira/ })).not.toHaveAttribute("aria-disabled", "true");

    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Conciliar" }));
    expect(screen.getByRole("combobox", { name: "Mês de vencimento" })).toBeInTheDocument();
  });

  it("sem conta conectada, não mostra o aviso de importação", () => {
    renderImportInbox();
    expect(screen.queryByText(/não aceitam importação por arquivo/)).toBeNull();
  });


  it("renders the initial upload state and empty history", () => {
    renderImportInbox();

    expect(screen.getByTestId("layout")).toBeInTheDocument();
    expect(screen.getByLabelText("Selecionar arquivo de fatura")).toBeDisabled();
    expect(screen.getByText(/Nenhuma importa/i)).toBeInTheDocument();
  });

  it("renders history rows when imported files exist", () => {
    vi.mocked(useImportedFiles).mockReturnValue(
      q([
        {
          id: "file-1",
          fileName: "fatura-maio.pdf",
          referenceMonth: 5,
          referenceYear: 2026,
          bank: "Nubank",
          transactionsCount: 12,
          totalAmount: 450.9,
          createdAt: "2026-05-10T10:00:00.000Z",
        },
      ]),
    );

    renderImportInbox();

    expect(screen.getByText("fatura-maio.pdf")).toBeInTheDocument();
    expect(screen.getByText("Nubank")).toBeInTheDocument();
    expect(screen.getByText("12 itens")).toBeInTheDocument();
  });

  it("renders the processing state", () => {
    vi.mocked(useInvoiceUpload).mockReturnValue({
      upload: vi.fn(),
      isUploading: true,
      parsedTransactions: [],
      fileName: "fatura.pdf",
      error: null,
      reset: resetUpload,
    });

    renderImportInbox();

    expect(screen.getByText(/Processando "fatura.pdf"/i)).toBeInTheDocument();
    expect(screen.getByText(/A IA est/)).toBeInTheDocument();
  });

  it("renders the error state and resets when requested", () => {
    vi.mocked(useInvoiceUpload).mockReturnValue({
      upload: vi.fn(),
      isUploading: false,
      parsedTransactions: [],
      fileName: null,
      error: "Falha ao processar arquivo",
      reset: resetUpload,
    });

    renderImportInbox();

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));

    expect(screen.getByText(/Erro ao processar arquivo/i)).toBeInTheDocument();
    expect(resetUpload).toHaveBeenCalled();
  });

  it("reviews parsed transactions and saves them with the selected account", async () => {
    const user = userEvent.setup();
    bulkMutateAsync.mockResolvedValue({ created: 2 });

    // Fluxo real: a conta é escolhida ANTES da fatura ser processada.
    vi.mocked(useInvoiceUpload).mockReturnValue({
      upload: vi.fn(),
      isUploading: false,
      parsedTransactions: [],
      fileName: null,
      error: null,
      reset: resetUpload,
    });

    const { rerender } = renderImportInbox();

    const accountTrigger = screen.getByText("Selecione a conta").closest("button");
    expect(accountTrigger).not.toBeNull();
    await user.click(accountTrigger as HTMLButtonElement);
    await user.click(await screen.findByText("Nubank | Conta corrente"));

    // Upload processado: passamos a ter transações extraídas para revisão.
    vi.mocked(useInvoiceUpload).mockReturnValue({
      upload: vi.fn(),
      isUploading: false,
      parsedTransactions: [
        {
          description: "Supermercado",
          amount: 120.5,
          date: "2026-05-02",
          type: "expense",
          categoryId: "a1000000-0000-4000-8000-000000000001",
          subCategoryId: "b1000000-0000-4000-8000-000000000002",
          category: "Alimentacao",
          subCategory: "Supermercado",
          confidence: 0.82,
          status: "review",
        },
        {
          description: "Estorno app",
          amount: 20,
          date: "2026-05-03",
          type: "income",
          categoryId: "a1000000-0000-4000-8000-000000000010",
          subCategoryId: "b1000000-0000-4000-8000-000000000047",
          category: "Outros",
          subCategory: "Outros/Não Classificado",
          confidence: 0.74,
          status: "review",
        },
      ],
      fileName: "fatura-maio.csv",
      error: null,
      reset: resetUpload,
    });
    rerender(
      <MemoryRouter>
        <ImportInbox />
      </MemoryRouter>,
    );

    // Revisão mostra a quantidade e o total da fatura (despesa 120,50 menos estorno 20,00).
    expect(await screen.findByText(/2 transações identificadas · total .*100,50/)).toBeInTheDocument();

    const saveButton = await screen.findByRole("button", { name: /Salvar 2/i });
    fireEvent.click(saveButton);

    await waitFor(() => expect(bulkMutateAsync).toHaveBeenCalled());

    // Uma chamada só: o servidor cria o registro do arquivo e as transações juntos (tudo ou nada).
    expect(bulkMutateAsync).toHaveBeenCalledTimes(1);
    expect(bulkMutateAsync.mock.calls[0][0]).not.toHaveProperty("importedFileId");
    expect(bulkMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        importedFile: expect.objectContaining({
          fileName: "fatura-maio.csv",
          fileType: "csv",
          totalAmount: 100.5,
          bank: "Nubank",
        }),
        transactions: expect.arrayContaining([
          expect.objectContaining({
            description: "Supermercado",
            accountId: "acc-1",
            status: "confirmed",
          }),
        ]),
      }),
    );
    expect(toast.success).toHaveBeenCalled();
    expect(document.getElementById("btn-import-another")).not.toBeNull();
  });

  it("saves transactions without accountId when no account was selected", async () => {
    bulkMutateAsync.mockResolvedValue({ created: 1 });
    vi.mocked(useInvoiceUpload).mockReturnValue({
      upload: vi.fn(),
      isUploading: false,
      parsedTransactions: [
        {
          description: "Assinatura",
          amount: 39.9,
          date: "2026-05-04",
          type: "expense",
          categoryId: "a1000000-0000-4000-8000-000000000001",
          subCategoryId: "b1000000-0000-4000-8000-000000000002",
          category: "Alimentacao",
          subCategory: "Supermercado",
          confidence: 0.5,
          status: "review",
        },
      ],
      fileName: "fatura-junho.csv",
      error: null,
      reset: resetUpload,
    });

    renderImportInbox();

    const saveButton = await screen.findByRole("button", { name: /Salvar 1/i });
    fireEvent.click(saveButton);

    await waitFor(() => expect(bulkMutateAsync).toHaveBeenCalled());

    expect(bulkMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        transactions: expect.arrayContaining([
          expect.objectContaining({ description: "Assinatura", accountId: undefined }),
        ]),
      }),
    );
  });
  describe("plano Gratuito: importa CSV, sem IA", () => {
    const freeUser = { id: "u1", email: "f@t.com", currentPlan: { features: [{ featureKey: "transactions_per_month", limit: 50 }] } };

    beforeEach(() => {
      vi.mocked(useAuth).mockReturnValue({ user: freeUser } as any);
    });

    it("não bloqueia a página: mostra o fluxo de upload, só para CSV", () => {
      renderImportInbox();

      const input = screen.getByLabelText("Selecionar arquivo de fatura");
      expect(input).toHaveAttribute("accept", ".csv");
      expect(screen.queryByText("Importação disponível nos planos pagos")).not.toBeInTheDocument();
    });

    it("explica que é CSV sem IA e que o PDF está nos planos pagos", () => {
      renderImportInbox();

      const note = screen.getByRole("note", { name: /importação no plano gratuito/i });
      expect(note).toHaveTextContent(/CSV/);
      expect(note).toHaveTextContent(/sem IA/i);
      expect(within(note).getByRole("link", { name: /ver planos/i })).toHaveAttribute("href", "/settings?tab=plan");
    });

    it("não pede consentimento de IA nem mostra a aba Conciliar", () => {
      vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: false } } as never);
      renderImportInbox();

      expect(screen.queryByRole("region", { name: /consentimento de ia/i })).toBeNull();
      expect(screen.queryByRole("tab", { name: "Conciliar" })).toBeNull();
    });

    it("recusa PDF com a orientação do plano", async () => {
      renderImportInbox();
      const input = screen.getByLabelText("Selecionar arquivo de fatura") as HTMLInputElement;
      // A conta e obrigatoria para habilitar o upload; o teste foca no filtro de tipo.
      Object.defineProperty(input, "disabled", { value: false });

      fireEvent.change(input, { target: { files: [new File(["x"], "fatura.pdf", { type: "application/pdf" })] } });

      expect(toast.error).toHaveBeenCalledWith("PDF está nos planos pagos", expect.objectContaining({ description: expect.stringMatching(/CSV/) }));
    });
  });

  it("envia a conta escolhida junto com o arquivo (o sinal do extrato depende do tipo da conta)", async () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useInvoiceUpload).mockReturnValue({
      upload, isUploading: false, parsedTransactions: [], fileName: null, error: null, reset: resetUpload,
    });
    renderImportInbox();

    await userEvent.click(screen.getAllByRole("combobox")[0]);
    await userEvent.click(await screen.findByRole("option", { name: /Nubank/ }));
    const file = new File(["x"], "extrato.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("Selecionar arquivo de fatura"), { target: { files: [file] } });

    const now = new Date();
    await waitFor(() => expect(upload).toHaveBeenCalledWith(file, {
      accountId: "acc-1", referenceMonth: now.getMonth() + 1, referenceYear: now.getFullYear(),
    }));
  });

  it("no plano com importação mostra o fluxo normal", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "p@t.com", currentPlan: { features: [{ featureKey: "invoice_parsing", limit: null }, { featureKey: "ai_categorization", limit: null }] } },
    } as any);
    renderImportInbox();

    expect(screen.getByLabelText("Selecionar arquivo de fatura")).toHaveAttribute("accept", ".pdf,.csv,.txt");
    expect(screen.queryByRole("note", { name: /importação no plano gratuito/i })).toBeNull();
  });

  it("pede o mês como o do vencimento da fatura", () => {
    renderImportInbox();

    expect(screen.getAllByText("Mês de vencimento")).toHaveLength(2); // seletor e histórico
    expect(screen.queryByText(/Mês (de )?Referência/)).not.toBeInTheDocument();
  });

  it("oferece o ano corrente e os dois anteriores como ano de referência", async () => {
    renderImportInbox();
    const year = new Date().getFullYear();

    const yearTrigger = screen.getAllByRole("combobox").find((el) => el.textContent?.includes(String(year)));
    expect(yearTrigger).toBeDefined();
    await userEvent.click(yearTrigger!);

    expect(await screen.findByRole("option", { name: String(year - 2) })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: String(year - 1) })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: String(year + 1) })).not.toBeInTheDocument();
  });

  describe("origem da categoria e revisão", () => {
    const base = {
      date: "2026-05-04",
      type: "expense" as const,
      categoryId: "a1000000-0000-4000-8000-000000000001",
      subCategoryId: "b1000000-0000-4000-8000-000000000002",
      category: "Alimentacao",
      subCategory: "Supermercado",
      status: "review" as const,
    };
    const confident = { ...base, description: "Mercado Certo", amount: 10, confidence: 0.95, categorySource: "ai" as const };
    const doubtful = { ...base, description: "Loja Duvidosa", amount: 20, confidence: 0.3, categorySource: "ai" as const };
    const learned = { ...base, description: "Padaria da Esquina", amount: 5, confidence: 1, categorySource: "rule" as const };

    function withParsed(parsedTransactions: any[]) {
      vi.mocked(useInvoiceUpload).mockReturnValue({
        upload: vi.fn(), isUploading: false, parsedTransactions, fileName: "f.csv", error: null, reset: resetUpload,
      });
    }

    it("mostra as sugestões duvidosas da IA primeiro, marcadas como Revisar", () => {
      withParsed([confident, doubtful]);
      renderImportInbox();

      const names = screen.getAllByLabelText(/Descrição da linha/).map((el) => (el as HTMLInputElement).value);
      expect(names).toEqual(["Loja Duvidosa", "Mercado Certo"]);
      expect(screen.getAllByText("Revisar")).toHaveLength(1);
      expect(screen.getByText("IA 30%")).toBeInTheDocument();
      expect(screen.getByText("IA 95%")).toBeInTheDocument();
    });

    it("regra do usuário aparece como tal, sem selo de IA nem de revisão", () => {
      withParsed([learned]);
      renderImportInbox();

      expect(screen.getByText("Você já categorizou assim")).toBeInTheDocument();
      expect(screen.queryByText(/^IA /)).toBeNull();
      expect(screen.queryByText("Revisar")).toBeNull();
    });

    it("sem origem (nada categorizou) não mostra selo", () => {
      withParsed([{ ...confident, categorySource: null, confidence: 0 }]);
      renderImportInbox();

      expect(screen.queryByText(/^IA /)).toBeNull();
      expect(screen.queryByText("Você já categorizou assim")).toBeNull();
    });

    it("ao salvar devolve a sugestão (id, origem e confiança) para o backend decidir se é correção", async () => {
      bulkMutateAsync.mockResolvedValue({ count: 2 });
      withParsed([doubtful, learned]);
      renderImportInbox();

      fireEvent.click(await screen.findByRole("button", { name: /Salvar 2/i }));
      await waitFor(() => expect(bulkMutateAsync).toHaveBeenCalled());

      const sent = bulkMutateAsync.mock.calls[0][0].transactions;
      expect(sent).toEqual(expect.arrayContaining([
        expect.objectContaining({
          description: "Loja Duvidosa",
          suggestedCategoryId: base.categoryId,
          suggestedSubCategoryId: base.subCategoryId,
          categorySource: "ai",
          categoryConfidence: 0.3,
        }),
        expect.objectContaining({ description: "Padaria da Esquina", categorySource: "rule", categoryConfidence: 1 }),
      ]));
    });

    it("um 402 do lote vira aviso de limite em português, com o que ainda resta", async () => {
      bulkMutateAsync.mockRejectedValue(
        new ApiError("Esta operacao adicionaria 1 transacoes", 402, {
          featureKey: "transactions_per_month",
          current: 50,
          limit: 50,
          remaining: 0,
        }),
      );
      withParsed([confident]);
      renderImportInbox();

      fireEvent.click(await screen.findByRole("button", { name: /Salvar 1/i }));

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Limite do plano atingido", {
        description: "Seu plano permite 50 transações neste mês e restam 0. Importe menos itens ou faça upgrade para continuar.",
      }));
    });

    describe("linhas de pagamento, contagem e desfazer", () => {
      const payment = { ...base, description: "Pagamento de fatura", amount: 300, confidence: 0.9, categorySource: "ai" as const };

      // Antes: toda linha com "pagamento" na descrição sumia sem aviso (em extrato isso apaga boleto e PIX).
      it("avisa quantas linhas de pagamento ficam de fora e salva sem elas", async () => {
        bulkMutateAsync.mockResolvedValue({ count: 1 });
        withParsed([confident, payment]);
        renderImportInbox();

        expect(await screen.findByRole("note", { name: /linhas de pagamento/i })).toHaveTextContent(/1 linha de pagamento fica de fora/i);
        fireEvent.click(screen.getByRole("button", { name: /Salvar 1/i }));
        await waitFor(() => expect(bulkMutateAsync).toHaveBeenCalled());

        expect(bulkMutateAsync.mock.calls[0][0].transactions.map((t: any) => t.description)).toEqual(["Mercado Certo"]);
      });

      it("deixa incluir as linhas de pagamento", async () => {
        bulkMutateAsync.mockResolvedValue({ count: 2 });
        withParsed([confident, payment]);
        renderImportInbox();

        fireEvent.click(await screen.findByRole("switch", { name: /importar também as linhas de pagamento/i }));
        fireEvent.click(screen.getByRole("button", { name: /Salvar 2/i }));
        await waitFor(() => expect(bulkMutateAsync).toHaveBeenCalled());

        expect(bulkMutateAsync.mock.calls[0][0].transactions).toHaveLength(2);
      });

      it("não mostra aviso quando não há linha de pagamento", async () => {
        withParsed([confident]);
        renderImportInbox();

        await screen.findByRole("button", { name: /Salvar 1/i });
        expect(screen.queryByRole("note", { name: /linhas de pagamento/i })).toBeNull();
      });

      // Antes dizia "2 transações salvas" (o total revisado), mesmo tendo salvo 1.
      it("a tela de sucesso conta as transações que de fato foram salvas", async () => {
        bulkMutateAsync.mockResolvedValue({ count: 1 });
        withParsed([confident, payment]);
        renderImportInbox();

        fireEvent.click(await screen.findByRole("button", { name: /Salvar 1/i }));

        expect(await screen.findByText(/1 transação salva/)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /ver transações/i })).toHaveAttribute("href", "/transactions");
      });

      // Antes o histórico mostrava "Concluído, N itens" para um arquivo cujo lote falhou; agora o
      // servidor grava arquivo e transações juntos, então não há registro a desfazer pelo front.
      it("se o lote falha, só avisa o erro: não há registro de arquivo a desfazer", async () => {
        bulkMutateAsync.mockRejectedValue(new Error("falhou"));
        withParsed([confident]);
        renderImportInbox();

        fireEvent.click(await screen.findByRole("button", { name: /Salvar 1/i }));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Erro ao salvar transações", { description: "falhou" }));
        expect(deleteMutateAsync).not.toHaveBeenCalled();
      });
    });

    describe("trocar a categoria de uma linha", () => {
      beforeEach(() => {
        flatCategories.data = [
          { id: "c-alim", name: "Alimentacao", parentId: null },
          { id: "s-super", name: "Supermercado", parentId: "c-alim" },
          { id: "c-trans", name: "Transporte", parentId: null },
          { id: "s-taxi", name: "Taxi", parentId: "c-trans" },
        ];
      });

      const chooseCategory = async (name: string) => {
        const trigger = screen.getAllByRole("combobox").find((el) => /Alimentacao/.test(el.textContent ?? ""))!;
        fireEvent.click(trigger);
        fireEvent.click(await screen.findByRole("option", { name }));
      };

      // Antes: ao trocar a categoria a subcategoria era limpa, mas o salvar voltava a usar a da IA,
      // que pertence à categoria antiga: a linha era gravada em Transporte > Supermercado.
      it("não grava a subcategoria antiga da IA numa categoria nova: pede para escolher", async () => {
        withParsed([confident]);
        renderImportInbox();

        await chooseCategory("Transporte");
        fireEvent.click(screen.getByRole("button", { name: /Salvar 1/i }));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Erro ao salvar transações", {
          description: 'Escolha a categoria e a subcategoria de "Mercado Certo".',
        }));
        expect(bulkMutateAsync).not.toHaveBeenCalled();
      });

      it("com a subcategoria nova escolhida, grava a categoria e a subcategoria novas", async () => {
        bulkMutateAsync.mockResolvedValue({ count: 1 });
        withParsed([confident]);
        renderImportInbox();

        await chooseCategory("Transporte");
        const subTrigger = screen.getAllByRole("combobox").find((el) => /Subcategoria/.test(el.textContent ?? ""))!;
        fireEvent.click(subTrigger);
        fireEvent.click(await screen.findByRole("option", { name: "Taxi" }));
        fireEvent.click(screen.getByRole("button", { name: /Salvar 1/i }));

        await waitFor(() => expect(bulkMutateAsync).toHaveBeenCalled());
        expect(bulkMutateAsync.mock.calls[0][0].transactions[0]).toMatchObject({ categoryId: "c-trans", subCategoryId: "s-taxi" });
      });
    });

    it("sem nenhuma conta, leva para cadastrar uma em vez de deixar o seletor vazio", async () => {
      vi.mocked(useOwnAccounts).mockReturnValue(q([]));
      renderImportInbox();

      expect(await screen.findByRole("link", { name: /cadastrar conta/i })).toHaveAttribute("href", "/accounts");
    });

    it("sem origem não envia campos de sugestão", async () => {
      bulkMutateAsync.mockResolvedValue({ count: 1 });
      withParsed([{ ...confident, categorySource: null }]);
      renderImportInbox();

      fireEvent.click(await screen.findByRole("button", { name: /Salvar 1/i }));
      await waitFor(() => expect(bulkMutateAsync).toHaveBeenCalled());

      const [sent] = bulkMutateAsync.mock.calls[0][0].transactions;
      expect(sent).not.toHaveProperty("categorySource");
      expect(sent).not.toHaveProperty("suggestedCategoryId");
    });
  });
});

describe("ImportInbox page — consentimento de IA", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({ user: null } as any);
    vi.mocked(useImportedFiles).mockReturnValue(q([]));
    vi.mocked(useDeleteImportedFile).mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);
    vi.mocked(useBulkCreateTransactions).mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);
    vi.mocked(useInvoiceUpload).mockReturnValue({ upload: vi.fn(), isUploading: false, parsedTransactions: [], fileName: null, error: null, reset: vi.fn() });
    vi.mocked(useReconciliationPreview).mockReturnValue({ mutate: vi.fn(), reset: vi.fn(), data: undefined, error: null, isPending: false } as any);
    vi.mocked(useApplyReconciliation).mockReturnValue({ mutate: vi.fn(), reset: vi.fn(), data: undefined, error: null, isPending: false } as any);
    vi.mocked(useOwnAccounts).mockReturnValue(q([]));
    vi.mocked(needsReview).mockImplementation(realNeedsReview);
    vi.mocked(useUpdateConsents).mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
    vi.mocked(useCheckImportDuplicates).mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ duplicates: [] }), isPending: false } as never);
  });

  it("com a IA desligada, avisa que a importação vai cair em 'Outros' e oferece ativar", () => {
    vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: false } } as never);
    renderImportInbox();

    expect(screen.getByRole("region", { name: /consentimento de ia/i })).toBeInTheDocument();
  });

  it("com a IA ligada, não mostra o aviso", () => {
    vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: true } } as never);
    renderImportInbox();

    expect(screen.queryByRole("region", { name: /consentimento de ia/i })).toBeNull();
  });
});


describe("ImportInbox page — revisão editável e duplicatas", () => {
  const bulk = vi.fn();
  const checkDuplicates = vi.fn();
  const base = {
    date: "2026-11-03", type: "expense" as const,
    categoryId: "a1000000-0000-4000-8000-000000000001", subCategoryId: "b1000000-0000-4000-8000-000000000002",
    category: "Alimentacao", subCategory: "Supermercado", status: "review" as const, confidence: 0.95, categorySource: "ai" as const,
  };
  const rows = [
    { ...base, description: "Padaria Central", amount: 12.5 },
    { ...base, description: "Mercado Bom", amount: 80, date: "2026-11-04" },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    bulk.mockResolvedValue({ count: 2 });
    checkDuplicates.mockResolvedValue({ duplicates: [false, false] });
    vi.mocked(useAuth).mockReturnValue({ user: null } as any);
    vi.mocked(useImportedFiles).mockReturnValue(q([]));
    vi.mocked(useDeleteImportedFile).mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);
    vi.mocked(useBulkCreateTransactions).mockReturnValue({ mutate: vi.fn(), mutateAsync: bulk, isPending: false } as any);
    vi.mocked(useInvoiceUpload).mockReturnValue({ upload: vi.fn(), isUploading: false, parsedTransactions: rows, fileName: "f.csv", error: null, reset: vi.fn() });
    vi.mocked(useReconciliationPreview).mockReturnValue({ mutate: vi.fn(), reset: vi.fn(), data: undefined, error: null, isPending: false } as any);
    vi.mocked(useApplyReconciliation).mockReturnValue({ mutate: vi.fn(), reset: vi.fn(), data: undefined, error: null, isPending: false } as any);
    vi.mocked(useOwnAccounts).mockReturnValue(q([]));
    vi.mocked(needsReview).mockImplementation(realNeedsReview);
    vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: true } } as never);
    vi.mocked(useUpdateConsents).mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
    vi.mocked(useCheckImportDuplicates).mockReturnValue({ mutateAsync: checkDuplicates, isPending: false } as never);
    flatCategories.data = [];
  });

  const save = async (count: number) => {
    fireEvent.click(await screen.findByRole("button", { name: new RegExp("Salvar " + count) }));
    await waitFor(() => expect(bulk).toHaveBeenCalled());
    return bulk.mock.calls[0][0].transactions as Array<Record<string, unknown>>;
  };

  describe("editar as linhas antes de salvar", () => {
    // Antes só dava para trocar a categoria: um valor ou uma descrição lidos errados da fatura iam para o banco como vieram.
    it("corrige a descrição", async () => {
      renderImportInbox();

      fireEvent.change(await screen.findByLabelText("Descrição da linha 1"), { target: { value: "Padaria do Zé" } });

      expect((await save(2))[0]).toMatchObject({ description: "Padaria do Zé" });
    });

    it("corrige o valor, aceitando o formato brasileiro", async () => {
      renderImportInbox();

      fireEvent.change(await screen.findByLabelText("Valor da linha 2"), { target: { value: "1.250,50" } });

      expect((await save(2))[1]).toMatchObject({ amount: 1250.5 });
    });

    it("corrige a data", async () => {
      renderImportInbox();

      fireEvent.change(await screen.findByLabelText("Data da linha 1"), { target: { value: "05/11/2026" } });

      expect((await save(2))[0]).toMatchObject({ transactionDate: "2026-11-05" });
    });

    it("troca o tipo (despesa vira receita) e o total da fatura acompanha", async () => {
      renderImportInbox();

      fireEvent.click(await screen.findByRole("button", { name: "Tipo da linha 1: Despesa" }));

      expect(screen.getByRole("button", { name: "Tipo da linha 1: Receita" })).toBeInTheDocument();
      // 80,00 de despesa menos 12,50 de crédito
      expect(screen.getByText(/total .*67,50/)).toBeInTheDocument();
      expect((await save(2))[0]).toMatchObject({ type: "income" });
    });

    it("não salva com um valor que não é número e diz em qual linha", async () => {
      renderImportInbox();
      fireEvent.change(await screen.findByLabelText("Valor da linha 2"), { target: { value: "abc" } });

      fireEvent.click(screen.getByRole("button", { name: /Salvar 2/ }));

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Erro ao salvar transações", { description: 'Valor inválido na linha "Mercado Bom".' }));
      expect(bulk).not.toHaveBeenCalled();
    });

    it("remove uma linha: ela não é salva e o contador acompanha", async () => {
      renderImportInbox();

      fireEvent.click(await screen.findByRole("button", { name: "Remover linha 1" }));

      expect(screen.queryByLabelText("Descrição da linha 1")).toBeNull();
      const sent = await save(1);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ description: "Mercado Bom" });
    });
  });

  describe("linhas que já existem", () => {
    it("pergunta ao servidor, com a conta e as linhas do arquivo", async () => {
      vi.mocked(useOwnAccounts).mockReturnValue(q([{ id: "acc-1", userId: "u1", name: "Nubank", type: "checking", institutionName: null, color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "" }]));
      renderImportInbox();

      await waitFor(() => expect(checkDuplicates).toHaveBeenCalled());
      // O mês da fatura (o padrão é o atual) segue junto: o servidor compara parcela pela data em que ela é gravada.
      const now = new Date();
      expect(checkDuplicates.mock.calls[0][0]).toEqual({
        accountId: null,
        billingDate: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`,
        items: [
          { description: "Padaria Central", amount: 12.5, type: "expense", transactionDate: "2026-11-03" },
          { description: "Mercado Bom", amount: 80, type: "expense", transactionDate: "2026-11-04" },
        ],
      });
    });

    // Antes: importar o mesmo arquivo duas vezes duplicava tudo.
    it("marca as que já existem, avisa quantas e deixa de fora por padrão", async () => {
      checkDuplicates.mockResolvedValue({ duplicates: [true, false] });
      renderImportInbox();

      const note = await screen.findByRole("note", { name: /linhas que já existem/i });
      expect(note).toHaveTextContent(/1 linha já existe/i);
      expect(screen.getByText("Já existe")).toBeInTheDocument();
      const sent = await save(1);
      expect(sent.map((t) => t.description)).toEqual(["Mercado Bom"]);
    });

    it("deixa importar mesmo assim", async () => {
      checkDuplicates.mockResolvedValue({ duplicates: [true, true] });
      renderImportInbox();

      fireEvent.click(await screen.findByRole("switch", { name: /importar mesmo assim/i }));

      expect(await save(2)).toHaveLength(2);
    });

    it("sem duplicatas, não mostra aviso", async () => {
      renderImportInbox();

      await screen.findByRole("button", { name: /Salvar 2/ });
      expect(screen.queryByRole("note", { name: /linhas que já existem/i })).toBeNull();
    });

    it("se a checagem falhar, segue sem marcar nada (não trava a importação)", async () => {
      checkDuplicates.mockRejectedValue(new Error("fora do ar"));
      renderImportInbox();

      expect(await save(2)).toHaveLength(2);
      expect(screen.queryByText("Já existe")).toBeNull();
    });
  });
});
