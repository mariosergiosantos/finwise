import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { createTestQueryClient, superAdmin } from "@/test/test-utils";
import { AdminAuthProvider, useAdminAuth } from "./useAdminAuth";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const mockedApi = vi.mocked(api);

function AuthConsumer() {
  const { admin, loading, login, logout, refetch } = useAdminAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="email">{admin?.email ?? "none"}</span>
      <button type="button" onClick={() => login("admin@finwise.test", "secret")}>
        login
      </button>
      <button type="button" onClick={() => logout()}>
        logout
      </button>
      <button type="button" onClick={() => refetch()}>
        refetch
      </button>
    </div>
  );
}

function renderAuth() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AdminAuthProvider>
        <AuthConsumer />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe("AdminAuthProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("finishes loading without fetching when there is no token", async () => {
    renderAuth();

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(screen.getByTestId("email")).toHaveTextContent("none");
    expect(mockedApi.get).not.toHaveBeenCalled();
  });

  it("loads the current admin when a token exists", async () => {
    localStorage.setItem("admin-token", "token");
    mockedApi.get.mockResolvedValueOnce(superAdmin);

    renderAuth();

    await waitFor(() => expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email));
    expect(mockedApi.get).toHaveBeenCalledWith("/admin/auth/me");
  });

  it("clears tokens when bootstrap fails", async () => {
    localStorage.setItem("admin-token", "token");
    localStorage.setItem("admin-refresh-token", "refresh");
    mockedApi.get.mockRejectedValueOnce(new Error("unauthorized"));

    renderAuth();

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(localStorage.getItem("admin-token")).toBeNull();
    expect(localStorage.getItem("admin-refresh-token")).toBeNull();
  });

  it("logs in, stores tokens and refetches the admin", async () => {
    mockedApi.post.mockResolvedValueOnce({
      accessToken: "access",
      refreshToken: "refresh",
      admin: superAdmin,
    });
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    renderAuth();

    await act(() => screen.getByText("login").click());

    expect(localStorage.getItem("admin-token")).toBe("access");
    expect(localStorage.getItem("admin-refresh-token")).toBe("refresh");
    expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email);
  });

  it("refetches and logs out even if token revocation fails", async () => {
    localStorage.setItem("admin-refresh-token", "refresh");
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    mockedApi.post.mockRejectedValueOnce(new Error("network"));
    renderAuth();

    await act(() => screen.getByText("refetch").click());
    expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email);

    await act(() => screen.getByText("logout").click());
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/auth/logout", { refreshToken: "refresh" });
    expect(localStorage.getItem("admin-token")).toBeNull();
    expect(screen.getByTestId("email")).toHaveTextContent("none");
  });

  it("reacts to global admin logout events", async () => {
    localStorage.setItem("admin-token", "token");
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email));

    act(() => window.dispatchEvent(new Event("admin-auth:logout")));

    expect(screen.getByTestId("email")).toHaveTextContent("none");
  });
});
