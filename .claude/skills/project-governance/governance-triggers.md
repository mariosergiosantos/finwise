# Gatilhos de Governança

Use esta referência para decidir quando e onde persistir conhecimento novo ao fim de uma tarefa.

| Situação | Onde persistir |
|---|---|
| Workflow recorrente introduzido ou consolidado | Criar ou atualizar skill em `.agents/skills/` |
| Padrão de revisão repetível identificado | Criar ou atualizar checklist em `.agents/checklists/` |
| Perfil especialista teria ajudado na execução | Criar ou atualizar agente em `.agents/agents/` |
| Decisão arquitetural não-óbvia tomada | Registrar em `.agents/project/decisions.md` |
| Estado de implementação alterado | Atualizar `.agents/project/current-state.md` |
| Gap novo identificado | Adicionar em `.agents/project/roadmap.md` |
| Mudança no layout do `.agents/` ou nos pontos de entrada | Atualizar `CLAUDE.md`, `AGENTS.md` e `context-policy.md` em sincronia |

Se nenhuma condição se aplicar, nenhuma atualização é necessária.

## Ao alterar skills ou checklists

- Mantenha SKILL.md conciso; mova detalhes para `references/`.
- Não duplique regras que já constam em `CLAUDE.md`/`AGENTS.md` ou em `architecture-principles.md`.
- Atualize `CLAUDE.md` e `AGENTS.md` se o roteamento de skills mudar.
