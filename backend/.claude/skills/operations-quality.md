---
name: operations-quality
description: Use ao alterar CI/CD, Docker, docker-compose, health checks, métricas, infraestrutura de logging, auditoria de dependências, versões do Node, scripts npm ou prontidão operacional.
---

# Qualidade Operacional

Mudanças operacionais devem ser reproduzíveis, observáveis e seguras por padrão.

## Workflow

1. Inspecione `package.json`, arquivos Docker, workflow CI e configuração relevante de plugins do app.
2. Mantenha comandos locais de desenvolvimento e CI alinhados.
3. Verifique variáveis de ambiente necessárias para build, testes, runtime, Prisma, Redis e IA.
4. Preserve o comportamento de `/health`, `/metrics` e logging estruturado.
5. Adicione testes para comportamento verificável com `app.inject()`.
6. Execute `npm run build` e o comando de teste de menor escopo relevante.

## Referências Obrigatórias

- Leia `.claude/skills/operations-quality/ci-docker.md` para mudanças em CI e containers.
- Leia `.claude/skills/operations-quality/observability.md` para mudanças em health, métricas e logging.
- Leia `.claude/skills/operations-quality/dependencies.md` para mudanças em pacotes e auditorias.
