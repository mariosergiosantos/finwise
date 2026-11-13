/* eslint-disable react-refresh/only-export-components -- entrada de build SSR, nunca passa por fast refresh */
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes, StaticRouter } from "react-router-dom";
import LandingPage from "@/pages/LandingPage";
import NotFound from "@/pages/NotFound";
import FeaturesIndex from "@/pages/features/FeaturesIndex";
import FeaturePage from "@/pages/features/FeaturePage";
import PrivacyPolicy from "@/pages/legal/PrivacyPolicy";
import TermsOfService from "@/pages/legal/TermsOfService";
import CookiePolicy from "@/pages/legal/CookiePolicy";
import { buildHeadHtml, buildSitemap, resolveRouteMeta, SITE_URL_PLACEHOLDER } from "@/lib/seo";
import { PUBLIC_PAGES } from "@/seo/public-pages";

/**
 * Entrada da pré-renderização (build SSR do Vite, consumido por
 * `scripts/prerender.mjs`). Gera um snapshot HTML estático de cada página pública;
 * no navegador o React monta por cima com `createRoot` (sem hidratação; ver
 * `.agents/project/decisions.md`).
 *
 * As rotas aqui espelham as públicas de `src/App.tsx`, com import estático.
 */
function PublicRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/funcionalidades" element={<FeaturesIndex />} />
      <Route path="/funcionalidades/:slug" element={<FeaturePage />} />
      <Route path="/privacidade" element={<PrivacyPolicy />} />
      <Route path="/termos" element={<TermsOfService />} />
      <Route path="/cookies" element={<CookiePolicy />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export function renderRoute(path: string): string {
  // Sem rede no build: a seção de planos usa os dados estáticos de src/lib/plans.ts.
  const queryClient = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
  return renderToString(
    <QueryClientProvider client={queryClient}>
      <StaticRouter location={path}>
        <PublicRoutes />
      </StaticRouter>
    </QueryClientProvider>,
  );
}

export interface PrerenderedPage {
  path: string;
  head: string;
  body: string;
}

const NOT_FOUND_PATH = "/__pagina-inexistente__";

export function renderPublicPages(siteUrl: string = SITE_URL_PLACEHOLDER): PrerenderedPage[] {
  return PUBLIC_PAGES.map(({ path }) => ({
    path,
    head: buildHeadHtml(resolveRouteMeta(path, siteUrl), siteUrl),
    body: renderRoute(path),
  }));
}

export function renderNotFound(siteUrl: string = SITE_URL_PLACEHOLDER): Omit<PrerenderedPage, "path"> {
  return {
    head: buildHeadHtml(resolveRouteMeta(NOT_FOUND_PATH, siteUrl), siteUrl),
    body: renderRoute(NOT_FOUND_PATH),
  };
}

/** `<head>` do shell do app (rotas logadas e de auth): sem conteúdo e fora do índice. */
export function renderAppShellHead(siteUrl: string = SITE_URL_PLACEHOLDER): string {
  return buildHeadHtml(resolveRouteMeta("/dashboard", siteUrl), siteUrl);
}

export function renderSitemap(siteUrl: string = SITE_URL_PLACEHOLDER): string {
  return buildSitemap(siteUrl);
}
