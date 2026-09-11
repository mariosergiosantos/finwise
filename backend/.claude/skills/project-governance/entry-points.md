# Pontos de Entrada do Agente

## CLAUDE.md vs AGENTS.md

| Arquivo | Agente alvo | Localizacao |
|---|---|---|
| `CLAUDE.md` | Claude Code | `backend/CLAUDE.md` |
| `AGENTS.md` | Codex (OpenAI) | `backend/AGENTS.md` |

Ambos os arquivos devem permanecer estruturalmente equivalentes. Quando um for alterado, o outro deve ser sincronizado.

Diferencas esperadas:

- Linha de cabecalho ("Orientacoes para o Claude Code" vs "Orientacoes para o Codex").
- Terminologia voltada ao agente alvo quando isso melhorar a leitura sem mudar o roteamento.

## Checklist de sincronizacao

Ao alterar `CLAUDE.md`:

- Aplique a mesma mudanca em `AGENTS.md`, ajustando apenas o texto especifico do agente quando necessario.
- Confirme que o roteamento para `.claude/skills/`, `.claude/commands/`, `.claude/agents/` e `.agents/project/` permanece identico.
- Verifique se `context-policy.md` reflete ambos os arquivos como pontos de entrada primarios.
- Se a mudanca introduzir nova regra de engenharia, mantenha a regra resumida nos entrypoints e o detalhamento operacional na camada procedural.
