# CI e Build

## Docker

- `Dockerfile` é multi-stage: estágio de build Node.js → estágio de servimento Nginx.
- Saída do build vai para `dist/`; Nginx a serve como assets estáticos.
- `nginx.conf` trata o fallback SPA: qualquer caminho não encontrado faz fallback para `index.html`.

## CI

- Workflow do GitHub Actions: `.github/workflows/frontend.yml`.
- O workflow executa a partir da raiz do monorepo usando `working-directory: finwise-hub`.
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
