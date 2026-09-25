import { describe, it, expect, vi, beforeEach } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
  useDeleteInstitution,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
} from "@/hooks/useInstitutions";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ApiError: actual.ApiError,
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  };
});
vi.mock("@/hooks/useAuth");

const mockUser = { id: "user-1", email: "test@test.com" };
const mockInstitution = { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1", products: [] };
const mockProduct     = { id: "p-1", type: "bank", nickname: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
});

describe("useInstitutions", () => {
  it("calls GET /institutions", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/institutions");
  });

  it("is gated on user", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("returns institution list with products", async () => {
    vi.mocked(api.get).mockResolvedValue([mockInstitution]);
    const { result } = renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([mockInstitution]);
  });
});

describe("useCreateInstitution", () => {
  it("calls POST /institutions without type", async () => {
    vi.mocked(api.post).mockResolvedValue(mockInstitution);
    const { result } = renderHook(() => useCreateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/institutions", { name: "Nubank", sigla: "NU", color: "#6366f1" });
  });

  it("transitions to error on failure", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Conflict"));
    const { result } = renderHook(() => useCreateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateInstitution", () => {
  it("calls PUT /institutions/:id without type", async () => {
    vi.mocked(api.put).mockResolvedValue(mockInstitution);
    const { result } = renderHook(() => useUpdateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ id: "i-1", name: "Nubank Pro" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/institutions/i-1", { name: "Nubank Pro" });
  });
});

describe("useDeleteInstitution", () => {
  it("calls DELETE /institutions/:id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteInstitution(), { wrapper: createWrapper() });
    result.current.mutate("i-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/institutions/i-1");
  });
});

describe("useCreateProduct", () => {
  it("calls POST /institutions/:id/products", async () => {
    vi.mocked(api.post).mockResolvedValue(mockProduct);
    const { result } = renderHook(() => useCreateProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", type: "bank" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/institutions/i-1/products", { type: "bank" });
  });

  it("passes nickname when provided", async () => {
    vi.mocked(api.post).mockResolvedValue(mockProduct);
    const { result } = renderHook(() => useCreateProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", type: "credit_card", nickname: "Roxo" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/institutions/i-1/products", { type: "credit_card", nickname: "Roxo" });
  });

  it("transitions to error on failure", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("fail"));
    const { result } = renderHook(() => useCreateProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", type: "bank" });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateProduct", () => {
  it("calls PUT /institutions/:id/products/:productId", async () => {
    vi.mocked(api.put).mockResolvedValue(mockProduct);
    const { result } = renderHook(() => useUpdateProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", productId: "p-1", type: "broker" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/institutions/i-1/products/p-1", { type: "broker" });
  });
});

describe("useDeleteProduct", () => {
  it("calls DELETE /institutions/:id/products/:productId", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", productId: "p-1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/institutions/i-1/products/p-1");
  });
});

function realQueryClientWrapper() {
  const queryClient = new QueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

describe("useInstitutions — não tenta de novo um 402 (instituições são do plano pago)", () => {
  it("se resolve como erro após a primeira falha", async () => {
    vi.mocked(api.get).mockRejectedValue(
      new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
    );

    const { result } = renderHook(() => useInstitutions(), { wrapper: realQueryClientWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeInstanceOf(ApiError);
  });
});
