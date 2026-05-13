---
description: Checklist de pré-commit — execute antes de finalizar ou commitar mudanças no backend.
allowed-tools: Bash, Read, Glob, Grep
---

Execute o checklist de pré-commit para as mudanças atuais:

- Execute o comando Jest de menor escopo relevante para as mudanças.
- Em nova funcionalidade, execute `npm run test:coverage` e confirme cobertura global mínima de 90%.
- Execute `npm run build` quando contratos TypeScript mudaram.
- Verifique `git diff --check`.
- Confirme que nenhum secret, token, prompt bruto ou conteúdo de arquivo enviado foi registrado em log ou incluso no commit.
- Confirme que documentação ou arquivos de contexto foram alterados apenas quando comportamento ou workflow mudou.
- Resuma arquivos alterados e comandos de teste executados.

## Avaliação de contexto de agente

Ao finalizar qualquer tarefa, responda:

- A tarefa introduziu um workflow recorrente? → criar ou atualizar agente em `.claude/agents/`.
- A tarefa revelou um padrão de revisão repetível? → criar ou atualizar command em `.claude/commands/`.
- Uma decisão arquitetural não-óbvia foi tomada? → registrar em `.agents/project/decisions.md`.
- O estado de implementação mudou? → atualizar `.agents/project/current-state.md`.
- Um gap novo foi identificado? → adicionar em `.agents/project/roadmap.md`.

Se nenhuma condição acima se aplicar, nenhuma atualização é necessária.
