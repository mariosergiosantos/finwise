# Checklist de Revisão de Segurança

Use ao alterar fluxo de auth, tratamento de tokens, uploads ou código que toca credenciais.

- Nenhum valor de `.env`, token ou chave privada commitado.
- Variáveis `VITE_*` são seguras para exposição pública (sem secrets de API em configuração do frontend).
- Lógica de token confinada a `src/lib/api.ts` e `src/hooks/useAuth.tsx`.
- Falha no refresh dispara `auth:logout`, limpa ambas as chaves do localStorage e lança exceção.
- Handlers de upload de arquivo não definem `Content-Type` para multipart (o browser gerencia o boundary).
- Páginas não implementam lógica de autorização; delegam às respostas da API do backend.
- Nenhum dado sensível registrado em console em código de produção.
- `ProtectedRoute` ainda guarda todas as rotas não-auth.
