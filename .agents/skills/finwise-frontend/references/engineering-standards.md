# Engineering Standards

Use this when changing architecture, validation, CI, deployment, or cross-cutting conventions.

## Current Standards

- Frontend: Vite, React 18, TypeScript, Tailwind, shadcn/Radix, React Router, TanStack Query.
- Package manager: npm with `package-lock.json`.
- TypeScript app config is strict in `tsconfig.app.json`.
- Runtime API boundary is REST through `src/lib/api.ts`.
- Backend is external to this repository and owns persistence, Prisma migrations, auth validation, authorization, analytics, invoice parsing, and AI insight generation.

## Design Principles

- Keep pages focused on orchestration and rendering.
- Put data access in domain hooks under `src/hooks/`.
- Keep reusable UI primitives under `src/components/ui/`; do not fork shadcn primitives unless necessary.
- Prefer explicit contracts/types over `any`.
- Use Zod for user-input validation when adding or reshaping forms.
- Keep broad architectural refactors separate from product changes unless the refactor is required to complete the change safely.

## CI And Deployment

- `Dockerfile` builds the frontend and serves static assets with Nginx.
- `nginx.conf` handles SPA fallback routing.
- GitHub Actions live in `.github/workflows/frontend.yml`.
- The workflow assumes a parent folder layout using `working-directory: finwise-hub`; verify this before changing CI paths.

## Quality Debt To Consider

- ESLint currently fails on existing `any` usage and a few generated/shadcn patterns.
- Vitest currently has test drift in hooks and page smoke tests.
- Playwright config exists but critical E2E coverage is minimal.
- Observability/Web Vitals and cross-service correlation IDs are not implemented in the frontend.

## Not Current

- Old `.context` references to direct Supabase access from the frontend are historical.
- Old references to `VITE_BACKEND_URL`, Axios, Groq in the frontend, and frontend database migrations are historical.
