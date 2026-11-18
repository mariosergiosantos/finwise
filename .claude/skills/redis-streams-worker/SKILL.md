---
name: redis-streams-worker
description: Use ao criar ou alterar workers e produtores de Redis Streams (XADD, XREADGROUP, XACK, XAUTOCLAIM) no ai-service, notification-service ou nos produtores de notifications.requests e billing.plan_updated.
---

# Worker de Redis Streams

Workers são at-least-once: precisam ser idempotentes e só confirmar depois de persistir.

## Workflow

1. Leia com consumer group (`XREADGROUP`), com grupo e nome de consumidor próprios do worker.
2. Processe e persista.
3. `XACK` só depois da persistência bem-sucedida.
4. Falha transitória: não confirme; a mensagem volta por reentrega (`XAUTOCLAIM`).
5. Mensagem malformada: confirme com `XACK` e registre um log curto (senão volta para sempre).
6. Limite as tentativas; ao estourar, marque como falha final (dead letter ou status `FAILED`).
7. Shutdown gracioso: termine a mensagem em curso antes de encerrar (`server.ts`).
8. Teste: sucesso (com XACK), falha (sem XACK), malformada (XACK), retry e falha final.

## Streams do sistema

| Stream | Produtores | Consumidor |
|---|---|---|
| `billing.plan_updated` | billing-service | auth, core-finance e outros (invalidação de cache e feature gate) |
| `notifications.requests` | auth, billing, core-finance, admin | notification-service, grupo `notification-service-intake` |
| `notifications.delivery_requests` | notification-service | notification-service, grupo `notification-service-delivery` |
| streams de categorização e insights | core-finance | ai-service |

## Regras

- Pedido em `notifications.requests` é assinado com a chave Ed25519 do emissor. O consumidor valida a
  assinatura antes de qualquer efeito. Cliente produtor: `<serviço>/src/lib/notification-service.client.ts`.
- No notification-service, worker novo usa `runStreamConsumer` (`src/workers/stream-consumer.ts`), e cada
  tentativa fica em `NotificationDeliveryAttempt`.
- No ai-service, falha total de IA não faz XACK (permite retry).
- Nada de dado sensível nos logs do worker.
