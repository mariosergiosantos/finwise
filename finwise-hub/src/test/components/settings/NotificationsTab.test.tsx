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
  it("mostra só o e-mail com interruptor e os demais canais como \"Em breve\"", () => {
    render(<NotificationsTab />);

    expect(screen.getByText("Notificações")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getAllByText("Em breve")).toHaveLength(3);
    expect(screen.queryByLabelText(/Telefone/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "SMS" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "WhatsApp" })).not.toBeInTheDocument();
  });

  it("mostra skeleton enquanto carrega", () => {
    vi.mocked(useNotificationPreferences).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as any);

    const { container } = render(<NotificationsTab />);
    expect(container.querySelector(".animate-pulse")).toBeTruthy();
  });

  it("começa com o e-mail no estado salvo", () => {
    mockPreferences({ emailEnabled: false });
    render(<NotificationsTab />);

    expect(screen.getByLabelText("E-mail")).not.toBeChecked();
  });

  it("salva o e-mail e mantém os outros canais como estavam gravados", async () => {
    mockPreferences({ phoneNumber: "+5511999999999", smsEnabled: true, whatsappEnabled: true });
    render(<NotificationsTab />);

    await userEvent.click(screen.getByLabelText("E-mail"));
    await userEvent.click(screen.getByRole("button", { name: /salvar/i }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        phoneNumber: "+5511999999999",
        emailEnabled: false,
        smsEnabled: true,
        whatsappEnabled: true,
      }),
    );
  });

  it("não quebra quando a mutation falha (o hook já mostra o erro)", async () => {
    mutateAsync.mockRejectedValueOnce(new Error("falhou"));
    render(<NotificationsTab />);

    await userEvent.click(screen.getByRole("button", { name: /salvar/i }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /salvar/i })).toBeInTheDocument();
  });

  it("desabilita o interruptor e o botão enquanto salva", () => {
    vi.mocked(useUpdateNotificationPreferences).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync,
      isPending: true,
    } as any);
    render(<NotificationsTab />);

    expect(screen.getByLabelText("E-mail")).toBeDisabled();
    expect(screen.getByRole("button", { name: /salvando/i })).toBeDisabled();
  });
});
