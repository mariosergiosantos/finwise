# Layout de Contexto

Estrutura canonica do guidance neste repositorio:

```text
.claude/
|-- skills/         orientacoes procedurais por dominio
|   `-- <skill>.md
|-- commands/       passos de revisao repetiveis
`-- agents/         prompts de perfil especialista

.agents/
`-- project/        estado duravel do projeto
    |-- context-policy.md
    |-- architecture-principles.md
    |-- decisions.md
    |-- current-state.md
    `-- roadmap.md
```

Pontos de entrada:

- `CLAUDE.md` - entrada para o Claude Code; roteia para skills, commands e agentes.
- `AGENTS.md` - espelho para o Codex; mantido em sincronia com `CLAUDE.md`.

Regra de tamanho:

- `CLAUDE.md` e `AGENTS.md` devem permanecer pequenos, com roteamento e regras locais essenciais.
- Detalhes procedurais pertencem a `.claude/skills/` e `.claude/commands/`.
- Detalhes de estado pertencem a `.agents/project/`.
