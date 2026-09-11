---
description: Checklist de pre-commit. Execute antes de finalizar ou commitar mudancas no backend.
allowed-tools: Bash, Read, Glob, Grep
---

Execute o checklist de pre-commit para as mudancas atuais:

- Execute o comando Jest de menor escopo relevante para as mudancas.
- Em nova funcionalidade, execute `npm run test:coverage` e confirme cobertura global minima de 90%.
- Execute `npm run build` quando contratos TypeScript mudaram.
- Verifique `git diff --check`.
- Confirme que controllers permanecem finos, services permanecem coesos e nao houve abstracao especulativa.
- Confirme que nomes, funcoes e blocos continuam legiveis e sem codigo morto.
- Confirme que nenhum secret, token, prompt bruto ou conteudo de arquivo enviado foi registrado em log ou incluido no commit.
- Confirme que documentacao ou arquivos de contexto foram alterados apenas quando comportamento ou workflow mudou.
- Resuma arquivos alterados e comandos de teste executados.

## Avaliacao de contexto de agente

Ao finalizar qualquer tarefa, responda:

- A tarefa introduziu um workflow recorrente? -> criar ou atualizar skill em `.claude/skills/`.
- A tarefa revelou um padrao de revisao repetivel? -> criar ou atualizar command em `.claude/commands/`.
- Um papel especialista teria ajudado? -> criar ou atualizar agente em `.claude/agents/`.
- Uma decisao arquitetural nao-obvia foi tomada? -> registrar em `.agents/project/decisions.md`.
- O estado de implementacao mudou? -> atualizar `.agents/project/current-state.md`.
- Um gap novo foi identificado? -> adicionar em `.agents/project/roadmap.md`.

Se nenhuma condicao acima se aplicar, nenhuma atualizacao e necessaria.
