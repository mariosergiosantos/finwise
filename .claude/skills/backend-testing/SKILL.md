---
name: backend-testing
description: Use ao escrever, corrigir ou revisar testes Jest dos microserviços backend, definir mocks, achar lacunas de cobertura ou rodar testes de integração (Podman). Lista os caminhos de negação obrigatórios de cada serviço.
---

# Testes backend (Jest)

Testes curtos, determinísticos, que provam comportamento observável. A meta global é 90% de
cobertura; o threshold fica no `jest.config.js` de cada serviço (não duplique o número em outro lugar).

## Workflow

1. Identifique o comportamento alterado e escolha o menor teste que o prove.
2. Feature nova ou bug: escreva o teste primeiro e veja-o falhar pelo motivo certo (TDD).
3. Unitário: mocke Prisma, Redis, `aiAdapter.generate` e clientes HTTP de outros serviços.
4. Rota: teste de integração com `app.inject()` do Fastify, com os headers de auth.
5. Cubra o caminho feliz e os caminhos de negação do serviço (tabela abaixo).
6. Rode `npm test -- <caminho-ou-padrão>` durante o trabalho e `npm run test:coverage` ao fechar a feature.

## Comandos

```bash
npm test -- src/modules/goals          # escopo pequeno
npm run test:coverage                  # fechamento de feature
npm run typecheck                      # tsc --noEmit
npm run test:integration               # Podman + banco real, só este serviço
node scripts/test-integration-all.mjs  # na raiz: os 6 backends em paralelo (--only, --jobs N, --keep)
```

Integração usa containers reais; veja `docs/stack-runtime.md`. Cada serviço tem portas próprias
(Postgres 5441-5446, Redis 6441-6446, WireMock 8441-8446), então nunca precisa rodar um de cada vez
nem parar o stack. Fonte única das portas é o `.env.integration` do serviço (compose, testes e a matriz
do CI concordam): teste e helper leem a URL da env (`WIREMOCK_URL`), sem porta literal. Nunca carregue
`.env.integration` com `source` (o bash tira as aspas do JSON das chaves Ed25519); o runner lê linha a linha.

## Regras de mock

- IA: mocke `aiAdapter.generate`, nunca `gemini.ts` ou `lmstudio.ts`.
- Prisma: `jest.mock('../../lib/prisma')` ou factory de fixtures. Ao mudar o schema, atualize os mocks.
- Redis: mock para não depender de infraestrutura em teste unitário.
- JWT interno: gere um par Ed25519 de teste (ver `src/middlewares/verify-service-token.test.ts`).
- Mock amplo demais esconde contrato quebrado. Prefira afirmar o payload enviado ao outro serviço.
- Nada de dado real de produção em fixture.

## Caminhos de negação obrigatórios

| Serviço | Cubra |
|---|---|
| todos | token inválido ou ausente (401), ownership violado (outro `userId`), input inválido (400), recurso inexistente (404) |
| auth-service | usuário deletado (`deletedAt`), token expirado, refresh reutilizado |
| billing-service | plano inválido, cupom expirado ou esgotado, emissor interno errado |
| core-finance-service | feature gate negado, IA indisponível, JSON de IA inválido, arquivo inválido ou vazio, escopo familiar (membro só lê), patrimônio: enum fora do domínio, operação em status terminal, investimento zerado, financiamento quitado |
| admin-service | SUPPORT em rota de SUPERADMIN (403), token de usuário final em rota admin (401), escrita sem `logAdminAction` |
| ai-service | IA falha (sem XACK), sucesso (com XACK), JSON inválido (sem XACK), Redis fora, service token incorreto |
| notification-service | assinatura inválida do pedido, retry, falha final (`FAILED`), mensagem malformada (XACK + log) |
