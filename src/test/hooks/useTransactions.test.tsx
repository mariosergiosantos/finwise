import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useTransactions,
  useCreateTransaction,
  useUpdateTransaction,
  useDeleteTransaction,
  useBulkCreateTransactions,
  useImportedFiles,
  useDeleteImportedFile,
} from "@/hooks/useTransactions";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth");

const mockUser = { id: "user-1", email: "test@test.com" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  });
});

describe("useTransactions", () => {
  it("fetches transactions for given month/year when user exists", async () => {
    const txList = [{ id: "1", description: "Test", amount: 100 }];
    const response = {
      data: txList,
      meta: { page: 1, limit: 20, total: 1 },
    };
    vi.mocked(api.get).mockResolvedValue(response);

    const { result } = renderHook(() => useTransactions("4", "2026"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(response);
    expect(result.current.data?.data).toEqual(txList);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/transactions?month=4&year=2026&page=1&limit=20"
    );
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useTransactions("4", "2026"), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });
});

describe("useCreateTransaction", () => {
  it("calls api.post with transaction data", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "new-1" });

    const { result } = renderHook(() => useCreateTransaction(), { wrapper: createWrapper() });
    result.current.mutate({ description: "New", amount: 50, type: "expense" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/transactions", expect.objectContaining({ amount: 50 }));
  });
});

describe("useUpdateTransaction", () => {
  it("calls api.put with id and updates", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "1", description: "Updated" });

    const { result } = renderHook(() => useUpdateTransaction(), { wrapper: createWrapper() });
    result.current.mutate({ id: "1", description: "Updated" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/transactions/1", { description: "Updated" });
  });
});

describe("useDeleteTransaction", () => {
  it("calls api.delete with the transaction id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteTransaction(), { wrapper: createWrapper() });
    result.current.mutate("tx-1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/transactions/tx-1");
  });
});

describe("useBulkCreateTransactions", () => {
  it("calls api.post with transactions array and optional importedFileId", async () => {
    vi.mocked(api.post).mockResolvedValue({ created: 3 });

    const { result } = renderHook(() => useBulkCreateTransactions(), { wrapper: createWrapper() });
    result.current.mutate({ transactions: [{ amount: 10 }, { amount: 20 }], importedFileId: "file-1" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/transactions/bulk", {
      transactions: expect.any(Array),
      importedFileId: "file-1",
    });
  });
});

describe("useImportedFiles", () => {
  it("fetches imported files when user exists", async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: "f1", name: "file.pdf" }]);

    const { result } = renderHook(() => useImportedFiles(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/imported-files");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useImportedFiles(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useDeleteImportedFile", () => {
  it("calls api.delete with file id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteImportedFile(), { wrapper: createWrapper() });
    result.current.mutate("file-1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/imported-files/file-1");
  });
});
