import { describe, expect, it } from "vitest";
import { renderAppShellHead, renderNotFound, renderPublicPages, renderRoute, renderSitemap } from "@/prerender/entry";
import { PUBLIC_PAGES } from "@/seo/public-pages";
import { SITE_URL_PLACEHOLDER } from "@/lib/seo";

describe("pré-renderização", () => {
  const pages = renderPublicPages();

  it("gera todas as páginas públicas, cada uma com exatamente um h1", () => {
    expect(pages.map((page) => page.path)).toEqual(PUBLIC_PAGES.map((page) => page.path));
    for (const page of pages) {
      expect(page.body.match(/<h1[\s>]/g), page.path).toHaveLength(1);
      expect(page.body, page.path).not.toContain(">404<");
    }
  });

  it("o head usa o marcador de URL e o canonical da própria página", () => {
    const termos = pages.find((page) => page.path === "/termos")!;
    expect(termos.head).toContain(`<link rel="canonical" href="${SITE_URL_PLACEHOLDER}/termos" />`);
  });

  it("a home sai com os planos estáticos e as respostas do FAQ no HTML", () => {
    const home = pages.find((page) => page.path === "/")!;
    expect(home.body).toContain("Gratuito");
    expect(home.body).toContain("O plano gratuito é permanente e não expira");
  });

  it("rota desconhecida renderiza o 404", () => {
    expect(renderRoute("/nao-existe")).toContain("404");
    const notFound = renderNotFound();
    expect(notFound.head).toContain("noindex");
    expect(notFound.body).toContain("Página não encontrada");
  });

  it("shell do app e sitemap", () => {
    expect(renderAppShellHead()).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(renderSitemap()).toContain(`<loc>${SITE_URL_PLACEHOLDER}/</loc>`);
  });
});
