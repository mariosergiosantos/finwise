import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useAccounts,
  useAccountsSummary,
  useCreateAccount,
  useUpdateAccount,
  useArchiveAccount,
  useUnarchiveAccount,
  useDeleteAccount,
  useOwnAccounts,
  ACCOUNT_TYPE_LABELS,
  accountOptionLabel,
} from "@/hooks/useAccounts";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useAuth");

const mockUser = { id: "user-1", email: "test@test.com" };
const mockAccount = {
  id: "a-1",
  userId: "user-1",
  name: "Nubank",
  type: "checking",
  institutionName: null,
  color: null,
  initialBalance: 0,
  archivedAt: null,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
});

describe("useAccounts", () => {
  it("calls GET /accounts with includeArchived=false by default", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useAccounts(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/accounts?includeArchived=false");
  });

  it("calls GET /accounts with includeArchived=true when requested", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useAccounts(true), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/accounts?includeArchived=true");
  });

  it("is gated on user", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    renderHook(() => useAccounts(), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("returns account list", async () => {
    vi.mocked(api.get).mockResolvedValue([mockAccount]);
    const { result } = renderHook(() => useAccounts(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([mockAccount]);
  });
});

describe("useAccountsSummary", () => {
  it("calls GET /accounts/summary", async () => {
    const summary = { totalBalance: 100, accounts: [{ ...mockAccount, balance: 100 }] };
    vi.mocked(api.get).mockResolvedValue(summary);
    const { result } = renderHook(() => useAccountsSummary(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/accounts/summary");
    expect(result.current.data).toEqual(summary);
  });
});

describe("useCreateAccount", () => {
  it("calls POST /accounts", async () => {
    vi.mocked(api.post).mockResolvedValue(mockAccount);
    const { result } = renderHook(() => useCreateAccount(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", type: "checking" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/accounts", { name: "Nubank", type: "checking" });
  });

  it("transitions to error on failure (e.g. limite de plano atingido)", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Limite de 2 contas ativas atingido no plano atual."));
    const { result } = renderHook(() => useCreateAccount(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank" });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateAccount", () => {
  it("calls PUT /accounts/:id", async () => {
    vi.mocked(api.put).mockResolvedValue(mockAccount);
    const { result } = renderHook(() => useUpdateAccount(), { wrapper: createWrapper() });
    result.current.mutate({ id: "a-1", name: "Nubank Pro" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/accounts/a-1", { name: "Nubank Pro" });
  });
});

describe("useArchiveAccount", () => {
  it("calls POST /accounts/:id/archive", async () => {
    vi.mocked(api.post).mockResolvedValue({ ...mockAccount, archivedAt: "2026-01-02" });
    const { result } = renderHook(() => useArchiveAccount(), { wrapper: createWrapper() });
    result.current.mutate("a-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/accounts/a-1/archive", {});
  });
});

describe("useUnarchiveAccount", () => {
  it("calls POST /accounts/:id/unarchive", async () => {
    vi.mocked(api.post).mockResolvedValue(mockAccount);
    const { result } = renderHook(() => useUnarchiveAccount(), { wrapper: createWrapper() });
    result.current.mutate("a-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/accounts/a-1/unarchive", {});
  });
});

describe("useDeleteAccount", () => {
  it("calls DELETE /accounts/:id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteAccount(), { wrapper: createWrapper() });
    result.current.mutate("a-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/accounts/a-1");
  });

  it("transitions to error on failure (e.g. conta com transacoes vinculadas)", async () => {
    vi.mocked(api.delete).mockRejectedValue(new Error("Conta possui transacoes vinculadas."));
    const { result } = renderHook(() => useDeleteAccount(), { wrapper: createWrapper() });
    result.current.mutate("a-1");
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useOwnAccounts", () => {
  it("busca sempre as contas próprias, sem o parâmetro de escopo familiar", async () => {
    vi.mocked(api.get).mockResolvedValue([mockAccount]);

    const { result } = renderHook(() => useOwnAccounts(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/accounts?includeArchived=false");
    expect(result.current.data).toEqual([mockAccount]);
  });
});

describe("accountOptionLabel", () => {
  it("junta nome e tipo para diferenciar contas do mesmo banco", () => {
    expect(accountOptionLabel({ name: "Banco Bradesco", type: "checking" })).toBe("Banco Bradesco | Conta corrente");
    expect(accountOptionLabel({ name: "Banco Bradesco", type: "savings" })).toBe("Banco Bradesco | Poupança");
    expect(accountOptionLabel({ name: "Black", type: "credit_card" })).toBe("Black | Cartão de crédito");
  });

  it("sem tipo conhecido mostra so o nome", () => {
    expect(accountOptionLabel({ name: "Conta X", type: undefined })).toBe("Conta X");
    expect(accountOptionLabel({ name: "Conta X", type: "desconhecido" })).toBe("Conta X");
  });

  it("sem nome devolve vazio (ex.: transacao sem conta)", () => {
    expect(accountOptionLabel({ name: undefined, type: "checking" })).toBe("");
  });
});
