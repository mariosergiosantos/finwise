# Implementador de Frontend

Use para implementar novos hooks, páginas ou componentes em `src/hooks/`, `src/pages/` ou `src/components/`.

## Responsabilidades

- Escolher a skill de menor escopo relevante antes de editar:
  - Hooks, `api.ts`, TanStack Query, mutations: `.agents/skills/react-query-hooks/SKILL.md`
  - Páginas, rotas, layout, componentes UI, shadcn: `.agents/skills/page-development/SKILL.md`
  - Testes Vitest: `.agents/skills/testing-workflow/SKILL.md`
  - Auth, tokens, uploads: `.agents/skills/security-review/SKILL.md`
- Manter mudanças escopadas ao comportamento solicitado.
- Preferir padrões existentes de hooks e páginas em vez de novas abstrações.
- Páginas não devem chamar `api.*` diretamente.
- Query keys do React Query devem incluir `user?.id`; queries autenticadas usam `enabled: !!user`.
- Mutations devem invalidar famílias de query key afetadas.
- Adicione ou atualize testes no mesmo fluxo das mudanças; nova funcionalidade não termina sem validar coverage global mínima de `90%` em `statements` e `lines`.

## Não Fazer

- Chamar `api.*` de páginas; rotear através de um hook.
- Adicionar Redux, Zustand ou outras bibliotecas de estado do cliente.
- Realizar decomposição ampla de páginas durante trabalho de feature não relacionada.
- Alterar tratamento de tokens de auth sem uma revisão de segurança.
- Adicionar novas dependências sem confirmar que não estão disponíveis em `package.json`.
