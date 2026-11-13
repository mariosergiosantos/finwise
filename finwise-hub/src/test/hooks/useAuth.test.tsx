import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { api, setAccessToken, tryRefresh } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  setAccessToken: vi.fn(),
  tryRefresh: vi.fn(),
}));

const mockedTryRefresh = vi.mocked(tryRefresh);
const mockedSetAccessToken = vi.mocked(setAccessToken);

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
  return { wrapper: Wrapper, queryClient };
}

const wrapper = ({ children }: { children: ReactNode }) => {
  const w = makeWrapper().wrapper;
  return w({ children });
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedTryRefresh.mockResolvedValue(null);
});

describe("AuthProvider — estado inicial", () => {
  it("inicia com loading=true antes de tryRefresh resolver", () => {
    mockedTryRefresh.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(true);
  });

  it("finaliza com loading=false e user=null quando tryRefresh retorna null", async () => {
    mockedTryRefresh.mockResolvedValue(null);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("restaura usuário quando tryRefresh retorna token", async () => {
    const mockUser = { id: "1", email: "test@test.com" };
    mockedTryRefresh.mockResolvedValue("valid-token");
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toEqual(mockUser);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith('/auth/me');
  });

  it("define user=null e limpa token quando /auth/me falha após refresh", async () => {
    mockedTryRefresh.mockResolvedValue("token");
    vi.mocked(api.get).mockRejectedValue(new Error("Unauthorized"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
  });
});

describe("signIn", () => {
  it("chama setAccessToken e define usuário — sem tocar localStorage", async () => {
    const mockUser = { id: "1", email: "user@test.com" };
    vi.mocked(api.post).mockResolvedValue({ token: "tok" });
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signIn({ email: "user@test.com", password: "secret" });
    });

    expect(mockedSetAccessToken).toHaveBeenCalledWith("tok");
    expect(result.current.user).toEqual(mockUser);
    expect(localStorage.getItem("finwise-token")).toBeNull();
    expect(localStorage.getItem("finwise-refresh-token")).toBeNull();
  });

  it("propaga erro quando credenciais são inválidas", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Invalid credentials"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await expect(
      act(async () => { await result.current.signIn({ email: "x@x.com", password: "wrong" }); })
    ).rejects.toThrow("Invalid credentials");
  });
});

describe("signUp", () => {
  it("chama setAccessToken e define usuário após registro", async () => {
    const mockUser = { id: "2", email: "new@test.com" };
    vi.mocked(api.post).mockResolvedValue({ token: "tok2" });
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signUp({ email: "new@test.com", password: "pass" });
    });

    expect(mockedSetAccessToken).toHaveBeenCalledWith("tok2");
    expect(result.current.user).toEqual(mockUser);
  });

  it("encaminha termsAcceptedAt e termsVersion para /auth/register", async () => {
    const mockUser = { id: "3", email: "lgpd@test.com" };
    vi.mocked(api.post).mockResolvedValue({ token: "t" });
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signUp({
        email: "lgpd@test.com",
        password: "secret123",
        termsAcceptedAt: "2026-05-14T10:00:00.000Z",
        termsVersion: "v1",
      });
    });

    expect(vi.mocked(api.post)).toHaveBeenCalledWith(
      "/auth/register",
      expect.objectContaining({ termsAcceptedAt: "2026-05-14T10:00:00.000Z", termsVersion: "v1" })
    );
  });
});

describe("signOut", () => {
  it("chama /auth/logout, limpa token e usuário", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);
    vi.mocked(api.post).mockResolvedValue({});

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    await act(async () => { await result.current.signOut(); });

    expect(result.current.user).toBeNull();
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/auth/logout", {});
    expect(localStorage.getItem("finwise-token")).toBeNull();
  });

  it("limpa usuário mesmo quando logout endpoint lança erro", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);
    vi.mocked(api.post).mockRejectedValue(new Error("network error"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    await act(async () => { await result.current.signOut(); });

    expect(result.current.user).toBeNull();
  });

  it("limpa o React Query cache no signOut", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);
    vi.mocked(api.post).mockResolvedValue({});

    const { wrapper: w, queryClient } = makeWrapper();
    queryClient.setQueryData(["budgets"], [{ id: "b1" }]);

    const { result } = renderHook(() => useAuth(), { wrapper: w });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    await act(async () => { await result.current.signOut(); });

    expect(queryClient.getQueryData(["budgets"])).toBeUndefined();
  });
});

describe("evento auth:logout", () => {
  it("limpa usuário e token quando evento é disparado", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    act(() => { window.dispatchEvent(new Event("auth:logout")); });

    expect(result.current.user).toBeNull();
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
  });

  it("limpa React Query cache no auth:logout", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { wrapper: w, queryClient } = makeWrapper();
    queryClient.setQueryData(["transactions"], [{ id: "tx1" }]);

    const { result } = renderHook(() => useAuth(), { wrapper: w });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    act(() => { window.dispatchEvent(new Event("auth:logout")); });

    expect(queryClient.getQueryData(["transactions"])).toBeUndefined();
  });
});

describe("indício de sessão (finwise-session-hint)", () => {
  beforeEach(() => localStorage.clear());

  it("grava o indício quando a sessão é restaurada e não guarda token nele", async () => {
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue({ id: "1", email: "u@t.com" });

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(localStorage.getItem("finwise-session-hint")).toBe("1");
    expect(localStorage.getItem("finwise-token")).toBeNull();
  });

  it("apaga o indício quando não há sessão para restaurar", async () => {
    localStorage.setItem("finwise-session-hint", "1");
    mockedTryRefresh.mockResolvedValue(null);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(localStorage.getItem("finwise-session-hint")).toBeNull();
  });

  it("apaga o indício quando /auth/me falha após o refresh", async () => {
    localStorage.setItem("finwise-session-hint", "1");
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockRejectedValue(new Error("401"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(localStorage.getItem("finwise-session-hint")).toBeNull();
  });

  it("grava no signIn e no signUp e apaga no signOut e no auth:logout", async () => {
    vi.mocked(api.post).mockResolvedValue({ token: "tok" });
    vi.mocked(api.get).mockResolvedValue({ id: "1", email: "u@t.com" });

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signIn({ email: "u@t.com", password: "x" });
    });
    expect(localStorage.getItem("finwise-session-hint")).toBe("1");

    await act(async () => {
      await result.current.signOut();
    });
    expect(localStorage.getItem("finwise-session-hint")).toBeNull();

    await act(async () => {
      await result.current.signUp({ email: "u@t.com", password: "x" });
    });
    expect(localStorage.getItem("finwise-session-hint")).toBe("1");

    act(() => {
      window.dispatchEvent(new Event("auth:logout"));
    });
    expect(localStorage.getItem("finwise-session-hint")).toBeNull();
  });
});
