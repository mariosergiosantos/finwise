import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NotificationsTab } from "@/components/settings/NotificationsTab";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/hooks/useNotificationPreferences";

vi.mock("@/hooks/useNotificationPreferences");

const mutateAsync = vi.fn();

function mockPreferences(overrides: Partial<{
  phoneNumber: string | null;
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
  updatedAt: string | null;
}> = {}) {
  vi.mocked(useNotificationPreferences).mockReturnValue({
    data: {
      phoneNumber: null,
      emailEnabled: true,
      smsEnabled: false,
      whatsappEnabled: false,
      pushEnabled: false,
      updatedAt: null,
      ...overrides,
    },
    isLoading: false,
  } as any);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPreferences();
  vi.mocked(useUpdateNotificationPreferences).mockReturnValue({
    mutate: vi.fn(),
    mutateAsync,
    isPending: false,
  } as any);
});

describe("NotificationsTab", () => {
  it("renderiza o card com o campo de telefone e os switches", () => {
    render(<NotificationsTab />);

    expect(screen.getByText("Notificações")).toBeInTheDocument();
    expect(screen.getByLabelText(/Telefone/i)).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByLabelText("SMS")).toBeInTheDocument();
    expect(screen.getByLabelText("WhatsApp")).toBeInTheDocument();
    expect(screen.getByText(/em breve/i)).toBeInTheDocument();
  });

  it("mostra skeleton enquanto carrega", () => {
    vi.mocked(useNotificationPreferences).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as any);

    const { container } = render(<NotificationsTab />);
    expect(container.querySelector(".animate-pulse")).toBeTruthy();
  });

  it("desabilita SMS e WhatsApp quando não há telefone salvo", () => {
    render(<NotificationsTab />);

    expect(screen.getByLabelText("SMS")).toBeDisabled();
    expect(screen.getByLabelText("WhatsApp")).toBeDisabled();
    expect(
      screen.getAllByText(/cadastre e salve um telefone válido/i).length
    ).toBeGreaterThan(0);
  });

  it("habilita SMS e WhatsApp quando já há telefone válido salvo", () => {
    mockPreferences({ phoneNumber: "+5511999999999" });
    render(<NotificationsTab />);

    expect(screen.getByLabelText("SMS")).not.toBeDisabled();
    expect(screen.getByLabelText("WhatsApp")).not.toBeDisabled();
  });

  it("exibe erro amigável e mantém o botão salvar desabilitado para telefone inválido", async () => {
    render(<NotificationsTab />);

    const phoneInput = screen.getByLabelText(/Telefone/i);
    await userEvent.type(phoneInput, "11999999999"); // sem "+"

    expect(
      screen.getByText(/informe um telefone válido no formato internacional/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /salvar/i })).toBeDisabled();
  });

  it("permite salvar com telefone válido e chama a mutation com os dados atuais", async () => {
    render(<NotificationsTab />);

    const phoneInput = screen.getByLabelText(/Telefone/i);
    await userEvent.type(phoneInput, "+5511999999999");

    const saveButton = screen.getByRole("button", { name: /salvar/i });
    await waitFor(() => expect(saveButton).not.toBeDisabled());
    await userEvent.click(saveButton);

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        phoneNumber: "+5511999999999",
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
      })
    );
  });

  it("permite alternar SMS/WhatsApp e salvar quando já há telefone salvo", async () => {
    mockPreferences({ phoneNumber: "+5511999999999" });
    render(<NotificationsTab />);

    await userEvent.click(screen.getByLabelText("SMS"));
    await userEvent.click(screen.getByRole("button", { name: /salvar/i }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        phoneNumber: "+5511999999999",
        emailEnabled: true,
        smsEnabled: true,
        whatsappEnabled: false,
      })
    );
  });

  it("não quebra a tela quando a mutation rejeita (erro tratado pelo hook)", async () => {
    mutateAsync.mockRejectedValueOnce(new Error("Informe um telefone válido."));
    mockPreferences({ phoneNumber: "+5511999999999" });
    render(<NotificationsTab />);

    await userEvent.click(screen.getByRole("button", { name: /salvar/i }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(screen.getByText("Notificações")).toBeInTheDocument();
  });

  it("desabilita os campos enquanto a mutation está em andamento", () => {
    vi.mocked(useUpdateNotificationPreferences).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync,
      isPending: true,
    } as any);
    render(<NotificationsTab />);

    expect(screen.getByLabelText(/Telefone/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /salvando/i })).toBeDisabled();
  });
});
