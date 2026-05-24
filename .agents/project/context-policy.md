# Politica de Contexto

Os pontos de entrada do repositorio sao:

- `CLAUDE.md` - instrucoes do projeto para Claude Code
- `AGENTS.md` - instrucoes equivalentes para Codex
- `.claude/skills/` - workflows e orientacoes procedurais por tarefa
- `.claude/commands/` - revisoes repetiveis e checklists operacionais
- `.claude/agents/` - papeis especialistas para execucao ou revisao focada
- `.agents/project/` - estado duravel, principios, decisoes, estado atual e roadmap

Armazene o conhecimento do projeto por tipo:

- orientacoes procedurais e workflows pertencem a `.claude/skills/`;
- revisoes repetiveis pertencem a `.claude/commands/`;
- papeis especialistas pertencem a `.claude/agents/`;
- estado duravel do projeto, decisoes e roadmap pertencem a `.agents/project/`.

Quando documentacao e codigo-fonte divergirem, o codigo e a verdade operacional. Se a divergencia importar, atualize `.agents/project/` ou o arquivo procedural relevante em `.claude/`.

## Evolucao do contexto ao fim de cada tarefa

Ao concluir qualquer tarefa, avalie se alguma das condicoes abaixo se aplica:

| Condicao | Acao |
|---|---|
| Workflow recorrente introduzido ou consolidado | Criar ou atualizar skill em `.claude/skills/` |
| Padrao de revisao repetivel identificado | Criar ou atualizar command em `.claude/commands/` |
| Perfil especialista teria ajudado na execucao | Criar ou atualizar agente em `.claude/agents/` |
| Decisao arquitetural nao-obvia tomada | Registrar em `.agents/project/decisions.md` |
| Estado de implementacao alterado | Atualizar `.agents/project/current-state.md` |
| Gap novo identificado | Adicionar em `.agents/project/roadmap.md` |

Se nenhuma condicao se aplicar, nenhuma atualizacao e necessaria. O objetivo e crescimento sustentavel do contexto, nao documentar por documentar.
