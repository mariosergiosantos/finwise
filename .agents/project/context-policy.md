# Context Policy

Primary agent context lives in:

- `AGENTS.md`
- `.agents/skills/`
- `.agents/checklists/`
- `.agents/agents/`
- `.agents/project/`

Store project knowledge by type:

- procedural guidance belongs in `.agents/skills/`;
- repeatable review steps belong in `.agents/checklists/`;
- specialist role prompts belong in `.agents/agents/`;
- durable project state, decisions, and roadmap belong in `.agents/project/`.

When documentation and source code disagree, source code is operational truth. If the discrepancy matters, update `.agents/project` or the relevant skill/checklist.

## Evolução do contexto ao fim de cada tarefa

Ao concluir qualquer tarefa, avalie se alguma das condições abaixo se aplica:

| Condição | Ação |
|---|---|
| Workflow recorrente introduzido ou consolidado | Criar ou atualizar skill em `.agents/skills/` |
| Padrão de revisão repetível identificado | Criar ou atualizar checklist em `.agents/checklists/` |
| Perfil especialista teria ajudado na execução | Criar ou atualizar agente em `.agents/agents/` |
| Decisão arquitetural não-óbvia tomada | Registrar em `.agents/project/decisions.md` |
| Estado de implementação alterado | Atualizar `.agents/project/current-state.md` |
| Gap novo identificado | Adicionar em `.agents/project/roadmap.md` |

Se nenhuma condição se aplicar, nenhuma atualização é necessária. O objetivo é crescimento sustentável do contexto — não documentar por documentar.
