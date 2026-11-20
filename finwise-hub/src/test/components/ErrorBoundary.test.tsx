import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";

function Boom({ explode }: { explode: boolean }) {
  if (explode) throw new Error("falhou ao renderizar");
  return <p>tudo certo</p>;
}

afterEach(() => vi.restoreAllMocks());

describe("ErrorBoundary", () => {
  // Antes um erro de renderização derrubava o app inteiro numa tela branca.
  it("mostra uma tela de erro em vez de deixar a página em branco", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MemoryRouter><ErrorBoundary><Boom explode /></ErrorBoundary></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/algo deu errado/i);
    expect(screen.getByRole("button", { name: /recarregar a página/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /voltar ao início/i })).toHaveAttribute("href", "/dashboard");
  });

  it("não mostra o texto técnico do erro ao usuário", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MemoryRouter><ErrorBoundary><Boom explode /></ErrorBoundary></MemoryRouter>);

    expect(screen.queryByText(/falhou ao renderizar/)).toBeNull();
  });

  it("sem erro, só renderiza o conteúdo", () => {
    render(<MemoryRouter><ErrorBoundary><Boom explode={false} /></ErrorBoundary></MemoryRouter>);

    expect(screen.getByText("tudo certo")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("'Tentar de novo' limpa o erro e tenta renderizar outra vez", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let explode = true;
    function Flaky() {
      return <Boom explode={explode} />;
    }
    render(<MemoryRouter><ErrorBoundary><Flaky /></ErrorBoundary></MemoryRouter>);
    expect(screen.getByRole("alert")).toBeInTheDocument();

    explode = false;
    await userEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));

    expect(screen.getByText("tudo certo")).toBeInTheDocument();
  });

  it("trocar de página (resetKey) limpa o erro", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(<MemoryRouter><ErrorBoundary resetKey="/a"><Boom explode /></ErrorBoundary></MemoryRouter>);
    expect(screen.getByRole("alert")).toBeInTheDocument();

    rerender(<MemoryRouter><ErrorBoundary resetKey="/b"><Boom explode={false} /></ErrorBoundary></MemoryRouter>);

    expect(screen.getByText("tudo certo")).toBeInTheDocument();
  });
});
