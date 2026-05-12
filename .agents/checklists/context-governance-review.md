# Checklist de Revisão de Governança de Contexto

Use ao manter arquivos `.agents`, atualizar documentação ou encerrar uma sessão de desenvolvimento.

- A mudança reflete o comportamento real do código, não design aspiracional?
- O fato atualizado pertence ao menor arquivo relevante?
- Fatos duplicados foram removidos ou substituídos por ponteiros?
- `.agents/project/current-state.md` está atualizado quando o estado de implementação mudou?
- `.agents/project/decisions.md` está atualizado para escolhas arquiteturais não-óbvias?
- Referências de skills ainda são precisas para o código atual?
- `scripts/agent-health.ps1` ainda valida com precisão o estado do projeto?
- `.context/` ainda está ausente? Não o recrie.
- `AGENTS.md` e `CLAUDE.md` estão sincronizados?
