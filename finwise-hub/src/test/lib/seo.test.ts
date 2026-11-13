import { afterEach, describe, expect, it } from "vitest";
import {
  absoluteUrl,
  applyRouteMeta,
  buildHeadHtml,
  buildSitemap,
  buildStructuredData,
  escapeHtml,
  getRuntimeSiteUrl,
  resolveRouteMeta,
  serializeJsonLd,
  SITE_URL_PLACEHOLDER,
} from "@/lib/seo";
import { HOME_FAQ } from "@/content/faq";
import { FEATURE_PAGES } from "@/content/feature-pages";
import { findPublicPage, PUBLIC_PAGES } from "@/seo/public-pages";

const SITE = "https://app.exemplo.com";

type Graph = { "@context": string; "@graph": Array<Record<string, unknown>> };
const graphOf = (path: string) => (buildStructuredData(findPublicPage(path)!, SITE)[0] as Graph)["@graph"];
const typesOf = (path: string) => graphOf(path).map((node) => node["@type"]);

function resetHead() {
  document.head.innerHTML = "";
  document.title = "";
}

describe("absoluteUrl", () => {
  it("monta a URL sem barra dupla e mantém a barra da raiz", () => {
    expect(absoluteUrl(`${SITE}/`, "/")).toBe(`${SITE}/`);
    expect(absoluteUrl(SITE, "/termos")).toBe(`${SITE}/termos`);
    expect(absoluteUrl(`${SITE}//`, "/termos")).toBe(`${SITE}/termos`);
  });
});

describe("resolveRouteMeta", () => {
  it("página pública: indexável, com canonical e dados estruturados", () => {
    const meta = resolveRouteMeta("/funcionalidades/controle-de-gastos/", SITE);
    expect(meta.indexable).toBe(true);
    expect(meta.canonicalPath).toBe("/funcionalidades/controle-de-gastos");
    expect(meta.title).toMatch(/controle de gastos/i);
    expect(meta.structuredData).toHaveLength(1);
  });

  it("telas do app e de auth: noindex, sem canonical", () => {
    for (const path of ["/dashboard", "/auth", "/esqueci-senha"]) {
      const meta = resolveRouteMeta(path, SITE);
      expect(meta.indexable).toBe(false);
      expect(meta.canonicalPath).toBeNull();
      expect(meta.structuredData).toEqual([]);
    }
    expect(resolveRouteMeta("/auth", SITE).title).toBe("Entrar ou criar conta | FinWise");
    expect(resolveRouteMeta("/dashboard", SITE).title).toBe("FinWise");
  });

  it("rota inexistente recebe o título de página não encontrada", () => {
    expect(resolveRouteMeta("/nao-existe", SITE).title).toBe("Página não encontrada | FinWise");
    expect(resolveRouteMeta("/funcionalidades/inexistente", SITE).indexable).toBe(false);
  });
});

describe("buildStructuredData", () => {
  it("home: organização, site, aplicativo gratuito e FAQ igual ao da tela", () => {
    expect(typesOf("/")).toEqual(["Organization", "WebSite", "SoftwareApplication", "FAQPage"]);
    const app = graphOf("/").find((node) => node["@type"] === "SoftwareApplication")!;
    expect(app.offers).toMatchObject({ price: "0", priceCurrency: "BRL" });
    const faq = graphOf("/").find((node) => node["@type"] === "FAQPage")!;
    expect((faq.mainEntity as Array<{ name: string }>).map((q) => q.name)).toEqual(HOME_FAQ.map((q) => q.question));
  });

  it("não declara avaliações nem notas inventadas", () => {
    const json = JSON.stringify(PUBLIC_PAGES.map((page) => buildStructuredData(page, SITE)));
    expect(json).not.toMatch(/aggregateRating|ratingValue|review/i);
  });

  it("índice de funcionalidades: coleção, trilha e lista com todas as páginas", () => {
    expect(typesOf("/funcionalidades")).toEqual(["CollectionPage", "BreadcrumbList", "ItemList"]);
    const list = graphOf("/funcionalidades").find((node) => node["@type"] === "ItemList")!;
    expect(list.itemListElement).toHaveLength(FEATURE_PAGES.length);
  });

  it("funcionalidade: página, trilha de três níveis e FAQ da própria página", () => {
    const path = "/funcionalidades/metas-financeiras";
    expect(typesOf(path)).toEqual(["WebPage", "BreadcrumbList", "FAQPage"]);
    const trail = graphOf(path).find((node) => node["@type"] === "BreadcrumbList")!;
    expect((trail.itemListElement as Array<{ item: string }>).map((i) => i.item)).toEqual([
      `${SITE}/`,
      `${SITE}/funcionalidades`,
      `${SITE}${path}`,
    ]);
  });

  it("página legal: página e trilha", () => {
    expect(typesOf("/privacidade")).toEqual(["WebPage", "BreadcrumbList"]);
  });
});

