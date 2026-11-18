---
name: lgpd-privacy
description: Use ao alterar fluxos LGPD (consentimento, exportação de dados, exclusão de conta, deletedAt, purge) ou ao adicionar qualquer dado pessoal novo em qualquer serviço, que precisa entrar no export e no purge.
---

# Privacidade (LGPD)

O auth-service orquestra; cada serviço de dados responde pelo que guarda.

## Mapa

- Orquestração: `auth-service/src/modules/privacy/` (`privacy.service.ts`, `purge.service.ts`) e o
  worker `auth-service/src/workers/purge.worker.ts`.
- Cada serviço de dados expõe `GET /internal/users/:id/export` e `DELETE /internal/users/:id`.
- notification-service: `POST /internal/subject-data/export` e `POST /internal/subject-data/purge`.

## Workflow

1. Classifique o fluxo: consentimento, exportação, exclusão (soft delete) ou purge.
2. Consentimento: registre em `UserConsent` e audite em `ConsentLog`.
3. Exclusão de conta: `deletedAt` primeiro (soft delete) e `purgeScheduledAt` agendado; apagamento
   físico só no purge.
4. Toda leitura de usuário autenticado cheque `deletedAt IS NULL`; usuário deletado não aparece em
   nenhuma resposta.
5. **Dado pessoal novo em qualquer serviço** (tabela ou coluna ligada a um usuário): inclua no export
   e no purge daquele serviço, com teste.
6. Teste: usuário sem consentimento, usuário deletado, export completo, purge que apaga tudo.

## Regras

- Exportação é gerada de forma assíncrona e expira depois do download.
- Histórico de consentimento é auditável; não sobrescreva, acrescente.
- Logs nunca levam o conteúdo exportado.
