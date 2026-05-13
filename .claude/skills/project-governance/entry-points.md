# Pontos de Entrada do Agente

## CLAUDE.md vs AGENTS.md

| Arquivo | Agente alvo | Localização |
|---|---|---|
| `CLAUDE.md` | Claude Code | `backend/CLAUDE.md` |
| `AGENTS.md` | Codex (OpenAI) | `backend/AGENTS.md` |

Ambos os arquivos são estruturalmente idênticos. Quando um for alterado, o outro deve ser sincronizado.

Diferenças esperadas:

- Linha de cabeçalho ("Orientações para o Claude Code" vs "Orientações para o Codex").
- A descrição da skill `project-governance` menciona o arquivo de entrada relevante de cada agente.

## Checklist de sincronização

Ao alterar `CLAUDE.md`:

- Aplique a mesma mudança em `AGENTS.md` substituindo referências a `CLAUDE.md` por `AGENTS.md` onde aplicável.
- Confirme que o roteamento de skills, checklists e agentes permanece idêntico entre os dois.
- Verifique se `context-policy.md` reflete ambos os arquivos como pontos de entrada primários.
