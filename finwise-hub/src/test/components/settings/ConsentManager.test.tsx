import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConsentManager } from "@/components/settings/ConsentManager";
import { useConsents, useUpdateConsents } from "@/hooks/usePrivacy";

vi.mock("@/hooks/usePrivacy");

const mutate = vi.fn();

function mockConsents(overrides: Record<string, boolean> = {}) {
  vi.mocked(useConsents).mockReturnValue({
    data: {
      cookiesFunctional: true,
      cookiesAnalytics: false,
      marketingEmails: true,
      aiProcessing: true,
      openFinance: true,
      ...overrides,
    },
    isLoading: false,
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockConsents();
  vi.mocked(useUpdateConsents).mockReturnValue({ mutate, isPending: false } as never);
});

const openFinanceSwitch = () => screen.getByRole("switch", { name: /conexão com bancos/i });

describe("ConsentManager — desligar a conexão com bancos", () => {
  // Retirar o consentimento de Open Finance desconecta todos os bancos de uma vez. Antes, um toque
  // no switch já fazia isso, sem perguntar.
  it("pede confirmação antes de desligar e diz o que acontece", async () => {
    render(<ConsentManager />);

    await userEvent.click(openFinanceSwitch());

    expect(mutate).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/todos os bancos conectados serão desconectados/i);
    expect(dialog).toHaveTextContent(/histórico já trazido é mantido/i);
    expect(dialog).toHaveTextContent(/conectar cada banco de novo/i);
  });

  it("cancelar mantém o consentimento ligado e não envia nada", async () => {
    render(<ConsentManager />);
    await userEvent.click(openFinanceSwitch());

    await userEvent.click(await screen.findByRole("button", { name: /cancelar/i }));

    expect(mutate).not.toHaveBeenCalled();
    expect(openFinanceSwitch()).toBeChecked();
  });

  it("confirmar desliga só o Open Finance", async () => {
    render(<ConsentManager />);
    await userEvent.click(openFinanceSwitch());

    await userEvent.click(await screen.findByRole("button", { name: /desligar e desconectar/i }));

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith({ openFinance: false });
  });

  it("ligar o Open Finance não pede confirmação", async () => {
    mockConsents({ openFinance: false });
    render(<ConsentManager />);

    await userEvent.click(openFinanceSwitch());

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mutate).toHaveBeenCalledWith({ openFinance: true });
  });

  it("os outros consentimentos continuam valendo na hora, sem confirmação", async () => {
    render(<ConsentManager />);

    await userEvent.click(screen.getByRole("switch", { name: /comunicações de marketing/i }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mutate).toHaveBeenCalledWith({ marketingEmails: false });
  });
});
