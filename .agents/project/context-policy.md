# Política de Contexto

O contexto primário do agente fica em:

- `AGENTS.md` — ponto de entrada conciso e roteador.
- `.agents/skills/` — orientações procedurais por tipo de tarefa.
- `.agents/checklists/` — passos de revisão repetíveis.
- `.agents/agents/` — prompts de papel especialista.
- `.agents/project/` — estado duradouro do projeto, decisões e roadmap.

## O que Vai Onde

- Orientações procedurais (como implementar um hook, adicionar uma rota): `.agents/skills/<skill-name>/references/`.
- Passos de revisão repetíveis (pré-commit, segurança): `.agents/checklists/`.
- Enquadramento de papel especialista (implementador, revisor): `.agents/agents/`.
- Estado duradouro (o que está construído, decisões chave, dívida conhecida): `.agents/project/`.
  - `current-state.md` — mudanças no status de implementação.
  - `decisions.md` — decisões arquiteturais não-óbvias.
  - `roadmap.md` — novos gaps ou itens concluídos.
  - `architecture-principles.md` — regras de design principais.
- Roteamento e regras de todo o repositório: `AGENTS.md`.

## Regras

- Não duplique fatos entre arquivos. Se um fato está no código, aponte para o código.
- Quando documentação e código-fonte divergirem, o código é a verdade operacional.
- Atualize o menor arquivo que possui o fato. Não propague mudanças para múltiplos arquivos.
- `.context/` foi removido. Não o recrie.
- `AGENTS.md` e `CLAUDE.md` são equivalentes; mantenha-os sincronizados.

## Evolução do contexto ao fim de cada tarefa

Ao concluir qualquer tarefa, avalie se alguma das condições abaixo se aplica:

| Condição | Ação |
|---|---|
| Workflow recorrente introduzido ou consolidado | Criar ou atualizar skill em `.agents/skills/` |
| Padrão de revisão repetível identificado | Criar ou atualizar checklist em `.agents/checklists/` |
| Perfil especialista teria ajudado na execução | Criar ou atualizar agente em `.agents/agents/` |
| Decisão arquitetural não-óbvia tomada | Registrar em `.agents/project/decisions.md` |
| Estado de implementação alterado | Atualizar `.agents/project/current-state.md` |
| Gap novo identificado | Adicionar em `.agents/project/roadmap.md` |

Se nenhuma condição se aplicar, nenhuma atualização é necessária. O objetivo é crescimento sustentável do contexto — não documentar por documentar.

## Saúde do Contexto

Execute `.\scripts\agent-health.cmd` para validar a estrutura do projeto e detectar premissas desatualizadas.
