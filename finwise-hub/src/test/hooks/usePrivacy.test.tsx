import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useConsents,
  useUpdateConsents,
  useExportRequests,
  useRequestExport,
  useDeleteAccount,
  privacyKeys,
} from "@/hooks/usePrivacy";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const mockUser = { id: "user-1", email: "u@t.com" };
const mockSignOut = vi.fn();

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { wrapper: Wrapper, queryClient };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: mockSignOut,
  });
});

describe("useConsents", () => {
  it("usa GET /me/consents e inclui user.id na query key", async () => {
    vi.mocked(api.get).mockResolvedValue({
      cookiesFunctional: true,
      cookiesAnalytics: false,
      marketingEmails: false,
      aiProcessing: true,
    });

    const { wrapper, queryClient } = makeWrapper();
    const { result } = renderHook(() => useConsents(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.get).toHaveBeenCalledWith("/me/consents");
    expect(queryClient.getQueryData(privacyKeys.consents(mockUser.id))).toBeDefined();
  });

  it("não dispara query sem user (enabled gate)", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { wrapper } = makeWrapper();
    renderHook(() => useConsents(), { wrapper });
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("useUpdateConsents", () => {
  it("envia POST /me/consents e invalida a query", async () => {
    vi.mocked(api.post).mockResolvedValue({});

    const { wrapper, queryClient } = makeWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useUpdateConsents(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ marketingEmails: true });
    });

    expect(api.post).toHaveBeenCalledWith("/me/consents", { marketingEmails: true });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: privacyKeys.consents(mockUser.id),
    });
  });
});

describe("useExportRequests", () => {
  it("usa GET /me/export/requests", async () => {
    vi.mocked(api.get).mockResolvedValue([]);

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useExportRequests(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/me/export/requests");
  });
});

describe("useRequestExport", () => {
  it("usa POST /me/export e invalida exportRequests", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "req-1", status: "pending", createdAt: "2026-05-14" });

    const { wrapper, queryClient } = makeWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useRequestExport(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(api.post).toHaveBeenCalledWith("/me/export", {});
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: privacyKeys.exportRequests(mockUser.id),
    });
  });
});

describe("useDeleteAccount", () => {
  it("usa DELETE /me, limpa cache e dispara signOut", async () => {
    vi.mocked(api.delete).mockResolvedValue(undefined);

    const { wrapper, queryClient } = makeWrapper();
    queryClient.setQueryData(["transactions"], [{ id: "tx" }]);

    const { result } = renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(api.delete).toHaveBeenCalledWith("/me");
    expect(queryClient.getQueryData(["transactions"])).toBeUndefined();
    expect(mockSignOut).toHaveBeenCalled();
  });
});
