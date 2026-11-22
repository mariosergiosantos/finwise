import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useGoals,
  useGoalsSummary,
  useGoal,
  useCreateGoal,
  useUpdateGoal,
  useCompleteGoal,
  useArchiveGoal,
  useUnarchiveGoal,
  useDeleteGoal,
  useAddContribution,
  useDeleteContribution,
} from "@/hooks/useGoals";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useAuth");

const mockUser = { id: "user-1", email: "test@test.com" };
const mockGoal = {
  id: "g-1",
  userId: "user-1",
  name: "Reserva de emergência",
  description: null,
  type: "savings",
  targetAmount: 10000,
  startDate: "2026-01-01",
  targetDate: "2026-12-31",
  accountId: null,
  categoryId: null,
  color: null,
  icon: null,
  status: "active",
  completedAt: null,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  currentAmount: 0,
  percentage: 0,
  remainingAmount: 10000,
  daysRemaining: 100,
  isOverdue: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
});

describe("useGoals", () => {
  it("calls GET /goals with includeArchived=false by default", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useGoals(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/goals?includeArchived=false");
  });

  it("calls GET /goals with status filter when informed", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useGoals("completed"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/goals?status=completed&includeArchived=false");
  });

  it("is gated on user", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    renderHook(() => useGoals(), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("returns goal list", async () => {
    vi.mocked(api.get).mockResolvedValue([mockGoal]);
    const { result } = renderHook(() => useGoals(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([mockGoal]);
  });
});

describe("useGoalsSummary", () => {
  it("calls GET /goals/summary", async () => {
    const summary = { totalGoals: 1, activeCount: 1, completedCount: 0, totalCurrentAmount: 0, totalTargetAmount: 10000, goals: [mockGoal] };
    vi.mocked(api.get).mockResolvedValue(summary);
    const { result } = renderHook(() => useGoalsSummary(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/goals/summary");
    expect(result.current.data).toEqual(summary);
  });
});

describe("useGoal", () => {
  it("calls GET /goals/:id when id is provided", async () => {
    vi.mocked(api.get).mockResolvedValue({ ...mockGoal, contributions: [] });
    const { result } = renderHook(() => useGoal("g-1"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/goals/g-1");
  });

  it("is gated on id", () => {
    renderHook(() => useGoal(undefined), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });
});

describe("useCreateGoal", () => {
  it("calls POST /goals", async () => {
    vi.mocked(api.post).mockResolvedValue(mockGoal);
    const { result } = renderHook(() => useCreateGoal(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Reserva", targetAmount: 10000 });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/goals", { name: "Reserva", targetAmount: 10000 });
  });

  it("transitions to error on failure (e.g. limite de plano atingido)", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Limite de 2 metas ativas atingido no plano atual."));
    const { result } = renderHook(() => useCreateGoal(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Reserva", targetAmount: 10000 });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateGoal", () => {
  it("calls PUT /goals/:id", async () => {
    vi.mocked(api.put).mockResolvedValue(mockGoal);
    const { result } = renderHook(() => useUpdateGoal(), { wrapper: createWrapper() });
    result.current.mutate({ id: "g-1", name: "Nova reserva" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/goals/g-1", { name: "Nova reserva" });
  });
});

describe("useCompleteGoal", () => {
  it("calls POST /goals/:id/complete", async () => {
    vi.mocked(api.post).mockResolvedValue({ ...mockGoal, status: "completed" });
    const { result } = renderHook(() => useCompleteGoal(), { wrapper: createWrapper() });
    result.current.mutate("g-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/goals/g-1/complete", {});
  });
});

describe("useArchiveGoal", () => {
  it("calls POST /goals/:id/archive", async () => {
    vi.mocked(api.post).mockResolvedValue({ ...mockGoal, status: "archived" });
    const { result } = renderHook(() => useArchiveGoal(), { wrapper: createWrapper() });
    result.current.mutate("g-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/goals/g-1/archive", {});
  });
});

describe("useUnarchiveGoal", () => {
  it("calls POST /goals/:id/unarchive", async () => {
    vi.mocked(api.post).mockResolvedValue(mockGoal);
    const { result } = renderHook(() => useUnarchiveGoal(), { wrapper: createWrapper() });
    result.current.mutate("g-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/goals/g-1/unarchive", {});
  });
});

describe("useDeleteGoal", () => {
  it("calls DELETE /goals/:id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteGoal(), { wrapper: createWrapper() });
    result.current.mutate("g-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/goals/g-1");
  });
});

describe("useAddContribution", () => {
  it("calls POST /goals/:id/contributions", async () => {
    vi.mocked(api.post).mockResolvedValue({ contribution: { id: "c-1" }, goal: mockGoal });
    const { result } = renderHook(() => useAddContribution(), { wrapper: createWrapper() });
    result.current.mutate({ goalId: "g-1", amount: 500 });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/goals/g-1/contributions", { amount: 500 });
  });

  it("envia fromAccountId quando o aporte tem conta de origem", async () => {
    vi.mocked(api.post).mockResolvedValue({ contribution: { id: "c-1" }, goal: mockGoal, transferGroupId: "tg-1" });
    const { result } = renderHook(() => useAddContribution(), { wrapper: createWrapper() });
    result.current.mutate({ goalId: "g-1", amount: 500, fromAccountId: "acc-1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/goals/g-1/contributions", { amount: 500, fromAccountId: "acc-1" });
  });

  it("atualiza também contas e transações, porque o aporte pode mover saldo", async () => {
    vi.mocked(api.post).mockResolvedValue({ contribution: { id: "c-1" }, goal: mockGoal });
    const wrapper = createWrapper();
    const { result } = renderHook(() => ({ add: useAddContribution(), qc: useQueryClient() }), { wrapper });
    const spy = vi.spyOn(result.current.qc, "invalidateQueries");

    result.current.add.mutate({ goalId: "g-1", amount: 500, fromAccountId: "acc-1" });
    await waitFor(() => expect(result.current.add.isSuccess).toBe(true));

    const keys = spy.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["goals", "goals-summary", "accounts", "accounts-summary", "transactions", "transactions-summary", "dashboard"]));
  });

  it("atualiza a Análise, porque o aporte entra no Futuro (PLAN-04)", async () => {
    vi.mocked(api.post).mockResolvedValue({ contribution: { id: "c-1" }, goal: mockGoal });
    const { result } = renderHook(() => ({ add: useAddContribution(), qc: useQueryClient() }), { wrapper: createWrapper() });
    const spy = vi.spyOn(result.current.qc, "invalidateQueries");

    result.current.add.mutate({ goalId: "g-1", amount: 500 });
    await waitFor(() => expect(result.current.add.isSuccess).toBe(true));

    const keys = spy.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["analytics-overview", "financial-rule"]));
  });

  it("transitions to error on failure (e.g. meta de progresso derivado)", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Esta meta calcula o progresso automaticamente."));
    const { result } = renderHook(() => useAddContribution(), { wrapper: createWrapper() });
    result.current.mutate({ goalId: "g-1", amount: 500 });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useDeleteContribution", () => {
  it("calls DELETE /goals/:id/contributions/:contributionId", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteContribution(), { wrapper: createWrapper() });
    result.current.mutate({ goalId: "g-1", contributionId: "c-1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/goals/g-1/contributions/c-1");
  });

  it("excluir o aporte atualiza contas e transações (o movimento gerado também sai)", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => ({ del: useDeleteContribution(), qc: useQueryClient() }), { wrapper: createWrapper() });
    const spy = vi.spyOn(result.current.qc, "invalidateQueries");

    result.current.del.mutate({ goalId: "g-1", contributionId: "c-1" });
    await waitFor(() => expect(result.current.del.isSuccess).toBe(true));

    const keys = spy.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["accounts", "transactions", "analytics-overview", "financial-rule"]));
  });
});
