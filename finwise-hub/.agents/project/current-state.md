# Estado Atual

Este arquivo resume o estado do projeto para agentes. Verifique contra o código-fonte antes de confiar nos detalhes.

Última atualização: 2026-05-19.

## Implementado

- 8 rotas protegidas: dashboard, transactions, import, budgets, analysis, investments, financings, not-found.
- 3 rotas públicas: `/auth` (login + registro), `/privacy-policy`, `/terms-of-service`, `/cookie-policy`.
- Auth JWT com access token (15 min) e rotação de refresh token via backend.
- TanStack Query v5 para todo estado de servidor; AuthContext apenas para auth.
- Conjunto de componentes de UI shadcn/Radix com tema Tailwind e **modo escuro totalmente conectado** via `next-themes` + `AppearanceTab` em Settings.
- **Página de Settings com 3 abas:** Aparência (tema escuro/claro/sistema), Privacidade (LGPD) e Personalização (categorias e instituições).
- **Pacote LGPD completo:** CookieBanner, CookiePreferencesDialog, PrivacyTab, ConsentManager, DeleteAccountDialog, ExportDataDialog, AppFooter, páginas legais (CookiePolicy, PrivacyPolicy, TermsOfService).
- Hooks de domínio: `useAuth`, `useTransactions`, `useDashboard`, `useAnalytics`, `useBudgets`, `useInvestments`, `useFinancings`, `useInvoiceUpload`, `useConsent`, `usePrivacy`, `useUserCategories`, `useInstitutions`, `useProfile`, `useOnboarding`.
- `useUserCategories` — CRUD completo de categorias, visibilidade de categorias do sistema, via `GET/POST/PUT/DELETE /categories`.
- `useInstitutions` — listagem e CRUD de produtos por instituição, via `/institutions`.
- `useProfile` — `useUpdateProfile`, `useChangePassword`, `useUploadAvatar` via `/auth/me`, `/auth/password`, `/auth/avatar`.
- **Onboarding guiado (2026-09-11):** checklist "Primeiros passos" no topo do Dashboard com 4 passos
  (conta → categorias, informativo → transação → orçamento). `src/components/onboarding/` +
  `useOnboarding` (`/auth/onboarding/*`). Estado persiste no `Profile` do auth-service e chega pelo
  campo `onboarding` de `/auth/me`; um passo também conta como feito quando o dado já existe
  (contas, transações, orçamentos). Dispensar é definitivo.
- `CategoryPanel` — exibe categorias do sistema com suas subcategorias e categorias do usuário; expansão de subcategorias de sistema.
- `InstitutionPanel` — listagem de instituições com produtos associados e CRUD de produtos.
- `api.ts` com fila de refresh-token (requisições 401 concorrentes aguardam um único refresh).
- Suite de testes Vitest + jsdom: **41 arquivos de teste, 245 testes passando**.
- Cobertura global atual: `90.24%` statements, `74.12%` branches, `66.19%` functions, `90.24%` lines.
- Build multi-stage Dockerfile (Node → Nginx) com fallback de roteamento SPA.
- Workflow CI do GitHub Actions com step de staging.

- **SEO (2026-11-13):** páginas públicas pré-renderizadas no build (`/`, `/funcionalidades`, 7 páginas
  de funcionalidade, incluindo Open Finance, 3 legais), com título/description por página, canonical, Open Graph, JSON-LD,
  `sitemap.xml`, 404 real e `noindex` fora de produção (`SEO_INDEXABLE`). Ver
  `.agents/skills/page-development/references/public-pages.md`.

## Problemas de Qualidade Conhecidos

- `npm.cmd run lint` falha com dívida existente de `@typescript-eslint/no-explicit-any` em alguns hooks e componentes (o `useAuth.tsx` foi corrigido; dívida remanescente está em outros arquivos).
- `npm.cmd run test:coverage` está verde mas emite warnings no stderr (future flags do React Router, aviso de `act(...)` em `Auth`, warnings de mocks do `recharts` no `Dashboard`).
- Nova funcionalidade deve preservar no mínimo `90%` globais em `statements` e `lines`; branches e functions ainda abaixo de 90%.
- **`Settings.tsx` tem cobertura muito baixa em branches (11.11%) e functions (10%)** — a aba de Personalização não está adequadamente coberta.
- **`Transactions.tsx` tem cobertura de functions em 12.5%** — funcionalidades de filtro/edição inline não têm testes de behavior.
- Configuração Playwright existe mas sem cobertura E2E significativa.
- Sem instrumentação de Web Vitals ou correlation IDs entre serviços.

## Code Smells Conhecidos

- **`src/lib/mock-data.ts` foi removido.** Todas as páginas migraram para dados reais via hooks: `formatCurrency`/`formatDate` estão em `src/lib/utils.ts`; dropdowns de categoria em `Budgets`, `Transactions` e `ImportInbox` usam `useFlatCategories` de `useUserCategories.ts`.
- **Fronteiras de domínio de hooks estão limpas.** `useCategories`/`Category`/`flattenCategories` foram removidos de `useTransactions.ts`. Toda lógica de categoria centralizada em `useUserCategories.ts` (`useFlatCategories` para listas planas, `useUserCategories` para árvore completa). Tabela de domínios documentada em `.agents/skills/react-query-hooks/SKILL.md`.
- **`useInvoiceUpload` não usa TanStack Query.** Usa `useState`/`useCallback` diretamente. Intencional (operação unidirecional com estado de revisão local), mas é o único hook em `src/hooks/` que quebra o padrão.
- **`useInvoiceUpload` lê `localStorage` diretamente** (linha 40) como guarda de auth antecipada. Desvio menor do princípio de centralizar acesso a tokens em `api.ts`.

## Gaps de Produto Conhecidos

- **Edição de perfil na UI:** `useProfile` existe com `useUpdateProfile`, `useChangePassword` e `useUploadAvatar`, mas a aba de perfil/conta na página Settings ainda não foi implementada como componente de UI.
- Estados de skeleton de carregamento são inconsistentes entre páginas.
- Tratamento de erros está disperso entre hooks e páginas em vez de centralizado.
- Endpoints LGPD no backend (exportação de dados, deleção de conta, histórico de consentimento) — o frontend está pronto; backend pendente de implementação.
