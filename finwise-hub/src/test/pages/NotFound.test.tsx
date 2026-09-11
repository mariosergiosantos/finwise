import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import NotFound from "@/pages/NotFound";

function renderNotFound(path = "/non-existent") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <NotFound />
    </MemoryRouter>
  );
}

describe("NotFound page", () => {
  it("renders the 404 heading", () => {
    renderNotFound();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("404");
  });

  it("renders the 'Page not found' message", () => {
    renderNotFound();
    expect(screen.getByText(/página não encontrada/i)).toBeInTheDocument();
  });

  it("renders a link back to home", () => {
    renderNotFound();
    const homeLink = screen.getByRole("link", { name: /voltar para a página inicial/i });
    expect(homeLink).toBeInTheDocument();
    expect(homeLink).toHaveAttribute("href", "/");
  });
});
