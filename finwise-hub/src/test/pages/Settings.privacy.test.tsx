import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import Settings from "@/pages/Settings";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    upload: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const mockUser = { id: "u1", email: "lgpd@test.com", profile: { displayName: "Maria" } };
const mockSignOut = vi.fn();

function renderSettings() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return { ...render(<Settings />, { wrapper: Wrapper }), queryClient };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockNavigate.mockReset();
  mockSignOut.mockReset();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: mockSignOut,
    refreshUser: vi.fn(),
  });
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/me/consents") {
      return {
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
      };
    }
    if (path === "/me/export/requests") {
      return [];
    }
    return {};
  });
});

describe("Settings — aba Privacidade e Dados", () => {
  it("renderiza a aba Privacidade na lista de tabs", () => {
    renderSettings();
    expect(screen.getByRole("tab", { name: /privacidade/i })).toBeInTheDocument();
  });

  it("exibe todos os cards (export, consents, delete, DPO) ao abrir a aba", async () => {
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /privacidade/i }));

    expect(
      await screen.findByRole("heading", { name: /exportar meus dados/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /gerenciar consentimentos/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /excluir minha conta/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /encarregado pelo tratamento/i })).toBeInTheDocument();
  });

  it("não permite excluir a conta sem digitar EXCLUIR", async () => {
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /privacidade/i }));

    const trigger = await screen.findByRole("button", { name: /excluir minha conta/i });
    await userEvent.click(trigger);

    const buttons = await screen.findAllByRole("button", { name: /excluir minha conta/i });
    const confirmBtn = buttons[buttons.length - 1];
    expect(confirmBtn).toBeDisabled();
  });

  it("habilita exclusão quando o usuário digita EXCLUIR e dispara DELETE /me", async () => {
    vi.mocked(api.delete).mockResolvedValue(undefined);
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /privacidade/i }));

    await userEvent.click(await screen.findByRole("button", { name: /excluir minha conta/i }));

    const input = await screen.findByLabelText(/digite/i);
    await userEvent.type(input, "EXCLUIR");

    const buttons = screen.getAllByRole("button", { name: /excluir minha conta/i });
    const confirmBtn = buttons[buttons.length - 1];
    await waitFor(() => expect(confirmBtn).not.toBeDisabled());

    await userEvent.click(confirmBtn);

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/me"));
    await waitFor(() => expect(mockSignOut).toHaveBeenCalled());
    expect(mockNavigate).toHaveBeenCalledWith("/auth", { replace: true });
  });
});
