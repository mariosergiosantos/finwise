# Revisão de Governança de Contexto

Use ao alterar memória de agente ou documentação.

- O contexto padrão permanece pequeno.
- Orientações procedurais ficam em `.agents/skills`.
- Passos de revisão repetidos ficam em `.agents/checklists`.
- Estado duradouro do projeto fica em `.agents/project`.
- Detalhes históricos são migrados para `.agents` ou descartados como desatualizados.
- `CLAUDE.md` e `AGENTS.md` roteiam para o contexto em vez de duplicá-lo.
- Código-fonte prevalece sobre documentação desatualizada quando há conflito.
