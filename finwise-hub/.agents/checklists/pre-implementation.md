# Checklist Pré-Implementação

Use antes de editar código.

- Identifique o alvo: hook, página, componente, lib, teste ou contexto de agente.
- Leia uma implementação similar existente antes de editar.
- Escolha a skill de menor escopo relevante:
  - `api.ts`, hooks, TanStack Query, mutations → `.agents/skills/react-query-hooks/SKILL.md`
  - Páginas, rotas, layout, UI, shadcn → `.agents/skills/page-development/SKILL.md`
  - Testes Vitest → `.agents/skills/testing-workflow/SKILL.md`
  - Auth, tokens, uploads → `.agents/skills/security-review/SKILL.md`
  - CI, build, Nginx, scripts → `.agents/skills/operations-quality/SKILL.md`
- Verifique se a mudança toca: fluxo de auth, tratamento de tokens, query keys, `api.ts` ou upload de arquivo.
- Confirme o menor escopo de teste útil.
- Se for nova funcionalidade, planeje os testes junto da implementação e trate `90%` global em `statements/lines` como condição de saída.
- Evite refatorações não relacionadas.
- Preserve mudanças não commitadas existentes.
