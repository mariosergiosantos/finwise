# Estado Atual

Este arquivo resume o estado do projeto para agentes. Verifique contra o código-fonte antes de confiar nos detalhes.

Última atualização: 2026-05-12.

## Implementado

- 8 rotas protegidas: dashboard, transactions, import, budgets, analysis, investments, financings, not-found.
- Rota pública: `/auth` (login + registro).
- Auth JWT com access token (15 min) e rotação de refresh token via backend.
- TanStack Query v5 para todo estado de servidor; AuthContext apenas para auth.
- Conjunto de componentes de UI shadcn/Radix com tema Tailwind e suporte a modo escuro (`next-themes` instalado).
- Hooks de domínio: `useAuth`, `useTransactions`, `useDashboard`, `useAnalytics`, `useBudgets`, `useInvestments`, `useFinancings`, `useInvoiceUpload`.
- `api.ts` com fila de refresh-token (requisições 401 concorrentes aguardam um único refresh).
- Suite de testes Vitest + jsdom com testes de hooks, componentes e smoke/behavior tests de páginas.
- Suite de testes verde com 29 arquivos, 154 testes passando; coverage global atual em `91%` statements, `74%` branches, `69.58%` functions e `91%` lines.
- Build multi-stage Dockerfile (Node → Nginx) com fallback de roteamento SPA.
- Workflow CI do GitHub Actions.

## Problemas de Qualidade Conhecidos

- `npm.cmd run lint` falha com dívida existente de `@typescript-eslint/no-explicit-any`.
- `npm.cmd run test` está verde, mas ainda emite warnings no stderr (future flags do React Router, um aviso de `act(...)` em `Auth` e warnings de mocks do `recharts` no `Dashboard`).
- Nova funcionalidade deve preservar no mínimo `90%` globais em `statements` e `lines`; a guarda técnica existe no Vitest e as instruções de agentes/skills foram alinhadas a essa regra.
- Configuração Playwright existe mas sem cobertura E2E significativa.
- Sem instrumentação de Web Vitals ou correlation IDs entre serviços.
- `useAuth.tsx` tem tipos `any` para parâmetros de credenciais de `signIn` e `signUp`.
- `console.error` em `ImportInbox.tsx` (`handleSaveAll`) - não deveria estar em código de produção.

## Code Smells Conhecidos

- **`src/lib/mock-data.ts` mistura funções utilitárias com dados de fixture.** `formatCurrency()`, `formatDate()` e a árvore completa de `categories` ficam no mesmo arquivo que registros de fixture estáticos (`transactions`, `budgets`, `cashFlowData`, etc.). Múltiplas páginas importam utilitários daqui.
- **Categorias são hardcoded em `mock-data.ts`.** `ImportInbox` usa uma lista estática de categorias de `mock-data.ts` para a UI de revisão em vez de buscar do endpoint `GET /categories` do backend. Mudanças de categorias no backend não são refletidas.
- **Dois sistemas de toast coexistem.** `useToast` (shadcn) é usado em algumas páginas (ex.: `ImportInbox`); `sonner` é usado em outras. A orientação da skill diz preferir `sonner` para novo código, mas a duplicação não está resolvida.
- **`useInvoiceUpload` não usa TanStack Query.** Usa `useState`/`useCallback` diretamente porque upload de arquivo é uma operação unidirecional com estado de revisão local, não uma query de servidor cacheável. Isso é intencional mas é o único hook em `src/hooks/` que quebra o padrão TanStack Query.
- **`useInvoiceUpload` lê `localStorage` diretamente** (linha 40) como guarda de auth antecipada antes de chamar `api.upload()`. A injeção real do token é tratada por `api.upload()`, mas a leitura direta do localStorage é um desvio menor do princípio de manter acesso a tokens em `api.ts`.

## Gaps de Produto Conhecidos

- Página de configurações/perfil está referenciada na navegação da sidebar mas não tem rota ou componente de página.
- Estados de skeleton de carregamento são inconsistentes entre páginas.
- Tratamento de erros está disperso entre hooks e páginas em vez de centralizado.
