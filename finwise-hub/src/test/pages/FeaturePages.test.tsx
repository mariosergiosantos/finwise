import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import FeaturePage from "@/pages/features/FeaturePage";
import FeaturesIndex from "@/pages/features/FeaturesIndex";
import { FEATURE_PAGES, featurePath } from "@/content/feature-pages";

vi.spyOn(console, "error").mockImplementation(() => undefined);

function renderFeature(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/funcionalidades/:slug" element={<FeaturePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("FeaturePage", () => {
  it.each(FEATURE_PAGES.map((page) => [page.slug, page] as const))("%s: um h1, seções, FAQ e CTA", (_slug, page) => {
    renderFeature(featurePath(page.slug));

    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(page.h1);

    for (const section of page.sections) {
      expect(screen.getByRole("heading", { level: 2, name: section.heading })).toBeInTheDocument();
    }
    for (const { answer } of page.faq) expect(screen.getByText(answer)).toBeInTheDocument();
    expect(screen.getByText(page.availability)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /começar grátis/i })[0]).toHaveAttribute("href", "/auth?tab=register");
  });

  it("mostra a trilha de navegação até a página atual", () => {
    renderFeature("/funcionalidades/controle-de-gastos");
    const trail = screen.getByRole("navigation", { name: "Trilha de navegação" });
    expect(within(trail).getByRole("link", { name: "Início" })).toHaveAttribute("href", "/");
    expect(within(trail).getByRole("link", { name: "Funcionalidades" })).toHaveAttribute("href", "/funcionalidades");
    expect(within(trail).getByText("Controle de gastos")).toHaveAttribute("aria-current", "page");
  });

  it("linka as funcionalidades relacionadas", () => {
    renderFeature("/funcionalidades/controle-de-gastos");
    const section = screen.getByRole("heading", { level: 2, name: "Outras funcionalidades" }).closest("section")!;
    expect(within(section).getByRole("link", { name: "Orçamento pessoal" })).toHaveAttribute(
      "href",
      "/funcionalidades/orcamento-pessoal",
    );
  });

  it("slug inexistente mostra a página 404", () => {
    renderFeature("/funcionalidades/nao-existe");
    expect(screen.getByText("404")).toBeInTheDocument();
    expect(screen.getByText(/página não encontrada/i)).toBeInTheDocument();
  });
});

describe("FeaturesIndex", () => {
  it("um h1 e um link para cada funcionalidade", () => {
    render(
      <MemoryRouter initialEntries={["/funcionalidades"]}>
        <FeaturesIndex />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    for (const page of FEATURE_PAGES) {
      expect(screen.getByRole("link", { name: page.h1 })).toHaveAttribute("href", featurePath(page.slug));
    }
  });
});
