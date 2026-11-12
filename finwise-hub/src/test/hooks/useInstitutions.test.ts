import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
  useDeleteInstitution,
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
const mockInstitution = { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
});

describe("useInstitutions", () => {
  it("chama GET /institutions", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/institutions");
  });

  it("só consulta com usuário autenticado", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("devolve a lista de instituições", async () => {
    vi.mocked(api.get).mockResolvedValue([mockInstitution]);
    const { result } = renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([mockInstitution]);
  });
});

describe("useCreateInstitution", () => {
  it("chama POST /institutions", async () => {
    vi.mocked(api.post).mockResolvedValue(mockInstitution);
    const { result } = renderHook(() => useCreateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/institutions", { name: "Nubank", sigla: "NU", color: "#6366f1" });
  });

  it("vai para erro em caso de falha", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Conflict"));
    const { result } = renderHook(() => useCreateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateInstitution", () => {
  it("chama PUT /institutions/:id", async () => {
    vi.mocked(api.put).mockResolvedValue(mockInstitution);
    const { result } = renderHook(() => useUpdateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ id: "i-1", name: "Nubank Pro" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/institutions/i-1", { name: "Nubank Pro" });
  });
});

describe("useDeleteInstitution", () => {
  it("chama DELETE /institutions/:id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteInstitution(), { wrapper: createWrapper() });
    result.current.mutate("i-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/institutions/i-1");
  });
});

describe("invalidação após mutations", () => {
  it("invalida instituições e contas, que embutem a instituição", async () => {
    vi.mocked(api.post).mockResolvedValue(mockInstitution);
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const { result } = renderHook(() => useCreateInstitution(), { wrapper });
    result.current.mutate({ name: "Nubank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["institutions", "accounts", "accounts-summary"]));
  });
});
