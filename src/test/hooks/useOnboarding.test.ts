import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useCompleteOnboardingStep, useDismissOnboarding, ONBOARDING_STEPS } from "@/hooks/useOnboarding";
import { createWrapper } from "../test-utils";

vi.mock("@/lib/api", () => ({ api: { post: vi.fn() } }));
vi.mock("@/hooks/useAuth");

const refreshUser = vi.fn();
const state = { completedSteps: ["account"], completedAt: null, dismissedAt: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "u1", email: "t@t.com" },
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    refreshUser,
  } as never);
});

describe("ONBOARDING_STEPS", () => {
  it("declara os quatro passos na ordem do checklist", () => {
    expect(ONBOARDING_STEPS).toEqual(["account", "categories", "transaction", "budget"]);
  });
});

describe("useCompleteOnboardingStep", () => {
  it("chama POST /auth/onboarding/steps/:step e recarrega o usuário", async () => {
    vi.mocked(api.post).mockResolvedValue(state);
    const { result } = renderHook(() => useCompleteOnboardingStep(), { wrapper: createWrapper() });

    result.current.mutate("account");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/auth/onboarding/steps/account", {});
    expect(refreshUser).toHaveBeenCalled();
  });

  it("não recarrega o usuário quando a chamada falha", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useCompleteOnboardingStep(), { wrapper: createWrapper() });

    result.current.mutate("budget");

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(refreshUser).not.toHaveBeenCalled();
  });
});

describe("useDismissOnboarding", () => {
  it("chama POST /auth/onboarding/dismiss e recarrega o usuário", async () => {
    vi.mocked(api.post).mockResolvedValue({ ...state, dismissedAt: "2026-09-11T10:00:00.000Z" });
    const { result } = renderHook(() => useDismissOnboarding(), { wrapper: createWrapper() });

    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/auth/onboarding/dismiss", {});
    expect(refreshUser).toHaveBeenCalled();
  });
});
