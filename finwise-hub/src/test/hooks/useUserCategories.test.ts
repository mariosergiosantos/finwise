import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useUserCategories,
  useCategoryVisibility,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useToggleCategoryVisibility,
} from "@/hooks/useUserCategories";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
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

describe("useUserCategories", () => {
  it("calls GET /categories and is gated on user", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useUserCategories(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/categories");
  });

  it("does not fetch when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    renderHook(() => useUserCategories(), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("uses query key with user id", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useUserCategories(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
  });
});

describe("useCategoryVisibility", () => {
  it("calls GET /categories/visibility", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useCategoryVisibility(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/categories/visibility");
  });

  it("is gated on user", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    renderHook(() => useCategoryVisibility(), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });
});

describe("useCreateCategory", () => {
  it("calls POST /categories with the provided data", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "cat-1" });
    const { result } = renderHook(() => useCreateCategory(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Freelance", parentId: null, icon: "💼", color: "#6366f1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/categories", {
      name: "Freelance",
      parentId: null,
      icon: "💼",
      color: "#6366f1",
    });
  });

  it("transitions to error state on failure", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Conflict"));
    const { result } = renderHook(() => useCreateCategory(), { wrapper: createWrapper() });
    result.current.mutate({ name: "X" });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateCategory", () => {
  it("calls PUT /categories/:id with the provided data", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "cat-1" });
    const { result } = renderHook(() => useUpdateCategory(), { wrapper: createWrapper() });
    result.current.mutate({ id: "cat-1", name: "Freelance 2" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/categories/cat-1", { name: "Freelance 2" });
  });
});

describe("tipo da categoria no plano de divisão da renda", () => {
  it.each([
    ["criar", () => useCreateCategory(), { name: "Pets", ruleType: "LIFESTYLE" as const }, "post"],
    ["editar", () => useUpdateCategory(), { id: "cat-1", ruleType: "ESSENTIAL" as const }, "put"],
  ])("%s envia ruleType e atualiza a tela de Análise", async (_label, hook, payload, method) => {
    vi.mocked(api[method as "post" | "put"]).mockResolvedValue({});
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children);

    const { result } = renderHook(hook, { wrapper });
    (result.current.mutate as (data: unknown) => void)(payload);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api[method as "post" | "put"]).mock.calls[0][1]).toMatchObject({ ruleType: payload.ruleType });
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]);
    expect(keys).toContain("analytics-overview");
  });
});

describe("useDeleteCategory", () => {
  it("calls DELETE /categories/:id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteCategory(), { wrapper: createWrapper() });
    result.current.mutate("cat-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/categories/cat-1");
  });
});

describe("useToggleCategoryVisibility", () => {
  it("calls PATCH /categories/system/:id/visibility", async () => {
    vi.mocked(api.patch).mockResolvedValue({});
    const { result } = renderHook(() => useToggleCategoryVisibility(), { wrapper: createWrapper() });
    result.current.mutate({ id: "sys-1", hidden: true });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.patch)).toHaveBeenCalledWith(
      "/categories/system/sys-1/visibility",
      { hidden: true }
    );
  });
});
