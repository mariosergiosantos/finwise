---
name: frontend-hooks
description: Use ao trabalhar em src/lib/api.ts, hooks de domínio, TanStack Query (query keys, gating, mutations, invalidação), fluxo de auth ou visão familiar no finwise-hub ou no admin-hub.
---

# Hooks e TanStack Query (finwise-hub e admin-hub)

`src/lib/api.ts` é a única fronteira HTTP. Hooks chamam `api.*`; páginas só importam hooks.

## Regras comuns

- Leituras com `useQuery`; query key autenticada inclui o id de quem está logado
  (`user?.id` no finwise-hub, `admin?.id` no admin-hub) e usa `enabled: !!user` / `enabled: !!admin`.
- Mutations invalidam, no `onSuccess`, todas as famílias de query key afetadas. Esquecer isso é o bug
  "a tela não atualiza depois de salvar".
- A fila de refresh 401 em `api.ts` serializa os retries concorrentes; não quebre.
- Tipos compartilhados no retorno, nada de `any`.
- Sem Redux nem Zustand: estado de servidor é TanStack Query.
- Hook novo ou alterado sai com teste de query key, gating, contrato e mutation (skill `frontend-testing`).

## finwise-hub: fronteiras de domínio

Cada arquivo de hook pertence a um domínio e só chama os endpoints dele.

| Domínio | Arquivo | Endpoints |
|---|---|---|
| Autenticação | `useAuth.tsx` | `/auth/*` |
| Transações | `useTransactions.ts` | `/transactions/*`, `/imported-files/*` (exceto `/transactions/recurring*` e estornos) |
| Fixos e parcelados | `useRecurring.ts` | `/transactions/recurring*` |
| Estorno e devolução | `useRefunds.ts` | `/transactions/:id/refund-candidates`, `/transactions/:id/refund-links` |
| Orçamentos | `useBudgets.ts` | `/budgets/*` |
| Categorias | `useUserCategories.ts` | `/categories/*` |
| Investimentos | `useInvestments.ts` | `/investments/*` |
| Financiamentos | `useFinancings.ts` | `/financings/*` |
| Dashboard | `useDashboard.ts` | `/dashboard/*` |
| Analytics | `useAnalytics.ts` | `/analytics/*` (exceto a previsão) |
| Previsão de caixa | `useCashForecast.ts` | `/analytics/cash-forecast*` |
| Privacidade | `usePrivacy.ts`, `useConsent.ts` | `/auth/export`, `/auth/account`, `/auth/consent*` |
| Perfil | `useProfile.ts` | `/auth/me`, `/auth/password`, `/auth/avatar` |
| Recuperação de senha | `usePasswordRecovery.ts` | `/auth/forgot-password`, `/auth/reset-password` |
| Uso do plano | `usePlanUsage.ts` | `/usage` |
| Confirmação de e-mail | `useEmailVerification.ts` | `/auth/email-verification/*` |
| Onboarding | `useOnboarding.ts` | `/auth/onboarding/*` |
| Instituições | `useInstitutions.ts` | `/institutions/*` |
| Família | `useFamily.ts` | `/subscriptions/family*` |
| Open Finance | `useOpenFinance.ts` | `/open-finance/*` |
| Chat com os dados | `useChat.ts` | `/ai-chat/*` |
| Conciliação de fatura | `useReconciliation.ts` | `/transactions/reconciliation*` |

- Dropdown de categoria em qualquer página usa `useFlatCategories()` de `useUserCategories.ts`.
- Exceções aceitas: Dashboard, `OnboardingChecklist` e `OnboardingWizard` compõem hooks de vários
  domínios (sem falar direto com os endpoints).
- **Visão familiar:** hooks de dados em escopo leem `scope` de `useDataScope()`, põem o scope na query
  key logo depois de `user?.id` e montam a URL com `withScope(path, scope)`. Item de outro membro é
  somente leitura: `isReadOnly(item.userId)` na página.
- `useOnboarding.ts` não tem query: o estado vem em `/auth/me` e as mutations chamam `refreshUser()`.
- `useInvoiceUpload` usa `useState` de propósito (fluxo de upload em etapas, não query cacheável).

Detalhes: `references/finwise-hub-api-and-hooks.md`.

## admin-hub

- Query key: `[domínio, admin?.id, ...filtros]`.
- Auth em `useAdminAuth.tsx`; access token em memória, refresh em cookie HttpOnly.
- Mesma regra de fronteira: um arquivo por domínio em `src/hooks/` (`usePlans`, `usePromotions`,
  `useCoupons`, `useAdmins`, `useAdminUsers`, `useAuditLog`, ...).
