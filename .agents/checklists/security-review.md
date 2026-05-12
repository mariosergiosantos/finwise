# Security Review Checklist

Use when changing auth flow, token handling, uploads, or code touching credentials.

- No `.env` values, tokens, or private keys committed.
- `VITE_*` env vars are public-safe (no API secrets in frontend config).
- Token logic confined to `src/lib/api.ts` and `src/hooks/useAuth.tsx`.
- Failed refresh dispatches `auth:logout`, clears both localStorage keys, and throws.
- File upload handlers do not set `Content-Type` for multipart (browser manages boundary).
- Pages do not implement authorization logic; defer to backend API responses.
- No sensitive data logged to console in production-bound code.
- `ProtectedRoute` still guards all non-auth routes.
