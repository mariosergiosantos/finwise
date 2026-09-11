---
name: project-governance
description: Use ao alterar CLAUDE.md, AGENTS.md, memoria do projeto, decisoes de arquitetura, roadmap ou estrutura de governanca de contexto.
---

# Governanca do Projeto

Documentacao de governanca deve ser pequena, precisa e util para agentes.

## Workflow

1. Leia CLAUDE.md e AGENTS.md para entender o estado atual.
2. Identifique o que esta desatualizado ou ausente.
3. Proponha mudancas minimas e especificas; evite texto decorativo.
4. Para decisoes arquiteturais: registre em `.agents/project/decisions.md`.
5. Para estado atual e roadmap: atualize `.agents/project/`.
6. Mantenha CLAUDE.md e AGENTS.md como pontos de entrada pequenos.

## Distribuicao de Contexto

- `CLAUDE.md` / `AGENTS.md` - visao geral, caminhos principais, comandos, roteamento de skills.
- `.claude/skills/` - orientacoes procedurais e workflows por tipo de tarefa.
- `.claude/commands/` - revisoes repetiveis com checklists operacionais.
- `.claude/agents/` - papeis especialistas com responsabilidades claras.
- `.agents/project/` - memoria duravel: principios, decisoes, estado, roadmap.

## Regras Locais

- Detalhes proceduais vao para `.claude/skills/`, nao para CLAUDE.md.
- Decisoes nao-obvias precisam de contexto: o que foi considerado, por que essa escolha.
- Novos agentes e skills so entram quando ha necessidade recorrente comprovada.
- A skill `redis-streams-worker.md` e especifica deste servico; mantenha-a atualizada.
- Prefira codigo-fonte a documentacao quando houver conflito de informacao.
