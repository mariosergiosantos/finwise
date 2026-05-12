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

## Referências

Carregue apenas o que a tarefa precisa:

- Padrões de hook, query keys, domínios, fronteira api.ts: `references/api-and-hooks.md`
