import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Mantém `<title>`, description, canonical, Open Graph, `robots` e JSON-LD em dia na
 * navegação client-side. A primeira carga já chega certa no HTML pré-renderizado;
 * isto cobre as trocas de rota sem recarregar a página.
 *
 * `@/lib/seo` é importado sob demanda: ele traz o texto de todas as páginas públicas
 * (FAQ dos dados estruturados) e ficaria na carga inicial de todo mundo.
 */
export function RouteMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    let active = true;
    void import("@/lib/seo").then(({ applyRouteMeta, getRuntimeSiteUrl, resolveRouteMeta }) => {
      if (!active) return;
      const siteUrl = getRuntimeSiteUrl();
      applyRouteMeta(resolveRouteMeta(pathname, siteUrl), siteUrl);
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  return null;
}
