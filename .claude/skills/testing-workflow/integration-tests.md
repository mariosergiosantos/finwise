# Testes de Integração

Use testes com `app.inject()` ao alterar:

- registro de rotas
- schemas de rota Zod
- hooks de auth
- rate limits
- comportamento de upload multipart
- comportamento do handler global de erros

Mantenha fixtures de integração pequenas. Faça mock de dados externos e IA na fronteira, a menos que o teste precise explicitamente da integração real.
