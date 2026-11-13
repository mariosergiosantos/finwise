# Páginas públicas e SEO

Páginas que buscadores devem indexar: `/`, `/funcionalidades`, `/funcionalidades/<slug>`,
`/privacidade`, `/termos`, `/cookies`. Todas são pré-renderizadas no build e servidas como HTML
pronto pelo nginx do container. O resto do app responde com `noindex`.

## Como funciona

- `src/seo/public-pages.ts`: registro único (caminho, `<title>`, description, `lastmod`). Alimenta
  metadados no navegador, pré-renderização e `sitemap.xml`. `APP_ROUTE_PATHS` lista as rotas do app.
- `src/content/feature-pages.ts` e `src/content/faq.ts`: texto das páginas de funcionalidade e do FAQ.
  O mesmo texto vai para a tela e para os dados estruturados (`FAQPage`).
- `src/lib/seo.ts`: head (canonical, Open Graph, Twitter, JSON-LD), sitemap e `applyRouteMeta`.
- `src/components/seo/RouteMeta.tsx`: atualiza o `<head>` na navegação client-side (import sob demanda).
- `src/prerender/entry.tsx` + `scripts/prerender.mjs`: `npm run build` gera `dist/<rota>.html`,
  `404.html`, `app-shell.html` e `sitemap.xml`. `npm run seo:check` valida o resultado (roda no CI).
- `src/lazy-pages.ts`: páginas com `lazyWithPreload`; `src/main.tsx` pré-carrega o chunk da rota
  pré-renderizada antes de montar, para o React substituir o snapshot sem piscar.
- `nginx.conf`: arquivo por rota, 404 real, 301 para a URL canônica, `__SITE_URL__` -> `$SITE_URL`,
  `X-Robots-Tag` conforme `SEO_INDEXABLE`. Detalhes de operação em `docs/ci-cd.md` (seção 3.2).

## Adicionar uma página pública

1. Crie a página em `src/pages/` com exatamente um `<h1>` e use `LandingNav`/`LandingFooter`.
2. Registre em `src/seo/public-pages.ts` (título até 60 caracteres, description entre 120 e 160).
3. Rota em `src/App.tsx` (componente em `src/lazy-pages.ts`) e em `src/prerender/entry.tsx`.
4. Mapeie o chunk em `sourceFor()` de `scripts/prerender.mjs` e em `preloadPublicRoute`.
5. Inclua o arquivo servido no `map $seo_public_route` de `nginx.conf`.
6. `npm run build && npm run seo:check`. Os testes em `src/test/seo/public-pages.test.ts` acusam
   rota ou mapa do nginx fora de sincronia.

Página de funcionalidade nova: basta uma entrada em `FEATURE_PAGES`. Rota, registro, sitemap,
rodapé e índice saem dela.

## Regras de conteúdo

- Só o que o produto faz hoje, no plano certo (mesma regra do `TrustSection`). Sem preços (vêm da
  API), sem avaliações ou selos inventados no JSON-LD.
- A página `/funcionalidades/open-finance` pressupõe `OPEN_FINANCE_ENABLED=true` em produção. Se a
  funcionalidade for desligada, remova a entrada de `FEATURE_PAGES` e o link do `TrustSection`.
  Limites citados (Pro 3, Família 8, teste 1) vêm do seed do billing-service e de `docs/open-finance.md`.
- Código das páginas públicas roda também no build SSR: nada de `window`, `document` ou
  `localStorage` fora de `useEffect`.
