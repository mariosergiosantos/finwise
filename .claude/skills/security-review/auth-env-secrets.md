# Auth, Variáveis de Ambiente e Secrets

JWT:

- Não use secrets JWT de fallback em produção.
- Assine tokens com `sub` estável e claims mínimos.
- Retorne 401 para credenciais inválidas ou expiradas.

Refresh tokens:

- Armazene apenas hashes.
- Rotacione no refresh.
- Revogue no logout.

Ambiente:

- Valide variáveis obrigatórias na inicialização.
- Mantenha `.env.example` alinhado com `src/config/env.ts`.
- Nunca registre em log valores de secrets.

Verificação de consistência de alta prioridade:

- `DATABASE_URL` e `JWT_SECRET` devem ser validados se o app os exigir.
