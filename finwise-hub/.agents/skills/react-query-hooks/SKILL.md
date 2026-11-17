---
name: react-query-hooks
description: Use ao trabalhar em src/lib/api.ts, hooks de domínio, padrões TanStack Query, fluxo de auth, query keys ou mutations.
---

# React Query Hooks

Use ao trabalhar em:

- `src/lib/api.ts` — fronteira HTTP, injeção de token, fila de refresh 401.
- `src/hooks/` — hooks de domínio (`useAuth`, `useTransactions`, `useBudgets`, etc.).
- Padrões TanStack Query v5 (`useQuery`, `useMutation`, invalidação de queries).

## Regras Chave

- `api.ts` é a única fronteira HTTP; hooks a chamam, páginas não.
- Query keys autenticadas incluem `user?.id`; queries usam gate com `enabled: !!user`.
- Mutations invalidam todas as famílias de query key afetadas no sucesso.
- A fila de refresh 401 em `api.ts` serializa retries concorrentes; não quebre esse comportamento.
- Prefira tipos compartilhados em vez de `any` nos formatos de retorno dos hooks.
- Hooks novos ou alterados devem sair com testes cobrindo query key, gating, contrato e mutation path sem derrubar a cobertura global mínima de `90%` em `statements` e `lines`.

## Fronteiras de Domínio entre Hooks

Cada arquivo de hook pertence a um único domínio. Um hook **não pode** chamar endpoint de outro domínio nem ser re-exportado por ele.

| Domínio | Arquivo | Endpoints permitidos |
|---|---|---|
| Autenticação | `useAuth.tsx` | `/auth/*` |
| Transações | `useTransactions.ts` | `/transactions/*`, `/imported-files/*` (exceto `/transactions/recurring*`) |
| Lançamentos fixos e parcelados | `useRecurring.ts` | `/transactions/recurring*` |
| Orçamentos | `useBudgets.ts` | `/budgets/*` |
| Categorias | `useUserCategories.ts` | `/categories/*` |
| Investimentos | `useInvestments.ts` | `/investments/*` |
| Financiamentos | `useFinancings.ts` | `/financings/*` |
| Dashboard | `useDashboard.ts` | `/dashboard/*` |
| Analytics | `useAnalytics.ts` | `/analytics/*` |
| Privacidade | `usePrivacy.ts`, `useConsent.ts` | `/auth/export`, `/auth/account`, `/auth/consent*` |
| Perfil | `useProfile.ts` | `/auth/me`, `/auth/password`, `/auth/avatar` |
| Recuperação de senha (público) | `usePasswordRecovery.ts` | `/auth/forgot-password`, `/auth/reset-password` |
| Uso do plano | `usePlanUsage.ts` | `/usage` |
| Confirmação de e-mail | `useEmailVerification.ts` | `/auth/email-verification/*` |
| Onboarding | `useOnboarding.ts` | `/auth/onboarding/*` |
| Instituições | `useInstitutions.ts` | `/institutions/*` |
| Família | `useFamily.ts` | `/subscriptions/family*` |
| Open Finance | `useOpenFinance.ts` | `/open-finance/*` |
| Chat com os dados | `useChat.ts` | `/ai-chat/*` |
| Conciliação de fatura | `useReconciliation.ts` | `/transactions/reconciliation*` |

**Regra de ouro:** se o hook chama `/categories`, ele pertence a `useUserCategories.ts` — não a `useTransactions.ts` nem a qualquer outro arquivo. Use `useFlatCategories()` de `useUserCategories.ts` em qualquer página que precise de uma lista plana de categorias para dropdowns.

O Dashboard é a única exceção aceita: por ser agregador de múltiplos domínios, pode importar hooks de diferentes arquivos. O mesmo vale para `OnboardingChecklist`/`OnboardingWizard`, que existem justamente para conduzir o usuário por vários domínios — eles compõem os hooks de criação já existentes (`useCreateAccount`, `useCreateTransaction`, `useUpsertBudget`) em vez de falar com esses endpoints por conta própria.

**Visão familiar:** hooks de dados em escopo (transações, contas, orçamentos, metas, analytics, investimentos, financiamentos, dashboard) leem `scope` de `useDataScope()`, incluem-no na query key logo após `user?.id` e montam a URL com `withScope(path, scope)` — em `self` a URL fica inalterada. Itens de outros membros são somente leitura: use `isReadOnly(item.userId)` nas páginas.

`useOnboarding.ts` não tem query: o estado do onboarding chega dentro de `/auth/me` (campo `onboarding`) e é lido de `useAuth`. Por isso suas mutations chamam `refreshUser()` no sucesso, em vez de invalidar uma query key.

## Referências

Carregue apenas o que a tarefa precisa:

- Padrões de hook, query keys, domínios, fronteira api.ts: `references/api-and-hooks.md`
