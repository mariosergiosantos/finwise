import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createQueryWrapper as createWrapper } from "@/test/test-utils";
import { api, ApiError } from "@/lib/api";
import {
  formatCountdown,
  getSendLimit,
  useCountdown,
  useRequestPasswordReset,
  useResetPassword,
} from "./usePasswordRecovery";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { post: vi.fn() } };
});

beforeEach(() => vi.clearAllMocks());

describe("useRequestPasswordReset", () => {
  it("posts the e-mail to /auth/forgot-password", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "ok", resendAvailableIn: 60 });
    const { result } = renderHook(() => useRequestPasswordReset(), { wrapper: createWrapper() });

    await act(async () => {
      await result.current.mutateAsync("maria@test.com");
    });

    expect(api.post).toHaveBeenCalledWith("/admin/auth/forgot-password", { email: "maria@test.com" });
    await waitFor(() => expect(result.current.data).toEqual({ message: "ok", resendAvailableIn: 60 }));
  });
});

describe("useResetPassword", () => {
  it("posts code and new password to /auth/reset-password", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    const { result } = renderHook(() => useResetPassword(), { wrapper: createWrapper() });
    const input = { email: "maria@test.com", code: "123456", newPassword: "Nova1234" };

    await act(async () => {
      await result.current.mutateAsync(input);
    });

    expect(api.post).toHaveBeenCalledWith("/admin/auth/reset-password", input);
  });
});

describe("getSendLimit", () => {
  it("reads cooldown and hourly limit from a 429", () => {
    expect(getSendLimit(new ApiError("x", 429, { reason: "cooldown", retryAfter: 42 }))).toEqual({
      reason: "cooldown",
      retryAfter: 42,
    });
    expect(getSendLimit(new ApiError("x", 429, { reason: "hourly_limit", retryAfter: 900 }))).toEqual({
      reason: "hourly_limit",
      retryAfter: 900,
    });
  });

  it("falls back to a 60 s cooldown when the body is missing", () => {
    expect(getSendLimit(new ApiError("x", 429, null))).toEqual({ reason: "cooldown", retryAfter: 60 });
  });

  it("ignores other errors", () => {
    expect(getSendLimit(new ApiError("x", 400, {}))).toBeNull();
    expect(getSendLimit(new Error("x"))).toBeNull();
  });
});

describe("useCountdown", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts down to zero and stops", () => {
    const { result } = renderHook(() => useCountdown());
    expect(result.current.remaining).toBe(0);

    act(() => result.current.start(60));
    expect(result.current.remaining).toBe(60);

    act(() => vi.advanceTimersByTime(30_000));
    expect(result.current.remaining).toBe(30);

    act(() => vi.advanceTimersByTime(30_000));
    expect(result.current.remaining).toBe(0);
  });

  it("does not start for zero seconds", () => {
    const { result } = renderHook(() => useCountdown());
    act(() => result.current.start(0));
    expect(result.current.remaining).toBe(0);
  });
});

describe("formatCountdown", () => {
  it("formats as m:ss", () => {
    expect(formatCountdown(60)).toBe("1:00");
    expect(formatCountdown(59)).toBe("0:59");
    expect(formatCountdown(605)).toBe("10:05");
  });
});
