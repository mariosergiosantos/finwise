# Fronteira de Upload

Checklist:

- Rotas de upload protegidas usam `verifyJWT`.
- Rate limit por rota existe para endpoints de upload caros.
- Limites de tamanho multipart são aplicados.
- Arquivos não suportados ou ausentes retornam erros claros para o cliente.
- Logs incluem o nome do arquivo apenas quando seguro e nunca incluem conteúdo do arquivo.
- Tipo MIME e nome do arquivo são tratados como dicas, não como prova confiável.
