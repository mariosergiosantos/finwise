# Checklist Pré-Commit

Use após mudanças no código.

- Execute o comando Jest de menor escopo relevante.
- Em nova funcionalidade, execute `npm run test:coverage` e confirme cobertura global mínima de 90%.
- Execute `npm run build` quando contratos TypeScript mudaram.
- Verifique `git diff --check`.
- Confirme que nenhum secret, token, prompt bruto ou conteúdo de arquivo enviado foi registrado em log ou commitado.
- Confirme que documentação ou arquivos de contexto foram alterados apenas quando comportamento ou workflow mudou.
- Resuma arquivos alterados e comandos de teste.

## Avaliação de contexto de agente

Ao finalizar qualquer tarefa, responda:

- A tarefa introduziu um workflow recorrente? → criar ou atualizar um skill em `.agents/skills/`.
- A tarefa revelou um padrão de revisão repetível? → criar ou atualizar um checklist em `.agents/checklists/`.
- Um perfil especialista teria ajudado na execução ou revisão? → criar ou atualizar um agente em `.agents/agents/`.
- Uma decisão arquitetural não-óbvia foi tomada? → registrar em `.agents/project/decisions.md`.
- O estado de implementação mudou? → atualizar `.agents/project/current-state.md`.
- Um gap novo foi identificado? → adicionar em `.agents/project/roadmap.md`.

Se nenhuma das condições acima se aplicar, nenhuma atualização é necessária.
