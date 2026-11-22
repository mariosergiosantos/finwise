import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useInvoiceUpload } from "@/hooks/useInvoiceUpload";

vi.mock("@/lib/api", () => ({
  api: {
    upload: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth");

const mockUser = { id: "user-1", email: "test@test.com" };

describe("useInvoiceUpload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(useAuth).mockReturnValue({
      user: mockUser,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
  });

  it("blocks upload when there is no auth token", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    const file = new File(["invoice"], "invoice.pdf", { type: "application/pdf" });
    const { result } = renderHook(() => useInvoiceUpload());

    await act(async () => {
      await result.current.upload(file);
    });

    expect(api.upload).not.toHaveBeenCalled();
    expect(result.current.error).toContain("autenticado");
    expect(result.current.isUploading).toBe(false);
    expect(result.current.parsedTransactions).toEqual([]);
    expect(result.current.fileName).toBeNull();
  });

  it("uploads a file and stores parsed transactions on success", async () => {
    const file = new File(["invoice"], "invoice.pdf", { type: "application/pdf" });
    const response = {
      fileName: "invoice.pdf",
      totalFound: 1,
      transactions: [
        {
          description: "Mercado",
          amount: 120.5,
          date: "2026-05-01",
          type: "expense" as const,
          category: "Alimentacao",
          subCategory: "Supermercado",
          confidence: 0.92,
          status: "review" as const,
          account: "Nubank",
        },
      ],
    };

    vi.mocked(api.upload).mockResolvedValue(response);

    const { result } = renderHook(() => useInvoiceUpload());

    await act(async () => {
      await result.current.upload(file);
    });

    await waitFor(() => {
      expect(result.current.parsedTransactions).toEqual(response.transactions);
    });

    expect(api.upload).toHaveBeenCalledWith("/invoices/parse", file, {});
    expect(result.current.fileName).toBe("invoice.pdf");
    expect(result.current.error).toBeNull();
    expect(result.current.isUploading).toBe(false);
  });

  it("manda a conta escolhida para o servidor ler o sinal do extrato pelo tipo da conta", async () => {
    const file = new File(["x"], "extrato.csv", { type: "text/csv" });
    vi.mocked(api.upload).mockResolvedValue({ fileName: "extrato.csv", totalFound: 0, transactions: [] });

    const { result } = renderHook(() => useInvoiceUpload());
    await act(async () => {
      await result.current.upload(file, { accountId: "acc-1" });
    });

    expect(api.upload).toHaveBeenCalledWith("/invoices/parse", file, { accountId: "acc-1" });
  });

  it("manda o mês/ano de referência (o servidor dá o ano das datas dd/mm)", async () => {
    const file = new File(["x"], "fatura.csv", { type: "text/csv" });
    vi.mocked(api.upload).mockResolvedValue({ fileName: "fatura.csv", totalFound: 0, transactions: [] });

    const { result } = renderHook(() => useInvoiceUpload());
    await act(async () => {
      await result.current.upload(file, { accountId: "acc-1", referenceMonth: 1, referenceYear: 2026 });
    });

    expect(api.upload).toHaveBeenCalledWith("/invoices/parse", file, { accountId: "acc-1", referenceMonth: "1", referenceYear: "2026" });
  });

  it("surfaces API failures", async () => {
    const file = new File(["invoice"], "invoice.csv", { type: "text/csv" });

    vi.mocked(api.upload).mockRejectedValue(new Error("Falha ao processar"));

    const { result } = renderHook(() => useInvoiceUpload());

    await act(async () => {
      await result.current.upload(file);
    });

    expect(result.current.error).toBe("Falha ao processar");
    expect(result.current.parsedTransactions).toEqual([]);
    expect(result.current.fileName).toBeNull();
    expect(result.current.isUploading).toBe(false);
  });

  it("resets local state", async () => {
    const file = new File(["invoice"], "invoice.pdf", { type: "application/pdf" });

    vi.mocked(api.upload).mockResolvedValue({
      fileName: "invoice.pdf",
      totalFound: 1,
      transactions: [
        {
          description: "Mercado",
          amount: 120.5,
          date: "2026-05-01",
          type: "expense" as const,
          category: "Alimentacao",
          confidence: 0.92,
          status: "review" as const,
          account: "Nubank",
        },
      ],
    });

    const { result } = renderHook(() => useInvoiceUpload());

    await act(async () => {
      await result.current.upload(file);
    });

    act(() => {
      result.current.reset();
    });

    expect(result.current.parsedTransactions).toEqual([]);
    expect(result.current.fileName).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isUploading).toBe(false);
  });
});
