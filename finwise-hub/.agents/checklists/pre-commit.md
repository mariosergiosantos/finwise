# Checklist Pré-Commit

Use após mudanças no código.

- Execute `npm.cmd run lint` — note novos problemas; não os ignore silenciosamente.
- Execute `npm.cmd run test` — confirme que os testes passam, ou documente drift conhecido em `references/testing.md`.
- Execute `npm.cmd run test:covarage` ao entregar nova funcionalidade ou alterar fluxos relevantes; confirme mínimo global de `90%` em `statements` e `lines`.
- Execute `npm.cmd run build` quando contratos TypeScript mudaram.
- Confirme que nenhum token, credencial ou valor de `.env` foi commitado.
- Confirme que páginas não chamam `api.*` diretamente.
- Confirme que query keys autenticadas incluem `user?.id`.
- Confirme que mutations invalidam famílias de query key afetadas.
- Resuma arquivos alterados e resultados de testes.

## Avaliação de contexto de agente

Ao finalizar qualquer tarefa, responda:

- A tarefa introduziu um workflow recorrente? → criar ou atualizar um skill em `.agents/skills/`.
- A tarefa revelou um padrão de revisão repetível? → criar ou atualizar um checklist em `.agents/checklists/`.
- Um perfil especialista teria ajudado na execução ou revisão? → criar ou atualizar um agente em `.agents/agents/`.
- Uma decisão arquitetural não-óbvia foi tomada? → registrar em `.agents/project/decisions.md`.
- O estado de implementação mudou? → atualizar `.agents/project/current-state.md`.
- Um gap novo foi identificado? → adicionar em `.agents/project/roadmap.md`.

Se nenhuma das condições acima se aplicar, nenhuma atualização é necessária.
