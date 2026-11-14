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
5. Para workers: mock de Redis, simule mensagens na stream e verifique XACK.
6. Cubra caminhos de negacao: IA falha, JSON invalido, Redis down, service token incorreto.
7. Execute `npm test` apos mudancas.
8. Execute `npm run test:coverage` ao fechar nova funcionalidade (threshold: 90%).

## Regras de Mock

- Mock de IA externa atraves de `aiAdapter.generate` (nunca `gemini.ts` ou `lmstudio.ts`).
- Mock de Prisma: use `jest.mock('../../lib/prisma')` ou factory de fixtures.
- Mock de Redis: use jest.mock para evitar dependencias de infraestrutura.
- Workers: simule mensagens XREADGROUP e verifique que XACK e chamado no sucesso.
- Nao usar dados reais de producao em fixtures de teste.

## Regras Locais

- Threshold de cobertura definido em `jest.config.js`; nao duplique aqui.
- Caminhos obrigatorios a cobrir: IA indisponivel, JSON invalido, service token incorreto, Redis down.
- Mock de IA externa atraves de `aiAdapter.generate`.
- Teste caminhos: IA falha (sem XACK), IA sucesso (com XACK), JSON invalido (sem XACK).
- Nova funcionalidade so e considerada pronta com 90% de cobertura global confirmada.
