import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AiConsentNotice } from "@/components/AiConsentNotice";
import { useConsents, useUpdateConsents } from "@/hooks/usePrivacy";

vi.mock("@/hooks/usePrivacy");

const mutate = vi.fn();
const setConsents = (data: unknown) => vi.mocked(useConsents).mockReturnValue({ data } as never);
const renderNotice = (feature: "import" | "insights" | "chat" = "import") =>
  render(<MemoryRouter><AiConsentNotice feature={feature} /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useUpdateConsents).mockReturnValue({ mutate, isPending: false } as never);
});

describe("AiConsentNotice", () => {
  // O consentimento de IA nasce desligado e o único lugar que o pedia era Configurações > Privacidade:
  // quem pagava o plano podia nunca ver a IA funcionar.
  it("com o consentimento desligado, explica o efeito e oferece ativar", async () => {
    setConsents({ aiProcessing: false });
    renderNotice("import");

    const region = screen.getByRole("region", { name: /consentimento de ia/i });
    expect(region).toHaveTextContent(/"Outros"/);
    expect(region).toHaveTextContent(/Configurações/);
    expect(screen.getByRole("link", { name: /política de privacidade/i })).toHaveAttribute("href", "/privacidade");

    await userEvent.click(screen.getByRole("button", { name: /ativar ia/i }));
    expect(mutate).toHaveBeenCalledWith({ aiProcessing: true });
  });

  it.each([
    ["insights", /insights/i],
    ["chat", /chat/i],
  ] as const)("o texto de %s fala do que aquela tela precisa", (feature, text) => {
    setConsents({ aiProcessing: false });
    renderNotice(feature);

    expect(screen.getByRole("region", { name: /consentimento de ia/i })).toHaveTextContent(text);
  });

  it("não aparece com o consentimento ligado", () => {
    setConsents({ aiProcessing: true });
    renderNotice();

    expect(screen.queryByRole("region", { name: /consentimento de ia/i })).toBeNull();
  });

  it("não aparece enquanto o consentimento ainda carrega (não pisca nem pede à toa)", () => {
    setConsents(undefined);
    renderNotice();

    expect(screen.queryByRole("region", { name: /consentimento de ia/i })).toBeNull();
  });

  it("desabilita o botão enquanto ativa", () => {
    setConsents({ aiProcessing: false });
    vi.mocked(useUpdateConsents).mockReturnValue({ mutate, isPending: true } as never);
    renderNotice();

    expect(screen.getByRole("button", { name: /ativando/i })).toBeDisabled();
  });
});
