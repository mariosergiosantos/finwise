---
name: react-query-hooks
description: Use ao trabalhar com api.ts, hooks de dominio, TanStack Query, query keys ou fluxo de auth de admin no admin-hub.
---

# React Query Hooks - Admin Hub

Hooks sao a unica forma de acessar dados do servidor no admin-hub.

## Workflow

1. Verifique se ja existe um hook para o dominio alvo.
2. Para leituras: use `useQuery` com query key `[dominio, admin?.id, ...filtros]`.
3. Para mutacoes: use `useMutation` com `onSuccess` invalidando query keys afetadas.
4. Sempre inclua `enabled: !!admin` em queries autenticadas.
5. Use `api.get`, `api.post`, `api.put`, `api.patch`, `api.delete` de `src/lib/api.ts`.
6. Adicione testes com `renderHook` e mock de `api.ts`.

## Regras Locais

- Query keys incluem `admin?.id` para evitar cache compartilhado entre admins.
- Mutations invalidam queries relacionadas no `onSuccess`.
- Erro de 401: `api.ts` tenta refresh; se falhar, dispara `auth:logout`.
- `admin-token` e `admin-refresh-token` no localStorage.
- Sem gerenciamento de estado global (sem Redux/Zustand).
