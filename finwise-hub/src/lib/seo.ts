import { HOME_FAQ, type FaqItem } from "@/content/faq";
import { FEATURE_PAGES, featurePath, getFeaturePage } from "@/content/feature-pages";
import {
  APP_ROUTE_PATHS,
  APP_TITLE,
  FEATURES_INDEX_PAGE,
  HOME_PAGE,
  NOINDEX_TITLES,
  NOT_FOUND_TITLE,
  PUBLIC_PAGES,
  findPublicPage,
  normalizePath,
  type PublicPage,
} from "@/seo/public-pages";

/**
 * Marcador da URL pública nos arquivos gerados no build. A mesma imagem é promovida
 * de staging para produção, então o domínio não pode ficar no bundle: o nginx do
 * container troca o marcador por `$SITE_URL` em tempo de resposta (`sub_filter`).
 */
export const SITE_URL_PLACEHOLDER = "__SITE_URL__";

export const SITE_NAME = "FinWise";
export const OG_IMAGE = { path: "/og-image.png", width: 1200, height: 630, alt: "FinWise: finanças pessoais com IA" };

export interface RouteMeta {
  title: string;
  description: string;
  /** Caminho canônico; `null` em telas que não devem ser indexadas. */
  canonicalPath: string | null;
  indexable: boolean;
  structuredData: object[];
}

export function absoluteUrl(siteUrl: string, path: string): string {
  const base = siteUrl.replace(/\/+$/, "");
  return path === "/" ? `${base}/` : `${base}${path}`;
}

function breadcrumb(siteUrl: string, trail: PublicPage[]): object {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((page, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: page.name,
      item: absoluteUrl(siteUrl, page.path),
    })),
  };
}

function faqPage(siteUrl: string, path: string, items: FaqItem[]): object {
  return {
    "@type": "FAQPage",
    "@id": `${absoluteUrl(siteUrl, path)}#faq`,
    mainEntity: items.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}

function webPage(siteUrl: string, page: PublicPage, type = "WebPage"): object {
  return {
    "@type": type,
    "@id": `${absoluteUrl(siteUrl, page.path)}#webpage`,
    url: absoluteUrl(siteUrl, page.path),
    name: page.title,
    description: page.description,
    inLanguage: "pt-BR",
    isPartOf: { "@id": `${absoluteUrl(siteUrl, "/")}#website` },
    dateModified: page.updatedAt,
  };
}

/**
 * Dados estruturados (schema.org) da página. Regra: só o que é verdade e visível na
 * página. Nada de avaliações, selos ou dados da empresa que não existam.
 */
export function buildStructuredData(page: PublicPage, siteUrl: string): object[] {
  const home = absoluteUrl(siteUrl, "/");
  const graph: object[] = [];

  if (page.kind === "home") {
    graph.push(
      {
        "@type": "Organization",
        "@id": `${home}#organization`,
        name: SITE_NAME,
        url: home,
        logo: absoluteUrl(siteUrl, "/icon-512.png"),
      },
      {
        "@type": "WebSite",
        "@id": `${home}#website`,
        name: SITE_NAME,
        url: home,
        inLanguage: "pt-BR",
        publisher: { "@id": `${home}#organization` },
      },
      {
        "@type": "SoftwareApplication",
        name: SITE_NAME,
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        url: home,
        description: page.description,
        inLanguage: "pt-BR",
        publisher: { "@id": `${home}#organization` },
        offers: { "@type": "Offer", name: "Plano gratuito", price: "0", priceCurrency: "BRL" },
      },
      faqPage(siteUrl, page.path, HOME_FAQ),
    );
    return [{ "@context": "https://schema.org", "@graph": graph }];
  }

  if (page.kind === "features-index") {
    graph.push(webPage(siteUrl, page, "CollectionPage"), breadcrumb(siteUrl, [HOME_PAGE, page]), {
      "@type": "ItemList",
      itemListElement: FEATURE_PAGES.map((feature, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: feature.name,
        url: absoluteUrl(siteUrl, featurePath(feature.slug)),
      })),
    });
  } else if (page.kind === "feature") {
    const feature = getFeaturePage(page.path.split("/").pop());
    graph.push(webPage(siteUrl, page), breadcrumb(siteUrl, [HOME_PAGE, FEATURES_INDEX_PAGE, page]));
    if (feature) graph.push(faqPage(siteUrl, page.path, feature.faq));
  } else {
    graph.push(webPage(siteUrl, page), breadcrumb(siteUrl, [HOME_PAGE, page]));
  }

  return [{ "@context": "https://schema.org", "@graph": graph }];
}