describe("serialização segura", () => {
  it("escapa HTML em atributos e `<` no JSON-LD", () => {
    expect(escapeHtml(`a & "b" <c>`)).toBe("a &amp; &quot;b&quot; &lt;c&gt;");
    expect(serializeJsonLd({ text: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});

describe("buildHeadHtml", () => {
  it("página pública: canonical, Open Graph, Twitter e JSON-LD com URL absoluta", () => {
    const head = buildHeadHtml(resolveRouteMeta("/termos", SITE_URL_PLACEHOLDER), SITE_URL_PLACEHOLDER);
    expect(head).toContain(`<link rel="canonical" href="${SITE_URL_PLACEHOLDER}/termos" />`);
    expect(head).toContain(`<meta property="og:image" content="${SITE_URL_PLACEHOLDER}/og-image.png" />`);
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(head).toContain('<script type="application/ld+json" data-seo>');
    expect(head).not.toContain("noindex");
  });

  it("tela do app: só título, descrição e noindex", () => {
    const head = buildHeadHtml(resolveRouteMeta("/dashboard", SITE), SITE);
    expect(head).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(head).not.toContain("canonical");
    expect(head).not.toContain("og:");
  });
});

describe("buildSitemap", () => {
  it("lista todas as páginas públicas com lastmod", () => {
    const xml = buildSitemap(SITE);
    expect(xml.match(/<url>/g)).toHaveLength(PUBLIC_PAGES.length);
    expect(xml).toContain(`<loc>${SITE}/</loc>`);
    expect(xml).toContain(`<loc>${SITE}/funcionalidades/orcamento-pessoal</loc>`);
    expect(xml).toContain("<lastmod>2026-05-14</lastmod>");
    expect(xml).toContain("<priority>1.0</priority>");
  });
});

describe("getRuntimeSiteUrl", () => {
  afterEach(resetHead);

  it("usa o meta site-url substituído pelo nginx, sem barra final", () => {
    document.head.innerHTML = `<meta name="site-url" content="${SITE}/" />`;
    expect(getRuntimeSiteUrl()).toBe(SITE);
  });

  it("com o marcador cru (vite dev) ou sem meta, usa a origem atual", () => {
    document.head.innerHTML = `<meta name="site-url" content="${SITE_URL_PLACEHOLDER}" />`;
    expect(getRuntimeSiteUrl()).toBe(window.location.origin);
    resetHead();
    expect(getRuntimeSiteUrl()).toBe(window.location.origin);
  });
});

describe("applyRouteMeta", () => {
  afterEach(resetHead);

  it("cria as tags da página pública e troca o JSON-LD a cada rota", () => {
    applyRouteMeta(resolveRouteMeta("/", SITE), SITE);
    applyRouteMeta(resolveRouteMeta("/termos", SITE), SITE);

    expect(document.title).toBe("Termos de Uso | FinWise");
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${SITE}/termos`);
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(`${SITE}/termos`);
    expect(document.head.querySelector('meta[name="twitter:title"]')?.getAttribute("content")).toBe(
      "Termos de Uso | FinWise",
    );
    expect(document.head.querySelectorAll('script[type="application/ld+json"][data-seo]')).toHaveLength(1);
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  });

  it("ao entrar numa tela do app, aplica noindex e remove canonical e JSON-LD", () => {
    applyRouteMeta(resolveRouteMeta("/", SITE), SITE);
    applyRouteMeta(resolveRouteMeta("/dashboard", SITE), SITE);

    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0);
  });

  it("ao voltar para uma página pública, tira o noindex", () => {
    applyRouteMeta(resolveRouteMeta("/dashboard", SITE), SITE);
    applyRouteMeta(resolveRouteMeta("/", SITE), SITE);
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${SITE}/`);
  });
});
