import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useFinancings,
  useCreateFinancing,
  useUpdateFinancing,
  useDeleteFinancing,
  usePayFinancingInstallment,
  useFinancingsSummary,
} from "@/hooks/useFinancings";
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

describe("useFinancings", () => {
  it("fetches financings and returns the paginated response", async () => {
    const financings = [{ id: "f1", name: "Financiamento Carro", total_amount: 40000 }];
    const response = {
      data: financings,
      meta: { page: 1, limit: 20, total: 1 },
    };
    vi.mocked(api.get).mockResolvedValue(response);

    const { result } = renderHook(() => useFinancings(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(response);
    expect(result.current.data?.data).toEqual(financings);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/financings?page=1&limit=20");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useFinancings(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useCreateFinancing", () => {
  it("calls api.post with financing data", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "f-new" });

    const { result } = renderHook(() => useCreateFinancing(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Financiamento Imóvel", total_amount: 300000 });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith(
      "/financings",
      expect.objectContaining({ name: "Financiamento Imóvel" })
    );
  });
});

describe("useUpdateFinancing", () => {
  it("calls api.put with id and updates", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "f1", name: "Updated" });

    const { result } = renderHook(() => useUpdateFinancing(), { wrapper: createWrapper() });
    result.current.mutate({ id: "f1", name: "Updated" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/financings/f1", { name: "Updated" });
  });
});

describe("useDeleteFinancing", () => {
  it("calls api.delete with financing id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteFinancing(), { wrapper: createWrapper() });
    result.current.mutate("f1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/financings/f1");
  });
});

describe("usePayFinancingInstallment", () => {
  it("calls api.post on the pay endpoint", async () => {
    vi.mocked(api.post).mockResolvedValue({ paid: true });

    const { result } = renderHook(() => usePayFinancingInstallment(), { wrapper: createWrapper() });
    result.current.mutate("f1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/financings/f1/pay", {});
  });
});

describe("useFinancingsSummary", () => {
  it("fetches summary when user exists", async () => {
    const summary = { totalDebt: 100000, monthlyPayment: 2500 };
    vi.mocked(api.get).mockResolvedValue(summary);

    const { result } = renderHook(() => useFinancingsSummary(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(summary);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/financings/summary");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useFinancingsSummary(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});
