import { lazyWithPreload } from "@/lib/lazy-with-preload";

// Páginas carregadas sob demanda (code splitting por rota): cada uma vira um
// chunk assíncrono próprio, mantendo o bundle inicial enxuto. As páginas com
// Recharts (Dashboard, Transactions, Analysis, Investments) saem do first paint.
export const Dashboard = lazyWithPreload(() => import("./pages/Dashboard"));
export const Transactions = lazyWithPreload(() => import("./pages/Transactions"));
export const ImportInbox = lazyWithPreload(() => import("./pages/ImportInbox"));
export const Analysis = lazyWithPreload(() => import("./pages/Analysis"));
export const Forecast = lazyWithPreload(() => import("./pages/Forecast"));
export const Chat = lazyWithPreload(() => import("./pages/Chat"));
export const Budgets = lazyWithPreload(() => import("./pages/Budgets"));
export const Accounts = lazyWithPreload(() => import("./pages/Accounts"));
export const Goals = lazyWithPreload(() => import("./pages/Goals"));
export const Auth = lazyWithPreload(() => import("./pages/Auth"));
export const ForgotPassword = lazyWithPreload(() => import("./pages/ForgotPassword"));
export const NotFound = lazyWithPreload(() => import("./pages/NotFound"));
export const Investments = lazyWithPreload(() => import("./pages/Investments"));
export const Financings = lazyWithPreload(() => import("./pages/Financings"));
export const Settings = lazyWithPreload(() => import("./pages/Settings"));
export const Help = lazyWithPreload(() => import("./pages/Help"));

// Páginas públicas, que também são pré-renderizadas no build (src/prerender/entry.tsx).
export const LandingPage = lazyWithPreload(() => import("./pages/LandingPage"));
export const FeaturesIndex = lazyWithPreload(() => import("./pages/features/FeaturesIndex"));
export const FeaturePage = lazyWithPreload(() => import("./pages/features/FeaturePage"));
export const PrivacyPolicy = lazyWithPreload(() => import("./pages/legal/PrivacyPolicy"));
export const TermsOfService = lazyWithPreload(() => import("./pages/legal/TermsOfService"));
export const CookiePolicy = lazyWithPreload(() => import("./pages/legal/CookiePolicy"));

const PUBLIC_PAGE_BY_PATH: Record<string, { preload: () => Promise<unknown> }> = {
  "/": LandingPage,
  "/funcionalidades": FeaturesIndex,
  "/privacidade": PrivacyPolicy,
  "/termos": TermsOfService,
  "/cookies": CookiePolicy,
};

/**
 * Pré-carrega o chunk da página pública (ou do 404) servida como HTML estático, para
 * o React montar por cima sem passar pelo fallback do `Suspense`.
 *
 * Decide pelo caminho, sem consultar `src/seo/public-pages.ts`, para não levar o texto
 * das páginas para a carga inicial. Slug inexistente em `/funcionalidades/` cai no
 * `FeaturePage`, que renderiza o 404.
 */
export function preloadPublicRoute(pathname: string): Promise<unknown> {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path.startsWith("/funcionalidades/")) return FeaturePage.preload();
  return (PUBLIC_PAGE_BY_PATH[path] ?? NotFound).preload();
}
