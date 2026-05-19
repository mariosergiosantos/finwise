import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
  useDeleteInstitution,
} from "@/hooks/useInstitutions";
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

describe("useInstitutions", () => {
  it("calls GET /institutions", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/institutions");
  });

  it("is gated on user", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("returns institution list", async () => {
    const mockData = [{ id: "i-1", name: "Nubank", type: "bank", sigla: "NU", color: "#6366f1" }];
    vi.mocked(api.get).mockResolvedValue(mockData);
    const { result } = renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(mockData);
  });
});

describe("useCreateInstitution", () => {
  it("calls POST /institutions with the provided data", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "i-1" });
    const { result } = renderHook(() => useCreateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", type: "bank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/institutions", {
      name: "Nubank",
      type: "bank",
      sigla: "NU",
      color: "#6366f1",
    });
  });

  it("transitions to error state on failure", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Conflict"));
    const { result } = renderHook(() => useCreateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", type: "bank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateInstitution", () => {
  it("calls PUT /institutions/:id with the provided data", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "i-1" });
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
