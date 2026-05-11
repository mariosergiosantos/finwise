# Auth, Env, And Secrets

JWT:

- Do not use fallback JWT secrets in production.
- Sign tokens with stable `sub` and minimal claims.
- Return 401 for invalid or expired credentials.

Refresh tokens:

- Store only hashes.
- Rotate on refresh.
- Revoke on logout.

Environment:

- Validate required variables at startup.
- Keep `.env.example` aligned with `src/config/env.ts`.
- Never log secret values.

High-priority consistency check:

- `DATABASE_URL` and `JWT_SECRET` should be validated if the app requires them.
