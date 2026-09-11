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

  it("carrega as preferências e mostra os campos ao abrir a aba", async () => {
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /notifica/i }));

    expect(await screen.findByLabelText(/Telefone/i)).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByLabelText("SMS")).toBeInTheDocument();
    expect(screen.getByLabelText("WhatsApp")).toBeInTheDocument();
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("/auth/me/notification-preferences")
    );
  });

  it("SMS/WhatsApp ficam desabilitados sem telefone salvo", async () => {
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /notifica/i }));

    await screen.findByLabelText(/Telefone/i);
    expect(screen.getByLabelText("SMS")).toBeDisabled();
    expect(screen.getByLabelText("WhatsApp")).toBeDisabled();
  });

  it("permite digitar um telefone válido e salvar as preferências", async () => {
    vi.mocked(api.put).mockResolvedValue({
      phoneNumber: "+5511999999999",
      emailEnabled: true,
      smsEnabled: false,
      whatsappEnabled: false,
      pushEnabled: false,
      updatedAt: "2026-09-11T00:00:00.000Z",
    });

    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: /notifica/i }));

    const phoneInput = await screen.findByLabelText(/Telefone/i);
    await userEvent.type(phoneInput, "+5511999999999");

    const saveButton = screen.getByRole("button", { name: /salvar/i });
    await waitFor(() => expect(saveButton).not.toBeDisabled());
    await userEvent.click(saveButton);

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith("/auth/me/notification-preferences", {
        phoneNumber: "+5511999999999",
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
      })
    );
  });
});
