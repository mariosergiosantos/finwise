---
name: project-governance
description: Use ao alterar CLAUDE.md, AGENTS.md, agentes, skills, commands ou decisoes arquiteturais do projeto.
---

# Governanca do Projeto

Documentacao e decisoes arquiteturais devem ser coerentes, atualizadas e uteis.

## Workflow

1. Leia `CLAUDE.md` e `AGENTS.md` para entender o estado atual do projeto.
2. Identifique o que precisa ser atualizado: agente, skill, command ou decisao.
3. Mantenha CLAUDE.md e AGENTS.md pequenos; detalhes vao em `.claude/`.
4. Atualize a tabela de agentes em CLAUDE.md ao adicionar novo agente.
5. Atualize a secao de skills em CLAUDE.md ao adicionar nova skill.
6. Atualize a tabela de commands em CLAUDE.md ao adicionar novo command.
7. Registre decisoes arquiteturais relevantes em `.agents/project/`.

## Regras Locais

- Prefira o codigo-fonte a documentacao desatualizada quando houver conflito.
- Documentacao deve refletir o que o codigo realmente faz.
- Decisao critica permanente: admin_db e ADMIN_JWT_SECRET SEPARADOS dos usuarios finais.
- Novos agentes, skills e commands devem ser registrados no CLAUDE.md.
- Memoria duravel do projeto fica em `.agents/project/`, nao em CLAUDE.md.
