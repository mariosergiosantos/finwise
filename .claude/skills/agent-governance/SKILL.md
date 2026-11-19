---
name: agent-governance
description: Use ao criar, alterar ou revisar agents, skills, hooks, AGENTS.md ou CLAUDE.md do monorepo, ou quando uma tarefa revelar regra recorrente que deveria virar skill. Diz onde cada coisa mora e como manter o contexto pequeno e certo.
---

# Governança do contexto de IA

## Onde cada coisa mora

| O quê | Onde | Observação |
|---|---|---|
| Visão do monorepo, contratos entre serviços | `AGENTS.md` (raiz) | carregado em toda sessão |
| Visão de um projeto, caminhos, comandos | `<projeto>/AGENTS.md` | o `CLAUDE.md` do projeto só faz `@AGENTS.md` |
| Papel especialista (subagent) | `.claude/agents/<nome>.md` (raiz) | frontmatter com `name`, `description` e, se couber, `tools` e `model` |
| Procedimento recorrente | `.claude/skills/<nome>/SKILL.md` (raiz) | detalhe longo em `references/` dentro da skill |
| Checagem automática | `.claude/hooks/` + `.claude/settings.json` | lógica compartilhada em `.claude/scripts/lib/` |
| Estado e decisões do finwise-hub | `finwise-hub/.claude/project/` | |
| Planos e specs | `docs/superpowers/plans/`, `docs/superpowers/specs/` | |

Tudo mora na raiz porque as sessões começam na raiz do monorepo. O Claude Code só carrega agents e
skills de `.claude/` da pasta onde a sessão começa, e skill precisa ser uma pasta com `SKILL.md`.

## Regras

- Uma regra mora em um lugar só. Antes de criar, procure se já existe (`grep -r` em `.claude/` e nos `AGENTS.md`).
- Regra específica de um serviço entra na seção ou tabela "por serviço" da skill, não numa cópia da skill.
- A `description` é o gatilho: diga **quando** usar, com as palavras que aparecem na tarefa.
- Agent novo só se houver papel recorrente com ferramentas ou modelo diferentes; senão é skill.
- Revisor é somente leitura (`tools: Read, Grep, Glob, Bash, Skill`).
- O código é a verdade. Ao achar instrução que contradiz o código, corrija a instrução.
- Nada de texto decorativo: cada linha precisa mudar o comportamento do agente.

## Verificação

```bash
node scripts/check-agent-context.mjs
```

O script valida o frontmatter de agents e skills, confere se os caminhos citados existem e procura
premissas desatualizadas conhecidas (`INTERNAL_JWT_SECRET`, `test:covarage`, `.agents/`, tokens no
`localStorage`). Rode depois de mexer em qualquer arquivo de contexto.
