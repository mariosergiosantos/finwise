---
name: redis-streams-worker
description: Use ao criar ou alterar workers Redis Streams, consumer groups, processamento assincrono ou integracao com filas de IA neste microservico.
---

# Worker Redis Streams

Workers devem ser resilientes, idempotentes e usar consumer groups.

## Workflow

1. Use XREADGROUP para leitura com consumer group.
2. Defina grupo e consumer name exclusivos por worker.
3. Processe mensagem, chame servico de IA ou persistencia.
4. Execute XACK para confirmar processamento bem-sucedido.
5. Trate erros: nao fazer ACK em falha, permitir retry.
6. Implemente limite de retries para mensagens com falha recorrente (dead letter).
7. Adicione logs estruturados para cada mensagem processada.
8. Adicione testes mockando Redis e `aiAdapter.generate`.

## Regras Locais

- Consumer groups garantem at-least-once delivery.
- Workers inicializados junto ao servidor em `server.ts`.
- Mensagens nao processadas permanecem na stream para retry.
- Use `XPENDING` para monitorar mensagens pendentes.
- Nao inclua dados sensiveis nos logs de worker.
- XACK deve ocorrer somente apos persistencia bem-sucedida no banco.
- Shutdown graceful: o worker deve terminar o processamento em curso antes de encerrar.
