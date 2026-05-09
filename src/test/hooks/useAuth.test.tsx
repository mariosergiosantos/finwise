import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe("AuthProvider — initial state", () => {
  it("starts with loading=true before /auth/me resolves", () => {
    localStorage.setItem("finwise-token", "any-token");
    vi.mocked(api.get).mockReturnValue(new Promise(() => {})); // never resolves
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(true);
  });

  it("sets loading=false and user=null when no token in localStorage", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it("restores user from valid token on mount", async () => {
    localStorage.setItem("finwise-token", "valid-token");
    const mockUser = { id: "1", email: "test@test.com" };
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toEqual(mockUser);
  });

  it("clears tokens and sets user=null when /auth/me fails", async () => {
    localStorage.setItem("finwise-token", "bad-token");
    localStorage.setItem("finwise-refresh-token", "bad-refresh");
    vi.mocked(api.get).mockRejectedValue(new Error("Unauthorized"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem("finwise-token")).toBeNull();
    expect(localStorage.getItem("finwise-refresh-token")).toBeNull();
  });
});

describe("signIn", () => {
  it("saves tokens to localStorage and sets user", async () => {
    const mockUser = { id: "1", email: "user@test.com" };
    vi.mocked(api.post).mockResolvedValue({ token: "tok", refreshToken: "ref" });
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signIn({ email: "user@test.com", password: "secret" });
    });

    expect(localStorage.getItem("finwise-token")).toBe("tok");
    expect(localStorage.getItem("finwise-refresh-token")).toBe("ref");
    expect(result.current.user).toEqual(mockUser);
  });

  it("propagates error when credentials are wrong", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Invalid credentials"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await expect(
      act(async () => {
        await result.current.signIn({ email: "x@x.com", password: "wrong" });
      })
    ).rejects.toThrow("Invalid credentials");
  });
});

describe("signUp", () => {
  it("saves tokens and sets user after registration", async () => {
    const mockUser = { id: "2", email: "new@test.com" };
    vi.mocked(api.post).mockResolvedValue({ token: "tok2", refreshToken: "ref2" });
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signUp({ email: "new@test.com", password: "pass" });
    });

    expect(localStorage.getItem("finwise-token")).toBe("tok2");
    expect(result.current.user).toEqual(mockUser);
  });
});

describe("signOut", () => {
  it("calls /auth/logout, removes tokens, and clears user", async () => {
    localStorage.setItem("finwise-token", "tok");
    localStorage.setItem("finwise-refresh-token", "ref");
    const mockUser = { id: "1", email: "u@t.com" };
    vi.mocked(api.get).mockResolvedValue(mockUser);
    vi.mocked(api.post).mockResolvedValue({});

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    await act(async () => {
      await result.current.signOut();
    });

    expect(result.current.user).toBeNull();
    expect(localStorage.getItem("finwise-token")).toBeNull();
    expect(localStorage.getItem("finwise-refresh-token")).toBeNull();
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/auth/logout", expect.anything());
  });

  it("still clears user even when logout endpoint throws", async () => {
    localStorage.setItem("finwise-token", "tok");
    localStorage.setItem("finwise-refresh-token", "ref");
    const mockUser = { id: "1", email: "u@t.com" };
    vi.mocked(api.get).mockResolvedValue(mockUser);
    vi.mocked(api.post).mockRejectedValue(new Error("network error"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    await act(async () => {
      await result.current.signOut();
    });

    expect(result.current.user).toBeNull();
  });
});

describe("auth:logout event", () => {
  it("clears user when event is dispatched", async () => {
    localStorage.setItem("finwise-token", "tok");
    const mockUser = { id: "1", email: "u@t.com" };
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    act(() => {
      window.dispatchEvent(new Event("auth:logout"));
    });

    expect(result.current.user).toBeNull();
  });
});
