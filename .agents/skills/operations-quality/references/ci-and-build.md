# CI And Build

## Docker

- `Dockerfile` is multi-stage: Node.js build stage → Nginx serving stage.
- Build output goes to `dist/`; Nginx serves it as static assets.
- `nginx.conf` handles SPA fallback: any path not found falls back to `index.html`.

## CI

- GitHub Actions workflow: `.github/workflows/frontend.yml`.
- The workflow runs from the monorepo root using `working-directory: finwise-hub`.
- Verify this path assumption before changing workflow job definitions or adding new workflows.

## Local Commands

```powershell
npm.cmd run dev        # Vite dev server on :8080
npm.cmd run build      # Production build to dist/
npm.cmd run lint       # ESLint
npm.cmd run test       # Vitest once
npm.cmd run test:watch # Vitest watch mode
```

## TypeScript

- App strict config: `tsconfig.app.json` — `strict: true`, target ES2020.
- Build tools config: `tsconfig.node.json`.
- Do not relax `strict` or `noImplicitAny`.

## Dependencies

- Use `package-lock.json`; do not switch to yarn or pnpm without a deliberate decision.
- Prefer existing packages before adding new dependencies.
- Check `package.json` before installing anything that might already be available.
