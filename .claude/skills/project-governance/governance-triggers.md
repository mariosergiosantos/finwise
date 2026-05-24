# Gatilhos de Governanca

Use esta referencia para decidir quando e onde persistir conhecimento novo ao fim de uma tarefa.

| Situacao | Onde persistir |
|---|---|
| Workflow recorrente introduzido ou consolidado | Criar ou atualizar skill em `.claude/skills/` |
| Padrao de revisao repetivel identificado | Criar ou atualizar command em `.claude/commands/` |
| Perfil especialista teria ajudado na execucao | Criar ou atualizar agente em `.claude/agents/` |
| Decisao arquitetural nao-obvia tomada | Registrar em `.agents/project/decisions.md` |
| Estado de implementacao alterado | Atualizar `.agents/project/current-state.md` |
| Gap novo identificado | Adicionar em `.agents/project/roadmap.md` |
| Mudanca no layout de contexto ou nos pontos de entrada | Atualizar `CLAUDE.md`, `AGENTS.md` e `context-policy.md` em sincronia |

Se nenhuma condicao se aplicar, nenhuma atualizacao e necessaria.

## Ao alterar skills ou commands

- Mantenha as skills concisas; mova detalhes para referencias ou arquivos auxiliares quando necessario.
- Nao duplique regras que ja constam em `CLAUDE.md`, `AGENTS.md` ou `architecture-principles.md`.
- Atualize `CLAUDE.md` e `AGENTS.md` se o roteamento de skills, commands ou agentes mudar.
