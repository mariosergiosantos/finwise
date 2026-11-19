/**
 * Achado 14b do pentest 2026-09-26: nenhuma rota deste serviço tinha rate limit,
 * apesar do plugin @fastify/rate-limit já estar registrado (`global: false`,
 * ver `src/app.ts`) — cada rota precisa opt-in via `config.rateLimit`.
 *
 * Limite alinhado ao já praticado nas rotas de dados/CRUD de admin-service
 * (`default-categories`, `admins`): 60 requisições por minuto por rota.
 */
export const DATA_ROUTE_RATE_LIMIT = { max: 60, timeWindow: '1 minute' } as const;
