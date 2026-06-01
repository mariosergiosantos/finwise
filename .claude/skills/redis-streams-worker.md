---
description: Use ao alterar workers Redis Streams, consumer groups, retry e processamento assincrono de notificacoes.
---

# Redis Streams Worker

1. Use consumer group para leitura distribuida e at-least-once.
2. Mensagem malformada deve ser reconhecida com `XACK` e log conciso.
3. Registre cada tentativa em `NotificationDeliveryAttempt`.
4. Reenfileire enquanto houver tentativas restantes; apos o limite, marque `FAILED`.
5. Teste sucesso, retry, falha final e mensagens ignoradas.
