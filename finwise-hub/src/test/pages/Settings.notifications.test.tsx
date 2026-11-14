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

const mockUser = { id: "u1", email: "notif@test.com", profile: { displayName: "Notif User" } };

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
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    refreshUser: vi.fn(),
  });
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/auth/me/notification-preferences") {
      return {
        phoneNumber: null,
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: null,
      };
    }
    return {};
  });
});

describe("Settings — aba Notificações", () => {
  it("renderiza a aba Notificações na lista de tabs", () => {
    renderSettings();
    expect(screen.getByRole("tab", { name: /notifica/i })).toBeInTheDocument();
  });

  it("carrega as preferências e mostra só o e-mail como canal ativo", async () => {
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /notifica/i }));

    expect(await screen.findByLabelText("E-mail")).toBeInTheDocument();
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("/auth/me/notification-preferences")
    );
  });

  it("mostra SMS, WhatsApp e Push como \"Em breve\", sem interruptor nem campo de telefone", async () => {
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /notifica/i }));

    await screen.findByLabelText("E-mail");
    expect(screen.getByText("SMS")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp")).toBeInTheDocument();
    expect(screen.getByText("Push")).toBeInTheDocument();
    expect(screen.getAllByText("Em breve")).toHaveLength(3);
    expect(screen.queryByLabelText("SMS")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("WhatsApp")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Telefone/i)).not.toBeInTheDocument();
  });

  it("salva a preferência de e-mail preservando o que já estava gravado nos outros canais", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/auth/me/notification-preferences") {
        return {
          phoneNumber: "+5511999999999",
          emailEnabled: true,
          smsEnabled: true,
          whatsappEnabled: false,
          pushEnabled: false,
          updatedAt: null,
        };
      }
      return {};
    });
    vi.mocked(api.put).mockResolvedValue({});

    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /notifica/i }));

    await userEvent.click(await screen.findByLabelText("E-mail"));
    await userEvent.click(screen.getByRole("button", { name: /salvar/i }));

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith("/auth/me/notification-preferences", {
        phoneNumber: "+5511999999999",
        emailEnabled: false,
        smsEnabled: true,
        whatsappEnabled: false,
      })
    );
  });
});
