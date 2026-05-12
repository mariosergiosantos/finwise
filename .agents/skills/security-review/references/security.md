# Security

## Token Handling

- Tokens live in `localStorage` as `finwise-token` (access) and `finwise-refresh-token`.
- Both are cleared on logout or failed refresh; do not leave orphan tokens in storage.
- The access token has a 15-minute TTL; the backend rotates refresh tokens on every use.
- Do not read or write tokens outside of `src/lib/api.ts` and `src/hooks/useAuth.tsx`.

## Auth Flow Safety

- Failed `POST /auth/refresh` must dispatch `window.dispatchEvent(new Event('auth:logout'))`, remove both tokens, and throw — in that order.
- `ProtectedRoute` in `src/App.tsx` guards all non-auth routes; do not bypass it.
- The concurrent 401 queue in `api.ts` prevents multiple simultaneous refresh calls; preserve that logic.

## Upload Security

- `api.upload()` uses bare `fetch` with `FormData`; do not add `Content-Type` manually.
- Letting the browser set the multipart boundary is the correct behavior.

## Environment and Secrets

- `VITE_API_URL` is public frontend config; safe to expose.
- No other secrets belong in frontend environment variables.
- Never commit real `.env` values, JWT tokens, or private keys.

## Authorization Boundary

- The frontend enforces only authentication gating (is the user logged in?).
- All resource-level authorization (does this user own this resource?) belongs to the backend API.
- Do not add frontend-side ownership checks for backend resources.
