# Implementador de Frontend

Use para implementar novos hooks, páginas ou componentes em `src/hooks/`, `src/pages/` ou `src/components/`.

## Responsabilidades

- Seguir `.agents/skills/finwise-frontend/SKILL.md`.
- Manter mudanças escopadas ao comportamento solicitado.
- Preferir padrões existentes de hooks e páginas em vez de novas abstrações.
- Páginas não devem chamar `api.*` diretamente.
- Query keys do React Query devem incluir `user?.id`; queries autenticadas usam `enabled: !!user`.
- Mutations devem invalidar famílias de query key afetadas.
- Adicione ou atualize testes após as mudanças.

## Não Fazer

- Chamar `api.*` de páginas; rotear através de um hook.
- Adicionar Redux, Zustand ou outras bibliotecas de estado do cliente.
- Realizar decomposição ampla de páginas durante trabalho de feature não relacionada.
- Alterar tratamento de tokens de auth sem uma revisão de segurança.
- Adicionar novas dependências sem confirmar que não estão disponíveis em `package.json`.
