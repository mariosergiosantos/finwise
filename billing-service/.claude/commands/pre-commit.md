---
description: Checklist de pre-commit. Execute antes de finalizar ou commitar mudancas neste microservico.
allowed-tools: Bash, Read, Glob, Grep
---

Execute o checklist de pre-commit para as mudancas atuais:

- Execute o comando Jest de menor escopo relevante para as mudancas.
- Em nova funcionalidade, execute `npm run test:coverage` e confirme cobertura global minima de 90%.
- Execute `npm run build` quando contratos TypeScript mudaram.
- Confirme que controllers permanecem finos e services permanecem coesos.
- Confirme que nenhum secret, token ou senha foi registrado em log ou incluido no commit.
- Confirme que mudancas de plano publicam evento `billing.plan_updated` via `src/lib/events.ts`.
- Resuma arquivos alterados e comandos de teste executados.

## Avaliacao de contexto de agente

Ao finalizar qualquer tarefa, responda:

- A tarefa introduziu um workflow recorrente? -> criar ou atualizar skill em `.claude/skills/`.
- A tarefa revelou um padrao de revisao repetivel? -> criar ou atualizar command em `.claude/commands/`.
- Um papel especialista teria ajudado? -> criar ou atualizar agente em `.claude/agents/`.
- Uma decisao arquitetural nao-obvia foi tomada? -> registrar em `.agents/project/decisions.md`.
