import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useCheckImportDuplicates } from "@/hooks/useImportDuplicates";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({ api: { post: vi.fn() } }));

beforeEach(() => vi.clearAllMocks());

describe("useCheckImportDuplicates", () => {
  it("envia as linhas e a conta para POST /transactions/duplicates e devolve o booleano de cada linha", async () => {
    vi.mocked(api.post).mockResolvedValue({ duplicates: [true, false] });
    const { result } = renderHook(() => useCheckImportDuplicates(), { wrapper: createWrapper() });
    const body = {
      accountId: "acc-1",
      items: [
        { description: "Padaria", amount: 12.5, type: "expense" as const, transactionDate: "2026-11-03" },
        { description: "Salário", amount: 5000, type: "income" as const, transactionDate: "2026-11-05" },
      ],
    };

    result.current.mutate(body);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.post).toHaveBeenCalledWith("/transactions/duplicates", body);
    expect(result.current.data).toEqual({ duplicates: [true, false] });
  });
});
