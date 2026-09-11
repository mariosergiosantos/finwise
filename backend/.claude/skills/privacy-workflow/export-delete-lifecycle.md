# Exportacao e Exclusao

Contrato atual do modulo de privacidade:

- `POST /privacy/me/export` cria `dataExportRequest` com status `pending`.
- repeticao em menos de 24h para requests `pending`, `processing` ou `ready` devolve `429`.
- o job muda o status para `processing`, gera arquivo gzip e marca `ready` com expiracao de 7 dias.
- `GET /privacy/me/export/download/:id` exige ownership, status `ready`, arquivo existente e link nao expirado.
- `DELETE /privacy/me` faz soft-delete e agenda purge em 30 dias, alem de revogar refresh tokens.

Checklist:

- nao exponha `filePath` bruto ou conteudo exportado em logs;
- trate `404`, `409` e `410` explicitamente no download;
- preserve ownership por `userId` em listagem e download;
- se `EXPORT_DIR` mudar, reflita isso tambem na documentacao operacional e testes.
