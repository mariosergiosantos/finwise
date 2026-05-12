# Layout de Contexto

Estrutura canônica do diretório `.agents/`:

```text
.agents/
├── skills/         orientações procedurais por domínio
│   └── <skill>/
│       ├── SKILL.md
│       └── references/   detalhes de referência carregados sob demanda
├── checklists/     passos de revisão repetíveis
├── agents/         prompts de perfil especialista
└── project/        estado duradouro do projeto
    ├── context-policy.md
    ├── architecture-principles.md
    ├── decisions.md
    ├── current-state.md
    └── roadmap.md
```

Pontos de entrada:

- `CLAUDE.md` — entrada para o Claude Code; roteia para skills, checklists e agentes.
- `AGENTS.md` — espelho para o Codex; mantido em sincronia com `CLAUDE.md`.

Regra de tamanho:

- `CLAUDE.md` e `AGENTS.md` devem permanecer pequenos — apenas roteamento e regras locais essenciais.
- Detalhes procedurais pertencem a `skills/`; detalhes de estado pertencem a `project/`.
