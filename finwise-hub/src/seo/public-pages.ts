import { FEATURE_PAGES, featurePath } from "@/content/feature-pages";

/**
 * Registro das páginas públicas e indexáveis. Fonte única para:
 * - os metadados aplicados no navegador (`RouteMeta`);
 * - a pré-renderização no build (`src/prerender/entry.tsx` + `scripts/prerender.mjs`);
 * - o `sitemap.xml`.
 *
 * Toda rota fora desta lista recebe `noindex`. Ao adicionar uma página pública,
 * inclua-a aqui, em `src/App.tsx`, em `src/prerender/entry.tsx` e no `map
 * $seo_public_route` de `nginx.conf` (há testes que conferem a sincronia).
 */

export type PageKind = "home" | "features-index" | "feature" | "legal";

export interface PublicPage {
  path: string;
  kind: PageKind;
  /** `<title>`: até 60 caracteres, único por página. */
  title: string;
  /** Meta description: entre 120 e 160 caracteres. */
  description: string;
  /** Nome curto para o breadcrumb. */
  name: string;
  changefreq: "weekly" | "monthly" | "yearly";
  priority: number;
  /** Data (ISO) da última mudança relevante de conteúdo, para o `lastmod`. */
  updatedAt: string;
}

export const HOME_PAGE: PublicPage = {
  path: "/",
  kind: "home",
  title: "FinWise: app de finanças pessoais com IA",
  description:
    "Controle gastos, orçamentos, metas e investimentos em um só lugar. A IA do FinWise categoriza lançamentos e mostra onde economizar. Comece grátis.",
  name: "Início",
  changefreq: "weekly",
  priority: 1,
  updatedAt: "2026-11-13",
};

export const FEATURES_INDEX_PAGE: PublicPage = {
  path: "/funcionalidades",
  kind: "features-index",
  title: "Funcionalidades do app de finanças pessoais | FinWise",
  description:
    "Controle de gastos, orçamento por categoria, importação de extratos, metas, investimentos e IA: conheça tudo o que o FinWise faz pelas suas finanças.",
  name: "Funcionalidades",
  changefreq: "monthly",
  priority: 0.9,
  updatedAt: "2026-11-13",
};

const FEATURE_ENTRIES: PublicPage[] = FEATURE_PAGES.map((page) => ({
  path: featurePath(page.slug),
  kind: "feature",
  title: page.title,
  description: page.description,
  name: page.name,
  changefreq: "monthly",
  priority: 0.8,
  updatedAt: page.updatedAt,
}));

const LEGAL_ENTRIES: PublicPage[] = [
  {
    path: "/privacidade",
    kind: "legal",
    title: "Política de Privacidade | FinWise",
    description:
      "Como o FinWise coleta, usa, compartilha e protege seus dados pessoais, por quanto tempo os guarda e como exercer seus direitos de titular pela LGPD.",
    name: "Política de Privacidade",
    changefreq: "yearly",
    priority: 0.3,
    updatedAt: "2026-05-14",
  },
  {
    path: "/termos",
    kind: "legal",
    title: "Termos de Uso | FinWise",
    description:
      "Regras de uso do FinWise: conta de usuário, uso aceitável, conteúdo, propriedade intelectual, limitação de responsabilidade, encerramento e foro.",
    name: "Termos de Uso",
    changefreq: "yearly",
    priority: 0.3,
    updatedAt: "2026-05-14",
  },
  {
    path: "/cookies",
    kind: "legal",
    title: "Política de Cookies | FinWise",
    description:
      "Quais cookies e armazenamentos locais o FinWise usa, para que servem as categorias essenciais, funcionais e analíticas e como gerenciar suas escolhas.",
    name: "Política de Cookies",
    changefreq: "yearly",
    priority: 0.3,
    updatedAt: "2026-05-14",
  },
];

export const PUBLIC_PAGES: PublicPage[] = [HOME_PAGE, FEATURES_INDEX_PAGE, ...FEATURE_ENTRIES, ...LEGAL_ENTRIES];

/** Remove a barra final (exceto na raiz) para casar `/termos/` com `/termos`. */
export function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.replace(/\/+$/, "") || "/";
  return pathname;
}

export function findPublicPage(pathname: string): PublicPage | undefined {
  const path = normalizePath(pathname);
  return PUBLIC_PAGES.find((page) => page.path === path);
}

/**
 * Rotas do SPA que não são públicas (auth e telas logadas). O nginx serve o shell do
 * app (`app-shell.html`, com `noindex`) para elas e 404 de verdade para o resto; o
 * `map $app_route` de `nginx.conf` precisa listar exatamente estas rotas.
 */
export const APP_ROUTE_PATHS: readonly string[] = [
  "/auth",
  "/esqueci-senha",
  "/dashboard",
  "/transactions",
  "/import",
  "/analysis",
  "/forecast",
  "/chat",
  "/budgets",
  "/accounts",
  "/goals",
  "/investments",
  "/financings",
  "/settings",
  "/ajuda",
];

/** Metadados das telas que não devem ser indexadas. */
export const NOINDEX_TITLES: Record<string, string> = {
  "/auth": "Entrar ou criar conta | FinWise",
  "/esqueci-senha": "Recuperar senha | FinWise",
};

export const NOT_FOUND_TITLE = "Página não encontrada | FinWise";
export const APP_TITLE = "FinWise";
