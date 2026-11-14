import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useConfirmEmail, useSendEmailVerification } from "@/hooks/useEmailVerification";
import { createWrapper } from "../test-utils";

vi.mock("@/lib/api", () => ({ api: { post: vi.fn() } }));
vi.mock("@/hooks/useAuth");

const refreshUser = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "u1", email: "t@t.com", emailVerified: false },
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    refreshUser,
  } as never);
});

describe("useSendEmailVerification", () => {
  it("posts to /auth/email-verification/send and keeps the user as is", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "ok", resendAvailableIn: 60 });
    const { result } = renderHook(() => useSendEmailVerification(), { wrapper: createWrapper() });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(api.post).toHaveBeenCalledWith("/auth/email-verification/send", {});
    expect(refreshUser).not.toHaveBeenCalled();
  });

  it("refreshes the user when the backend says the e-mail was already confirmed", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "E-mail ja confirmado.", emailVerified: true });
    const { result } = renderHook(() => useSendEmailVerification(), { wrapper: createWrapper() });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(refreshUser).toHaveBeenCalledTimes(1);
  });
});

describe("useConfirmEmail", () => {
  it("posts the code to /auth/email-verification/confirm and refreshes the user", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "ok", emailVerified: true });
    const { result } = renderHook(() => useConfirmEmail(), { wrapper: createWrapper() });

    await act(async () => {
      await result.current.mutateAsync("123456");
    });

    expect(api.post).toHaveBeenCalledWith("/auth/email-verification/confirm", { code: "123456" });
    expect(refreshUser).toHaveBeenCalledTimes(1);
  });

  it("does not refresh the user when the code is rejected", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Codigo invalido ou expirado."));
    const { result } = renderHook(() => useConfirmEmail(), { wrapper: createWrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync("000000")).rejects.toThrow();
    });

    expect(refreshUser).not.toHaveBeenCalled();
  });
});
