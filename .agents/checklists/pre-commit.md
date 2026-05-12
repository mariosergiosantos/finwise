# Pre-Commit Checklist

Use after code changes.

- Run the narrowest relevant Jest command.
- Run `npm run build` when TypeScript contracts changed.
- Check `git diff --check`.
- Verify no secrets, tokens, raw prompts, or uploaded file contents were logged or committed.
- Verify docs or context files changed only when behavior or workflow changed.
- Summarize changed files and test commands.

## Avaliação de contexto de agente

Ao finalizar qualquer tarefa, responda:

- A tarefa introduziu um workflow recorrente? → criar ou atualizar um skill em `.agents/skills/`.
- A tarefa revelou um padrão de revisão repetível? → criar ou atualizar um checklist em `.agents/checklists/`.
- Um perfil especialista teria ajudado na execução ou revisão? → criar ou atualizar um agente em `.agents/agents/`.
- Uma decisão arquitetural não-óbvia foi tomada? → registrar em `.agents/project/decisions.md`.
- O estado de implementação mudou? → atualizar `.agents/project/current-state.md`.
- Um gap novo foi identificado? → adicionar em `.agents/project/roadmap.md`.

Se nenhuma das condições acima se aplicar, nenhuma atualização é necessária.
