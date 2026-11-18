---
name: pre-commit
description: Use antes de commitar, abrir PR ou declarar uma tarefa pronta. Roda lint, typecheck e testes só nos projetos afetados e passa o checklist do monorepo (segredos, migrations aditivas, contratos entre serviços, LGPD, gateway, docs).
---

# Pré-commit

Evidência antes de afirmação: só diga que está pronto depois de ver os comandos passarem.

## 1. Checagens automáticas

```bash
node .claude/scripts/check-affected.mjs                  # mudanças não commitadas
node .claude/scripts/check-affected.mjs --base main      # branch inteira, antes de PR
node .claude/scripts/check-affected.mjs --coverage       # feature nova: cobertura de 90%
```

O script descobre os projetos afetados pelo git e roda lint, typecheck e testes unitários de cada um.
Nos hubs, o typecheck só reprova erros nos arquivos alterados (há dívida antiga e o CI não faz
typecheck lá). Integração (Podman) e E2E ficam de fora; rode quando a mudança pedir
(`npm run test:integration`, agent `qa-engineer`).

Se algo falhar, corrija ou explique por que não é desta mudança. Não diga "passou" sem a saída.

## 2. Checklist manual (só o que se aplica ao diff)

- [ ] `git diff --cached` sem `.env`, token, chave privada, `sk_live_`, dado real de usuário.
- [ ] Migration nova é aditiva (expand/contract) e nenhuma migration antiga foi editada.
- [ ] Contrato entre serviços mudou? Os dois lados e os testes dos dois lados foram atualizados.
- [ ] `merchantKey` alterado nos dois serviços (ai-service e core-finance-service) igualmente.
- [ ] Rota nova exposta ao app tem entrada em `docker/nginx/api-routes.conf`.
- [ ] Rota nova do finwise-hub: `APP_ROUTE_PATHS` e `map $app_route` do `nginx.conf`.
- [ ] Variável de ambiente nova: `src/config/env.ts`, `.env.example` e compose.
- [ ] Dado pessoal novo no export e no purge LGPD.
- [ ] `AGENTS.md` ou skill desatualizados pela mudança foram atualizados (o código é a verdade).

## 3. Resumo para o commit

Liste os arquivos alterados por projeto, os comandos rodados com o resultado e o que ficou pendente.
Mensagem de commit no padrão do repo (`feat(escopo): ...`, `fix(escopo): ...`), em português.
