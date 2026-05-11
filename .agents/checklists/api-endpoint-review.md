# API Endpoint Review

Use when adding or changing an endpoint.

- Route has `tags`, `summary`, and auth `security` when protected.
- Protected route registers `verifyJWT`.
- Body, params, and querystring use Zod schemas.
- Controller explicitly parses inputs used outside Fastify validation.
- User-owned records are scoped by `userId`.
- Create returns 201.
- Delete returns 204 when successful.
- Not found, forbidden, conflict, and validation paths are tested when relevant.
- Swagger descriptions avoid implementation details and secrets.
