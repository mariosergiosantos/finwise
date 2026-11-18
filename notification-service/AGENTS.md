# AGENTS.md

Orientações para agentes de IA ao trabalhar neste microservico de notificacoes.

Mantenha este arquivo pequeno. Procedimentos, agents e hooks ficam no `.claude/` da raiz do monorepo (veja "Agentes e skills" abaixo).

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

## Agentes e skills

Agents, skills e hooks ficam no `.claude/` da **raiz do monorepo** (comece a sessão na raiz). Fluxo
completo de uma feature: skill `dev-workflow`. Antes de commitar: skill `pre-commit`.

Skills mais usadas aqui (`.claude/skills/<nome>/SKILL.md`):

- `backend-module`: rotas, controllers, schemas Zod, services, checklist de endpoint e regras locais por serviço.
- `backend-testing`: Jest, mocks, cobertura de 90%, caminhos de negação obrigatórios.
- `redis-streams-worker`: workers e produtores de Redis Streams.
- `prisma-safe-change`: schema, migrations aditivas (expand/contract), índices, enums.
- `lgpd-privacy`: consentimento, export, exclusão e purge; dado pessoal novo.
- `security-review`: auth, JWT interno Ed25519, gates, rate limit, logs, tokens.
- `ops-quality`: Dockerfile, compose, gateway, CI/CD, env, health check.

Agents úteis: `backend-implementer`, `test-engineer`, `code-reviewer`, `security-reviewer`.

## Regras de Arquitetura

- Endpoints internos usam `x-service-token` e `verifyServiceToken`.
- Controllers ficam finos; regra de negocio fica em services.
- Envio real passa sempre por `NotificationProviderRegistry`.
- Redis Streams usam consumer group e processamento at-least-once; mensagem sem `XACK` e reassumida por `XAUTOCLAIM`.
- Pedido em `notifications.requests` so e aceito com assinatura Ed25519 valida de um emissor em `NOTIFICATION_SENDERS`; pedido invalido e descartado com `XACK` e log.
- Nao registre tokens, secrets, conteudo sensivel de mensagem ou credenciais SMTP.
- Canais ainda nao configurados devem falhar de forma controlada e auditavel.
