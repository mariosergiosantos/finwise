import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/hooks/useNotificationPreferences";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), put: vi.fn() },
}));
vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const mockUser = { id: "user-1", email: "test@test.com" };

const mockPreferences = {
  phoneNumber: "+5511999999999",
  emailEnabled: true,
  smsEnabled: false,
  whatsappEnabled: false,
  pushEnabled: false,
  updatedAt: "2026-09-10T00:00:00.000Z",
};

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

describe("useNotificationPreferences", () => {
  it("calls GET /auth/me/notification-preferences", async () => {
    vi.mocked(api.get).mockResolvedValue(mockPreferences);

    const { result } = renderHook(() => useNotificationPreferences(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/auth/me/notification-preferences");
    expect(result.current.data).toEqual(mockPreferences);
  });

  it("is gated on user", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    renderHook(() => useNotificationPreferences(), { wrapper: createWrapper() });

    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });
});

describe("useUpdateNotificationPreferences", () => {
  it("calls PUT /auth/me/notification-preferences with the provided data", async () => {
    vi.mocked(api.put).mockResolvedValue(mockPreferences);

    const { result } = renderHook(() => useUpdateNotificationPreferences(), {
      wrapper: createWrapper(),
    });
    result.current.mutate({ phoneNumber: "+5511999999999", smsEnabled: true });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/auth/me/notification-preferences", {
      phoneNumber: "+5511999999999",
      smsEnabled: true,
    });
  });

  it("transitions to error state on API failure (e.g. 400 por telefone ausente)", async () => {
    vi.mocked(api.put).mockRejectedValue(
      new Error("Informe um telefone válido para habilitar SMS ou WhatsApp.")
    );

    const { result } = renderHook(() => useUpdateNotificationPreferences(), {
      wrapper: createWrapper(),
    });
    result.current.mutate({ smsEnabled: true });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