/** Metadados de qualquer rota do SPA: páginas públicas indexáveis, o resto com `noindex`. */
export function resolveRouteMeta(pathname: string, siteUrl: string): RouteMeta {
  const page = findPublicPage(pathname);
  if (page) {
    return {
      title: page.title,
      description: page.description,
      canonicalPath: page.path,
      indexable: true,
      structuredData: buildStructuredData(page, siteUrl),
    };
  }

  const path = normalizePath(pathname);
  return {
    title: NOINDEX_TITLES[path] ?? (APP_ROUTE_PATHS.includes(path) ? APP_TITLE : NOT_FOUND_TITLE),
    description: HOME_PAGE.description,
    canonicalPath: null,
    indexable: false,
    structuredData: [],
  };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** JSON-LD seguro dentro de `<script>`: `<` escapado impede fechar a tag. */
export function serializeJsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Tags de `<head>` de uma rota, para a pré-renderização. */
export function buildHeadHtml(meta: RouteMeta, siteUrl: string): string {
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  const lines = [`<title>${title}</title>`, `<meta name="description" content="${description}" />`];

  if (!meta.indexable || !meta.canonicalPath) {
    lines.push(`<meta name="robots" content="noindex, nofollow" />`);
    return lines.join("\n    ");
  }

  const url = escapeHtml(absoluteUrl(siteUrl, meta.canonicalPath));
  const image = escapeHtml(absoluteUrl(siteUrl, OG_IMAGE.path));
  lines.push(
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="pt_BR" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="${OG_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(OG_IMAGE.alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    ...meta.structuredData.map(
      (data) => `<script type="application/ld+json" data-seo>${serializeJsonLd(data)}</script>`,
    ),
  );
  return lines.join("\n    ");
}

export function buildSitemap(siteUrl: string, pages: PublicPage[] = PUBLIC_PAGES): string {
  const urls = pages
    .map(
      (page) =>
        `  <url>\n    <loc>${escapeHtml(absoluteUrl(siteUrl, page.path))}</loc>\n    <lastmod>${page.updatedAt}</lastmod>\n    <changefreq>${page.changefreq}</changefreq>\n    <priority>${page.priority.toFixed(1)}</priority>\n  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/**
 * URL pública no navegador: o `<meta name="site-url">` já chega com o domínio
 * substituído pelo nginx; no `vite dev` o marcador continua cru e vale a origem atual.
 */
export function getRuntimeSiteUrl(doc: Document = document): string {
  const declared = doc.querySelector<HTMLMetaElement>('meta[name="site-url"]')?.content ?? "";
  if (declared && !declared.includes(SITE_URL_PLACEHOLDER)) return declared.replace(/\/+$/, "");
  return doc.location?.origin ?? "";
}

function upsertMeta(doc: Document, attr: "name" | "property", key: string, content: string): void {
  let el = doc.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = doc.createElement("meta");
    el.setAttribute(attr, key);
    doc.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function removeAll(doc: Document, selector: string): void {
  doc.head.querySelectorAll(selector).forEach((el) => el.remove());
}

/** Aplica os metadados de uma rota no `<head>` durante a navegação client-side. */
export function applyRouteMeta(meta: RouteMeta, siteUrl: string, doc: Document = document): void {
  doc.title = meta.title;
  upsertMeta(doc, "name", "description", meta.description);
  removeAll(doc, 'script[type="application/ld+json"][data-seo]');

  if (!meta.indexable || !meta.canonicalPath) {
    upsertMeta(doc, "name", "robots", "noindex, nofollow");
    removeAll(doc, 'link[rel="canonical"]');
    return;
  }

  removeAll(doc, 'meta[name="robots"]');
  const url = absoluteUrl(siteUrl, meta.canonicalPath);
  let canonical = doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = doc.createElement("link");
    canonical.setAttribute("rel", "canonical");
    doc.head.appendChild(canonical);
  }
  canonical.setAttribute("href", url);

  upsertMeta(doc, "property", "og:title", meta.title);
  upsertMeta(doc, "property", "og:description", meta.description);
  upsertMeta(doc, "property", "og:url", url);
  upsertMeta(doc, "name", "twitter:title", meta.title);
  upsertMeta(doc, "name", "twitter:description", meta.description);

  for (const data of meta.structuredData) {
    const script = doc.createElement("script");
    script.type = "application/ld+json";
    script.setAttribute("data-seo", "");
    script.textContent = serializeJsonLd(data);
    doc.head.appendChild(script);
  }
}
