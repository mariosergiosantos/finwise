# Política de Contexto

O contexto primário do agente fica em:

- `CLAUDE.md` (Claude Code) / `AGENTS.md` (Codex)
- `.agents/skills/`
- `.agents/checklists/`
- `.agents/agents/`
- `.agents/project/`

Armazene o conhecimento do projeto por tipo:

- orientações procedurais pertencem a `.agents/skills/`;
- passos de revisão repetíveis pertencem a `.agents/checklists/`;
- prompts de papel especialista pertencem a `.agents/agents/`;
- estado duradouro do projeto, decisões e roadmap pertencem a `.agents/project/`.

Quando documentação e código-fonte divergirem, o código é a verdade operacional. Se a divergência importar, atualize `.agents/project` ou a skill/checklist relevante.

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
