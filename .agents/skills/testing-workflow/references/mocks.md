# Mocks

Shared mock locations:

- `src/test/mocks/prisma.mock.ts`
- `src/test/mocks/fastify.mock.ts`
- `src/test/mocks/ai-adapter.mock.ts`

Guidelines:

- Reset mocks in `beforeEach`.
- Mock only the model methods used by the test.
- Prefer realistic IDs, dates, and decimal-like values.
- Test invalid and empty cases, not only success.
