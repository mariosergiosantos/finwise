import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === 'string') {
    return value.toLowerCase() === 'true';
  }

  return value;
}, z.boolean());

const envSchema = z
  .object({
    // 'integration-test': suite de integração via Podman/WireMock (ver
    // scripts/test-integration-podman.sh) e container de E2E (ver
    // e2e/README.md). Não desativa mais o rate limit sozinho — ver o
    // comentário de RATE_LIMIT_DISABLED abaixo (achado 13 do pentest
    // 2026-09-26, Ruling P11).
    NODE_ENV: z.enum(['development', 'test', 'integration-test', 'production']).default('development'),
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
    // Achado 13 (pentest 2026-09-26): o bypass do rate limit em src/app.ts checava
    // NODE_ENV === 'integration-test' diretamente — um residuo desse valor em
    // staging/producao desligava o rate limit inteiro, sem nenhum aviso. Agora o
    // bypass depende deste flag explicito, que este schema recusa combinar com
    // NODE_ENV=production (ver superRefine abaixo).
    RATE_LIMIT_DISABLED: booleanFromEnv.default(false),
  })
  .superRefine((value, ctx) => {
    if (value.RATE_LIMIT_DISABLED && value.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['RATE_LIMIT_DISABLED'],
        message: 'RATE_LIMIT_DISABLED nao pode ser true quando NODE_ENV=production.',
      });
    }

    // Achado 7 (pentest 2026-09-26): CORS_ORIGIN=* liberava investimentos,
    // financiamentos e instituicoes para qualquer origem via CORS sem
    // necessidade. @fastify/cors trata "*" dentro do array de origens como
    // wildcard global — a unica forma de garantir uma allowlist explicita em
    // producao e recusar o boot.
    const corsOrigins = value.CORS_ORIGIN.split(',').map((origin) => origin.trim());
    if (value.NODE_ENV === 'production' && corsOrigins.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGIN'],
        message: 'CORS_ORIGIN nao pode ser (ou incluir) * quando NODE_ENV=production; defina uma allowlist explicita de origens.',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables', parsed.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsed.data;
