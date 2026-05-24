# Política de Contexto

O contexto primário do agente fica em:

- `CLAUDE.md` — instruções do projeto
- `.claude/agents/` — sub-agentes especializados (Claude Code nativo)
- `.claude/commands/` — slash commands de revisão (Claude Code nativo)
- `.agents/skills/*/references/` — referências técnicas detalhadas
- `.agents/project/` — estado duradouro, decisões e roadmap

Armazene o conhecimento do projeto por tipo:

- orientações procedurais e workflows pertencem aos agentes em `.claude/agents/`;
- slash commands de revisão repetível pertencem a `.claude/commands/`;
- referências técnicas detalhadas pertencem a `.agents/skills/*/references/`;
- estado duradouro do projeto, decisões e roadmap pertencem a `.agents/project/`.

Quando documentação e código-fonte divergirem, o código é a verdade operacional. Se a divergência importar, atualize `.agents/project` ou a skill/checklist relevante.

## Evolução do contexto ao fim de cada tarefa

Ao concluir qualquer tarefa, avalie se alguma das condições abaixo se aplica:

| Condição | Ação |
|---|---|
| Workflow recorrente introduzido ou consolidado | Criar ou atualizar agente em `.claude/agents/` |
| Padrão de revisão repetível identificado | Criar ou atualizar command em `.claude/commands/` |
| Perfil especialista teria ajudado na execução | Criar ou atualizar agente em `.claude/agents/` |
| Decisão arquitetural não-óbvia tomada | Registrar em `.agents/project/decisions.md` |
| Estado de implementação alterado | Atualizar `.agents/project/current-state.md` |
| Gap novo identificado | Adicionar em `.agents/project/roadmap.md` |

Se nenhuma condição se aplicar, nenhuma atualização é necessária. O objetivo é crescimento sustentável do contexto — não documentar por documentar.
