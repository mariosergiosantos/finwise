import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Help from "@/pages/Help";
import { useAuth } from "@/hooks/useAuth";
import { HELP_SECTIONS } from "@/content/help";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div data-testid="layout" data-title={title}>{children}</div>
  ),
}));
vi.mock("@/hooks/useAuth");

function renderPage() {
  return render(
    <MemoryRouter>
      <Help />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "maria@test.com" }, loading: false } as never);
});

afterEach(() => vi.unstubAllEnvs());

describe("Help", () => {
  it("lista as seções e as perguntas da central de ajuda", () => {
    renderPage();

    expect(screen.getByTestId("layout")).toHaveAttribute("data-title", "Ajuda");
    for (const section of HELP_SECTIONS) {
      expect(screen.getByRole("heading", { name: section.title })).toBeInTheDocument();
      for (const topic of section.topics) {
        expect(screen.getByRole("button", { name: topic.question })).toBeInTheDocument();
      }
    }
  });

  it("abre a resposta ao clicar na pergunta", async () => {
    renderPage();
    const topic = HELP_SECTIONS[0].topics[0];

    expect(screen.queryByText(topic.answer[0])).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: topic.question }));

    expect(await screen.findByText(topic.answer[0])).toBeInTheDocument();
  });

  it("sem e-mail de suporte configurado não mostra o cartão de contato", () => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", "");
    renderPage();

    expect(screen.queryByText("Não encontrou o que procurava?")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /falar com o suporte/i })).not.toBeInTheDocument();
  });

  it("com e-mail de suporte configurado mostra o contato, já com a conta no corpo da mensagem", () => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", "ajuda@finwise.com.br");
    renderPage();

    const link = screen.getByRole("link", { name: /falar com o suporte/i });
    expect(link.getAttribute("href")).toContain("mailto:ajuda@finwise.com.br?subject=");
    expect(decodeURIComponent(link.getAttribute("href") ?? "")).toContain("Conta: maria@test.com");
    expect(screen.getByText("ajuda@finwise.com.br")).toBeInTheDocument();
  });
});
