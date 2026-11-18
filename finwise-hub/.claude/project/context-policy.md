# Política de Contexto

O contexto dos agentes de IA fica em dois níveis:

- `finwise-hub/AGENTS.md`: ponto de entrada conciso deste app (o `CLAUDE.md` só importa este arquivo).
- `.claude/` na **raiz do monorepo**: agents, skills e hooks compartilhados por todos os projetos.
  As skills do frontend são `frontend-hooks`, `frontend-pages` e `frontend-testing`, além das transversais
  `security-review` e `ops-quality`. Os detalhes do finwise-hub ficam em `references/finwise-hub-*.md`
  dentro de cada skill.
- `finwise-hub/.claude/project/` (esta pasta): estado duradouro do app, ou seja, decisões, princípios,
  estado atual e roadmap.

## O que Vai Onde

- Procedimento recorrente (como implementar um hook, adicionar uma rota): skill na raiz,
  `.claude/skills/<skill>/SKILL.md`, e o detalhe longo em `references/`.
- Papel especialista (implementador, revisor, QA): agent na raiz, `.claude/agents/<agent>.md`.
- Estado duradouro (o que está construído, decisões, dívida conhecida): esta pasta.
  - `current-state.md`: mudanças no status de implementação.
  - `decisions.md`: decisões arquiteturais não-óbvias.
  - `roadmap.md`: gaps novos ou itens concluídos.
  - `architecture-principles.md`: regras de design principais.
- Regras de todo o repositório: `AGENTS.md` da raiz.

## Regras

- Não duplique fatos entre arquivos. Se um fato está no código, aponte para o código.
- Quando documentação e código-fonte divergirem, o código é a verdade operacional.
- Atualize o menor arquivo que possui o fato.
- `.context/` e `.agents/` foram removidos. Não os recrie.

## Evolução do contexto ao fim de cada tarefa

| Condição | Ação |
|---|---|
| Workflow recorrente introduzido ou consolidado | Criar ou atualizar skill em `.claude/skills/` (raiz) |
| Papel especialista teria ajudado | Criar ou atualizar agent em `.claude/agents/` (raiz) |
| Decisão arquitetural não-óbvia tomada | Registrar em `decisions.md` |
| Estado de implementação alterado | Atualizar `current-state.md` |
| Gap novo identificado | Adicionar em `roadmap.md` |

Se nenhuma condição se aplicar, nenhuma atualização é necessária.

## Saúde do Contexto

Na raiz do monorepo, `node scripts/check-agent-context.mjs` valida a estrutura de agents e skills e
procura premissas desatualizadas conhecidas.
