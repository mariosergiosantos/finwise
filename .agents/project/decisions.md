# Decisions

Non-obvious architectural decisions. Does not duplicate what is clear from `package.json` or source code.

## Token storage in localStorage

JWT tokens are stored in `localStorage` rather than `httpOnly` cookies.

Tradeoff: XSS risk vs. operational simplicity. `httpOnly` cookies would require CORS cookie credentials, SameSite configuration, and backend cookie handling. Accepted because:
- The backend rotates refresh tokens on every use.
- Short-lived access tokens (15 min) limit exposure window.
- The app is a single-origin SPA with no third-party script execution risk beyond CDN dependencies.

If XSS exposure becomes a real concern, migrate to `httpOnly` cookies coordinated with the backend CORS setup.

## No Redux or Zustand

TanStack Query handles 95%+ of state (server state). The only client-only state is auth session, handled by a React context. Adding a client state library would be premature and introduce an extra mental model with no current benefit.

## Concurrent 401 retry queue in api.ts

`api.ts` serializes concurrent 401 responses through a queue rather than triggering multiple refresh calls. This prevents race conditions when multiple hooks fire simultaneously on page load. The queue is in-memory and resets on page reload.

## Query key scoping with user.id

All authenticated query keys include `user?.id` as the second segment. This prevents stale cached data from leaking across user sessions in the same browser (e.g., after logout + re-login with a different account within the same tab).

## shadcn/Radix over third-party component library

Headless Radix primitives with Tailwind CSS styling avoids lock-in to an opinionated design system. shadcn's copy-owned model means primitives live in source and can be customized without forking a dependency.

## Vitest over Jest

Native ESM support, Vite plugin integration, and faster test feedback in dev. No config translation layer between Vite and Jest transforms.
