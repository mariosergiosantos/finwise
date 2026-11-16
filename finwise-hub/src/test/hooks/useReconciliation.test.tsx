import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useApplyReconciliation, useReconciliationPreview } from "@/hooks/useReconciliation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({ api: { upload: vi.fn() } }));

const file = new File(["x"], "fatura.xlsx");

beforeEach(() => vi.clearAllMocks());

describe("useReconciliationPreview", () => {
  it("envia o arquivo e os campos (mês de vencimento, ano e total) para a rota de conciliação", async () => {
    vi.mocked(api.upload).mockResolvedValue({ counts: { matched: 1 } });
    const { result } = renderHook(() => useReconciliationPreview(), { wrapper: createWrapper() });

    result.current.mutate({ file, accountId: "card-1", month: 11, year: 2026, statementTotal: " 12.085,29 " });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.upload).toHaveBeenCalledWith("/transactions/reconciliation/preview", file, {
      accountId: "card-1",
      month: "11",
      year: "2026",
      statementTotal: "12.085,29",
    });
    expect(result.current.data).toEqual({ counts: { matched: 1 } });
  });

  it("não envia o total quando ele está em branco", async () => {
    vi.mocked(api.upload).mockResolvedValue({});
    const { result } = renderHook(() => useReconciliationPreview(), { wrapper: createWrapper() });

    result.current.mutate({ file, accountId: "card-1", month: 3, year: 2026, statementTotal: "  " });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.upload).mock.calls[0][2]).toEqual({ accountId: "card-1", month: "3", year: "2026" });
  });

  it("propaga o erro da API (arquivo ilegível, mês diferente...)", async () => {
    vi.mocked(api.upload).mockRejectedValue(new Error("Linha 7: data inválida."));
    const { result } = renderHook(() => useReconciliationPreview(), { wrapper: createWrapper() });

    result.current.mutate({ file, accountId: "card-1", month: 11, year: 2026 });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe("Linha 7: data inválida.");
  });
});

describe("useApplyReconciliation", () => {
  it("envia o arquivo com a seleção em JSON e atualiza transações, totais, painel e histórico", async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    vi.mocked(api.upload).mockResolvedValue({ added: 2, excluded: 1 });
    const { result } = renderHook(() => useApplyReconciliation(), { wrapper });

    result.current.mutate({ file, accountId: "card-1", month: 11, year: 2026, statementTotal: "12.085,29", addLines: [97, 30], excludeIds: ["tx-1"] });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.upload).toHaveBeenCalledWith("/transactions/reconciliation/apply", file, {
      accountId: "card-1",
      month: "11",
      year: "2026",
      statementTotal: "12.085,29",
      addLines: "[97,30]",
      excludeIds: '["tx-1"]',
    });
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["transactions", "transactions-summary", "dashboard", "imported-files", "accounts", "accounts-summary", "analytics"]));
  });

  it("não envia total em branco e propaga o erro sem invalidar nada", async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    vi.mocked(api.upload).mockRejectedValue(new Error("A soma das linhas lidas não fecha."));
    const { result } = renderHook(() => useApplyReconciliation(), { wrapper });

    result.current.mutate({ file, accountId: "card-1", month: 11, year: 2026, addLines: [4], excludeIds: [] });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vi.mocked(api.upload).mock.calls[0][2]).not.toHaveProperty("statementTotal");
    expect(result.current.error?.message).toBe("A soma das linhas lidas não fecha.");
    expect(invalidate).not.toHaveBeenCalled();
  });
});
