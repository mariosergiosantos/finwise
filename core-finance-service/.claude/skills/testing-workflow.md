---
name: testing-workflow
description: Use ao escrever, corrigir ou revisar testes Jest, definir estrategia de mocks, identificar gaps de cobertura ou configurar cobertura minima neste microservico.
---

# Workflow de Testes

Testes devem ser compactos, deterministas e cobrir comportamentos observaveis.

## Workflow

1. Identifique o comportamento a testar (unidade ou integracao).
2. Escolha o menor teste que comprove o comportamento.
3. Mock de dependencias externas: Prisma, Redis, `aiAdapter.generate`, clientes HTTP.
4. Para testes de integracao de rota: use `app.inject()` do Fastify.
5. Cubra caminhos de negacao: feature gate negado, IA falha, arquivo invalido, ownership violado.
6. Execute `npm test` apos mudancas.
7. Execute `npm run test:coverage` ao fechar nova funcionalidade (threshold: 90%).

## Regras de Mock

- Mock de IA externa atraves de `aiAdapter.generate` (nunca `gemini.ts` ou `lmstudio.ts`).
- Mock de Prisma: use `jest.mock('../../lib/prisma')` ou factory de fixtures.
- Mock de Redis: evite dependencias de infraestrutura nos testes unitarios.
- Nao usar dados reais de producao em fixtures de teste.

## Regras Locais

- Threshold de cobertura definido em `jest.config.js`; nao duplique aqui.
- Testes de integracao: `app.inject()` com headers de auth quando necessario.
- Caminhos obrigatorios a cobrir: feature gate negado, IA indisponivel, arquivo invalido, userId incorreto.
- Nova funcionalidade so e considerada pronta com 90% de cobertura global confirmada.
