---
name: dev-workflow
description: Use ao começar uma feature, correção ou refatoração não trivial no monorepo FinWise. Define o fluxo ponta a ponta com os agents do projeto (implementação com TDD, testes, code review, segurança e QA) e quando usar cada skill do superpowers.
---

# Fluxo de desenvolvimento com agents

O agente principal orquestra; os subagents fazem trabalho focado e devolvem um relatório. Passe a
cada subagent o contexto que ele não tem: a tarefa exata, os arquivos, o requisito e os comandos
de verificação. Subagent não vê esta conversa.

## Tamanho da tarefa

- **Pequena** (um arquivo, correção óbvia): faça direto, com teste, e rode `pre-commit`.
- **Média ou grande:** siga as etapas abaixo.
- **Bug:** comece por `superpowers:systematic-debugging`. Peça ao `test-engineer` o teste que
  reproduz o bug antes de corrigir.

## Etapas

1. **Entender e decidir** com `superpowers:brainstorming`, para fechar o que será feito com o usuário.
2. **Planejar** com `superpowers:writing-plans`. O plano fica em `docs/superpowers/plans/` e é feito de
   tarefas pequenas e independentes, com arquivos e comandos de verificação.
3. **Isolar**, se a branch atual tem trabalho não commitado de outra coisa: `superpowers:using-git-worktrees`.
4. **Implementar** com `superpowers:subagent-driven-development`, uma tarefa por vez:
   - `backend-implementer` ou `frontend-implementer`, sempre com TDD (`superpowers:test-driven-development`);
   - tarefa independente de outra pode rodar em paralelo (`superpowers:dispatching-parallel-agents`),
     desde que não toquem os mesmos arquivos.
5. **Testar:** `test-engineer` para lacunas de cobertura e caminhos de negação que o implementador não cobriu.
6. **Revisar em paralelo:**
   - `code-reviewer` sobre `git diff main...HEAD` (corretude, contratos, domínio, testes);
   - `security-reviewer` quando a mudança toca auth, rotas, pagamentos, upload ou dados sensíveis;
   - opcional: a skill nativa `/code-review` como segunda opinião.
   Trate o retorno com `superpowers:receiving-code-review`: verifique cada achado antes de aplicar e
   rebata o que estiver errado.
7. **QA:** `qa-engineer` quando há mudança visível ao usuário ou fluxo coberto pelo E2E (precisa do
   stack Podman de pé).
8. **Fechar:** skill `pre-commit`, `superpowers:verification-before-completion`, e
   `superpowers:finishing-a-development-branch` para decidir merge ou PR.

## Regras de orquestração

- Não peça a um revisor que corrija: ele reporta, e o implementador (ou você) corrige.
- Achado de revisão vira tarefa pequena com teste; depois, revise de novo só aquele ponto.
- Não abra mais subagents do que tarefas reais. Trabalho que você resolve em 2 ou 3 chamadas de
  ferramenta, faça direto.
- Ao terminar, atualize a memória do projeto se algo não óbvio mudou (decisão, pendência, tropeço).
