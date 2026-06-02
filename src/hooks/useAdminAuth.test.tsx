import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken, tryRefresh } from "@/lib/api";
import { createTestQueryClient, superAdmin } from "@/test/test-utils";
import { AdminAuthProvider, useAdminAuth } from "./useAdminAuth";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  setAccessToken: vi.fn(),
  tryRefresh: vi.fn(),
}));

const mockedApi = vi.mocked(api);
const mockedTryRefresh = vi.mocked(tryRefresh);
const mockedSetAccessToken = vi.mocked(setAccessToken);

function AuthConsumer() {
  const { admin, loading, login, logout, refetch } = useAdminAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="email">{admin?.email ?? "none"}</span>
      <button type="button" onClick={() => login("admin@finwise.test", "secret")}>login</button>
      <button type="button" onClick={() => logout()}>logout</button>
      <button type="button" onClick={() => refetch()}>refetch</button>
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
    mockedTryRefresh.mockResolvedValue(null);
  });

  it("finaliza loading sem fetchs quando tryRefresh retorna null", async () => {
    renderAuth();

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(screen.getByTestId("email")).toHaveTextContent("none");
    expect(mockedApi.get).not.toHaveBeenCalled();
  });

  it("carrega admin quando tryRefresh retorna token", async () => {
    mockedTryRefresh.mockResolvedValue("valid-token");
    mockedApi.get.mockResolvedValueOnce(superAdmin);

    renderAuth();

    await waitFor(() => expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email));
    expect(mockedApi.get).toHaveBeenCalledWith("/admin/auth/me");
  });

  it("limpa token quando bootstrap falha após refresh", async () => {
    mockedTryRefresh.mockResolvedValue("token");
    mockedApi.get.mockRejectedValueOnce(new Error("unauthorized"));

    renderAuth();

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
    expect(localStorage.getItem("admin-token")).toBeNull();
  });

  it("faz login, chama setAccessToken e carrega admin", async () => {
    mockedApi.post.mockResolvedValueOnce({ accessToken: "access", admin: superAdmin });
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    renderAuth();

    await act(() => screen.getByText("login").click());

    expect(mockedSetAccessToken).toHaveBeenCalledWith("access");
    expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email);
    expect(localStorage.getItem("admin-token")).toBeNull();
    expect(localStorage.getItem("admin-refresh-token")).toBeNull();
  });

  it("faz logout, chama setAccessToken(null) e limpa admin", async () => {
    mockedTryRefresh.mockResolvedValue("tok");
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    mockedApi.post.mockRejectedValueOnce(new Error("network"));
    renderAuth();

    await waitFor(() => expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email));

    await act(() => screen.getByText("logout").click());

    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
    expect(screen.getByTestId("email")).toHaveTextContent("none");
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/auth/logout", {});
  });

  it("reage ao evento global admin-auth:logout", async () => {
    mockedTryRefresh.mockResolvedValue("tok");
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email));

    act(() => window.dispatchEvent(new Event("admin-auth:logout")));

    expect(screen.getByTestId("email")).toHaveTextContent("none");
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
  });
});
