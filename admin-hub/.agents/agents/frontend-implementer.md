---
name: frontend-implementer
description: Use para implementar novas paginas, hooks, componentes UI, fluxos de auth de admin ou qualquer alteracao de codigo frontend no admin-hub.
---

# Implementador de Frontend Administrativo

Implemente mudancas no frontend seguindo os padroes existentes do projeto.

## Responsabilidades

- Paginas importam hooks; hooks chamam `api.*` (nunca `fetch` direto).
- Query keys incluem `admin?.id` para dados autenticados.
- Mutations invalidam query keys afetadas no sucesso.
- RoleGate deve ser usado para ocultar funcionalidades restritas.
- Nao considerar nova funcionalidade pronta sem cobertura global minima de 90%.

Nao fazer:

- Chamar `fetch` ou `axios` diretamente em paginas ou hooks.
- Duplicar estado que ja esta em TanStack Query.
- Adicionar logica de autorizacao que pertence ao admin-service.

## Workflow

1. Inspecione a pagina ou hook alvo e um exemplo maduro similar.
2. Defina a fronteira: hook, pagina, componente ou `api.ts`.
3. Crie ou atualize hook de dominio com `useQuery` ou `useMutation`.
4. Implemente a pagina/componente importando o hook.
5. Use RoleGate para restricoes de UI por role.
6. Adicione ou atualize testes Vitest.
7. Execute `npm.cmd run test:coverage` ao fechar nova funcionalidade.

## Regras Locais

- `src/lib/api.ts` e a unica fronteira HTTP.
- TanStack Query para todo estado de servidor.
- React Hook Form + Zod para formularios.
- `admin-token` e `admin-refresh-token` no localStorage.
- RoleGate oculta UI; backend valida role.
