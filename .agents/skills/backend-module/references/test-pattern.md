# Test Pattern

Use the narrowest test that proves the behavior:

- Controller change: update `<domain>.controller.test.ts`.
- Service change: update `<domain>.service.test.ts`.
- Route schema, auth hook, rate limit, or plugin lifecycle: add or update `src/test/integration/*.test.ts`.
- Shared lib change: update the corresponding `src/lib/*.test.ts`.

Mocking:

- Prefer shared mocks from `src/test/mocks/`.
- Mock Prisma at the module boundary.
- Mock AI through `aiAdapter.generate`; do not mock provider clients directly.

Assertions:

- Assert user scoping in Prisma calls.
- Assert response status and response body for error paths.
- Cover validation failures when schema behavior changes.
- Cover empty result, not found, forbidden, conflict, and success paths when relevant.

Commands:

```bash
npm test -- <path-or-pattern>
npm run test:integration -- <path-or-pattern>
npm run build
```
