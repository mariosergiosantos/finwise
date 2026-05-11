# Route, Schema, Controller, Service

Route checklist:

- Use `const typedApp = app.withTypeProvider<ZodTypeProvider>()`.
- Add `verifyJWT` for protected routes.
- Include `tags`, `summary`, and `security` in route schemas.
- Attach `body`, `querystring`, and `params` schemas where applicable.
- Put rate limits on public, upload, auth, and AI-cost routes.

Schema checklist:

- Prefer exported Zod schemas from `<domain>.schema.ts`.
- Use `.describe()` for public API fields.
- Use `z.coerce.number()` only when querystring coercion is intended.
- Reuse `idParamSchema`, `paginationSchema`, and date schemas from `src/lib/schemas.ts`.

Controller checklist:

- Parse request inputs explicitly with the same schemas used by routes.
- Derive `userId` from `request.user.sub`.
- Return 404 for missing user-owned resources.
- Return 201 for create and 204 for successful delete.
- Let unexpected errors bubble to the global error handler.

Service checklist:

- Keep Prisma filters explicit.
- Never update or delete by `id` alone for user-owned data.
- Avoid loading unbounded datasets unless the endpoint explicitly needs all rows.
