import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import ImportInbox from "@/pages/ImportInbox";

function renderImportInbox() {
  return render(
    <MemoryRouter>
      <ImportInbox />
    </MemoryRouter>
  );
}
import {
  useBulkCreateTransactions,
  useCreateImportedFile,
  useDeleteImportedFile,
  useImportedFiles,
} from "@/hooks/useTransactions";
import { useInvoiceUpload } from "@/hooks/useInvoiceUpload";
import { useOwnAccounts } from "@/hooks/useAccounts";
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
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useOwnAccounts: vi.fn() };
});

const q = (data: unknown, isLoading = false) =>
  ({ data, isLoading, isError: false, error: null } as any);

describe("ImportInbox page — smoke tests", () => {
  const bulkMutateAsync = vi.fn();
  const createImportedFileMutateAsync = vi.fn();
  const deleteMutate = vi.fn();
  const resetUpload = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useBulkCreateTransactions).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: bulkMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useCreateImportedFile).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: createImportedFileMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useImportedFiles).mockReturnValue(q([]));
    vi.mocked(useDeleteImportedFile).mockReturnValue({
      mutate: deleteMutate,
      mutateAsync: vi.fn(),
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
    vi.mocked(useOwnAccounts).mockReturnValue(q([
      { id: "acc-1", userId: "u1", name: "Nubank", type: "checking", institutionName: null, color: null, initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "" },
    ]));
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
    createImportedFileMutateAsync.mockResolvedValue({ id: "import-1" });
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
    await user.click(await screen.findByText("Nubank"));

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

    const saveButton = await screen.findByRole("button", { name: /Salvar 2/i });
    fireEvent.click(saveButton);

    await waitFor(() => expect(createImportedFileMutateAsync).toHaveBeenCalled());
    await waitFor(() => expect(bulkMutateAsync).toHaveBeenCalled());

    expect(createImportedFileMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: "fatura-maio.csv",
        status: "completed",
        transactionsCount: 2,
        totalAmount: 100.5,
        bank: "Nubank",
      }),
    );
    expect(bulkMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        importedFileId: "import-1",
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
    createImportedFileMutateAsync.mockResolvedValue({ id: "import-2" });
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
});
