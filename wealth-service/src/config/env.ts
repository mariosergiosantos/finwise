import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3005),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  CORS_ORIGIN: z.string().min(1),
  // Visao familiar: consulta os integrantes do grupo no billing-service.
  BILLING_SERVICE_URL: z.url(),
  INTERNAL_JWT_SECRET: z.string().min(32),
  // Achado 7 (pentest 2026-09-26): consulta a marca de revogacao gravada pelo
  // auth-service em DELETE /me. Redis compartilhado com os demais servicos
  // (ver docker/docker-compose.prod.yml, rede `backend`).
  REDIS_URL: z.url(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables', parsed.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsed.data;
