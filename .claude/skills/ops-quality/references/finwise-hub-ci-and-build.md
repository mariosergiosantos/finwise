# CI e Build

## Docker

- `Dockerfile` é multi-stage: estágio de build Node.js → estágio de servimento Nginx.
- Saída do build vai para `dist/`; Nginx a serve como assets estáticos.
- `npm run build` faz dois builds do Vite (cliente em `dist/`, SSR de `src/prerender/entry.tsx` em
  `dist-ssr/`) e roda `scripts/prerender.mjs`, que grava o HTML das páginas públicas, `404.html`,
  `app-shell.html` e `sitemap.xml`, e apaga `dist-ssr/`. `npm run seo:check` valida o resultado.
- `nginx.conf` não faz mais fallback de tudo para `index.html`: serve o arquivo da página pública,
  `app-shell.html` para as rotas listadas no `map $app_route` e 404 real para o resto. Rota nova do
  app precisa entrar nesse map e em `APP_ROUTE_PATHS` (há teste de sincronia).
- Variáveis de runtime do container: `SITE_URL` (troca o marcador `__SITE_URL__` via `sub_filter`)
  e `SEO_INDEXABLE` (só `true` em produção; senão `X-Robots-Tag: noindex`). Templates processados
  pelo envsubst da imagem: `security-headers.conf.template` e `seo-env.conf.template`.
- Assets com cache longo: só `/assets/` (nome com hash). HTML e arquivos de `public/` revalidam.

## CI

- Workflow do GitHub Actions: `.github/workflows/ci.yml` (pipeline único do monorepo; roda só os projetos afetados). Ver `docs/ci-cd.md`.
- Os jobs do finwise-hub usam `working-directory: finwise-hub`.
- Verifique essa premissa de caminho antes de alterar definições de jobs do workflow ou adicionar novos workflows.

## Comandos Locais

```powershell
npm.cmd run dev        # Servidor de desenvolvimento Vite em :8080
npm.cmd run build      # Build de produção para dist/
npm.cmd run lint       # ESLint
npm.cmd run test       # Vitest uma vez
npm.cmd run test:watch # Vitest modo watch
```

## TypeScript

- Configuração strict do app: `tsconfig.app.json` — `strict: true`, target ES2020.
- Configuração de ferramentas de build: `tsconfig.node.json`.
- Não relaxe `strict` ou `noImplicitAny`.

## Dependências

- Use `package-lock.json`; não mude para yarn ou pnpm sem uma decisão deliberada.
- Prefira pacotes existentes antes de adicionar novas dependências.
- Verifique `package.json` antes de instalar qualquer coisa que já possa estar disponível.
