# AGENTS.md

Orientacoes para o Codex ao trabalhar neste microservico de notificacoes.

Mantenha este arquivo pequeno. A camada procedural canonica fica em `.claude/`; a memoria duravel do projeto pode ficar em `.agents/project/` quando existir.

## Visao Geral do Projeto

Microservico interno de notificacoes do FinWise Hub. API REST Fastify 5 com TypeScript, PostgreSQL via Prisma, validacao Zod, Redis Streams para entrega assincrona e Jest. A v1 envia e-mail via SMTP generico e deixa adapters explicitos para SMS, WhatsApp e push notification.

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros e rotas.
- `src/server.ts` - Bootstrap HTTP e inicializacao do worker.
- `src/modules/notifications/` - Contrato interno, controller e service de notificacoes.
- `src/providers/` - Abstracao de canais e provider SMTP.
- `src/workers/intake.worker.ts` - Consome `notifications.requests`: pedidos publicados pelos servicos produtores (caminho principal de entrada; substitui a chamada HTTP).
- `src/workers/delivery.worker.ts` - Consome `notifications.delivery_requests` via Redis Streams.
- `src/workers/stream-consumer.ts` - Loop compartilhado: consumer group, leitura e reentrega de pendentes (`XAUTOCLAIM`).
- `src/config/env.ts` - Validacao de variaveis de ambiente.
- `prisma/schema.prisma` - Auditoria de notificacoes e tentativas.

## Comandos

```bash
npm run dev
npm run build
npm start

npm test
npm run test:coverage

npx prisma migrate dev
npx prisma generate
```

Os thresholds de cobertura ficam em `jest.config.js`. Nova funcionalidade deve manter 90% global e cobrir pelo menos 60% do fluxo funcional automatizado.

## Roteamento de Skills

Antes de editar, carregue a skill de menor escopo relevante em `.claude/skills/`:

- Modulos, rotas, schemas e services: `.claude/skills/service-module.md`.
- Workers Redis Streams: `.claude/skills/redis-streams-worker.md`.
- Schema Prisma e migracoes: `.claude/skills/prisma-safe-change.md`.
- Service token, variaveis e logs: `.claude/skills/security-review.md`.
- Testes Jest e cobertura: `.claude/skills/testing-workflow.md`.
- Docker, health check e scripts: `.claude/skills/operations-quality.md`.
- Governanca de contexto: `.claude/skills/project-governance.md`.

## Regras de Arquitetura

- Endpoints internos usam `x-service-token` e `verifyServiceToken`.
- Controllers ficam finos; regra de negocio fica em services.
- Envio real passa sempre por `NotificationProviderRegistry`.
- Redis Streams usam consumer group e processamento at-least-once; mensagem sem `XACK` e reassumida por `XAUTOCLAIM`.
- Pedido em `notifications.requests` so e aceito com assinatura Ed25519 valida de um emissor em `NOTIFICATION_SENDERS`; pedido invalido e descartado com `XACK` e log.
- Nao registre tokens, secrets, conteudo sensivel de mensagem ou credenciais SMTP.
- Canais ainda nao configurados devem falhar de forma controlada e auditavel.
