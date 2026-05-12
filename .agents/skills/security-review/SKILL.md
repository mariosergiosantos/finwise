---
name: security-review
description: Use when reviewing or changing auth flow, token handling, localStorage, file uploads, or any code touching credentials.
---

# Security Review

Use when working on:

- `src/lib/api.ts` — token injection, refresh flow, 401 handling.
- `src/hooks/useAuth.tsx` — auth context, token storage, session lifecycle.
- `src/hooks/useInvoiceUpload.ts` — file upload handling.
- Any code that touches `localStorage` or `VITE_*` environment variables.

## Key Rules

- Token logic must stay in `api.ts` and `useAuth.tsx` only.
- Failed refresh must dispatch `auth:logout`, clear both localStorage keys, and throw.
- Upload handlers must not set `Content-Type` for multipart; browser manages the boundary.
- Frontend must not implement authorization logic; defer to backend API responses.
- `VITE_*` env vars are public-safe; never put API secrets or credentials in them.
- Never commit `.env` values, tokens, or credentials.

## References

Load only what the task needs:

- Security boundaries, token handling, upload rules: `references/security.md`
