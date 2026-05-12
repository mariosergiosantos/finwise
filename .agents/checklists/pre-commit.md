# Pre-Commit Checklist

Use after code changes.

- Run `npm.cmd run lint` — note new issues; do not silently ignore them.
- Run `npm.cmd run test` — confirm tests pass, or document known drift in `references/testing.md`.
- Run `npm.cmd run build` when TypeScript contracts changed.
- Verify no tokens, credentials, or `.env` values were committed.
- Verify pages do not call `api.*` directly.
- Verify authenticated query keys include `user?.id`.
- Verify mutations invalidate affected query key families.
- Summarize changed files and test results.

## Avaliação de contexto de agente

Ao finalizar qualquer tarefa, responda:

- A tarefa introduziu um workflow recorrente? → criar ou atualizar um skill em `.agents/skills/`.
- A tarefa revelou um padrão de revisão repetível? → criar ou atualizar um checklist em `.agents/checklists/`.
- Um perfil especialista teria ajudado na execução ou revisão? → criar ou atualizar um agente em `.agents/agents/`.
- Uma decisão arquitetural não-óbvia foi tomada? → registrar em `.agents/project/decisions.md`.
- O estado de implementação mudou? → atualizar `.agents/project/current-state.md`.
- Um gap novo foi identificado? → adicionar em `.agents/project/roadmap.md`.

Se nenhuma das condições acima se aplicar, nenhuma atualização é necessária.
