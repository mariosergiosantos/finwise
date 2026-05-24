import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useUpdateProfile, useChangePassword, useUploadAvatar, useUpdateCurrentPlan } from "@/hooks/useProfile";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: {
    put: vi.fn(),
    upload: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const mockRefreshUser = vi.fn();
const mockUser = { id: "user-1", email: "test@test.com" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    refreshUser: mockRefreshUser,
  });
});

describe("useUpdateProfile", () => {
  it("calls PUT /auth/me with the provided data", async () => {
    vi.mocked(api.put).mockResolvedValue({});

    const { result } = renderHook(() => useUpdateProfile(), { wrapper: createWrapper() });
    result.current.mutate({ displayName: "Novo Nome" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/auth/me", { displayName: "Novo Nome" });
  });

  it("calls refreshUser on success", async () => {
    vi.mocked(api.put).mockResolvedValue({});

    const { result } = renderHook(() => useUpdateProfile(), { wrapper: createWrapper() });
    result.current.mutate({ displayName: "Novo Nome" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockRefreshUser).toHaveBeenCalled();
  });

  it("does not throw when refreshUser is undefined", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: mockUser,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    vi.mocked(api.put).mockResolvedValue({});

    const { result } = renderHook(() => useUpdateProfile(), { wrapper: createWrapper() });
    result.current.mutate({ displayName: "x" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe("useChangePassword", () => {
  it("calls PUT /auth/password with currentPassword and newPassword", async () => {
    vi.mocked(api.put).mockResolvedValue({});

    const { result } = renderHook(() => useChangePassword(), { wrapper: createWrapper() });
    result.current.mutate({ currentPassword: "old123", newPassword: "new456" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/auth/password", {
      currentPassword: "old123",
      newPassword: "new456",
    });
  });

  it("transitions to error state on API failure", async () => {
    vi.mocked(api.put).mockRejectedValue(new Error("Senha atual incorreta."));

    const { result } = renderHook(() => useChangePassword(), { wrapper: createWrapper() });
    result.current.mutate({ currentPassword: "wrong", newPassword: "new456" });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUploadAvatar", () => {
  it("calls api.upload with the file to /auth/avatar", async () => {
    const fakeFile = new File(["img"], "avatar.png", { type: "image/png" });
    vi.mocked(api.upload).mockResolvedValue({ avatarUrl: "data:image/png;base64,abc" });

    const { result } = renderHook(() => useUploadAvatar(), { wrapper: createWrapper() });
    result.current.mutate(fakeFile);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.upload)).toHaveBeenCalledWith("/auth/avatar", fakeFile);
  });

  it("calls refreshUser on success", async () => {
    const fakeFile = new File(["img"], "avatar.png", { type: "image/png" });
    vi.mocked(api.upload).mockResolvedValue({ avatarUrl: "data:image/png;base64,abc" });

    const { result } = renderHook(() => useUploadAvatar(), { wrapper: createWrapper() });
    result.current.mutate(fakeFile);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockRefreshUser).toHaveBeenCalled();
  });
});

describe("useUpdateCurrentPlan", () => {
  it("calls PUT /auth/me/plan with the selected plan", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "user-1", email: "test@test.com" });

    const { result } = renderHook(() => useUpdateCurrentPlan(), { wrapper: createWrapper() });
    result.current.mutate({ planType: "FAMILY" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/auth/me/plan", { planType: "FAMILY" });
  });

  it("refreshes the user on success", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "user-1", email: "test@test.com" });

    const { result } = renderHook(() => useUpdateCurrentPlan(), { wrapper: createWrapper() });
    result.current.mutate({ planType: "PRO" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockRefreshUser).toHaveBeenCalled();
  });
});
