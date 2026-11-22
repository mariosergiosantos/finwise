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
    NODE_ENV: z.enum(['development', 'test', 'integration-test', 'production']).default('development'),
    PORT: z.coerce.number().default(3003),
    DATABASE_URL: z.url(),
    JWT_SECRET: z.string().min(32),
    // Achado I5 (pentest 2026-09-26): antes um unico INTERNAL_JWT_SECRET (HMAC) era
    // compartilhado pelos 7 servicos — quem o tivesse forjava qualquer `iss`. Agora
    // cada servico assina com a propria chave privada Ed25519 (JWK) e so aceita a
    // assinatura de um `iss` cuja chave publica esteja no mapa abaixo. Ver
    // `src/lib/internal-jwt.ts` e `scripts/generate-internal-keys.mjs` na raiz do repo.
    INTERNAL_JWT_PRIVATE_KEY: z.string().min(1),
    INTERNAL_JWT_PUBLIC_KEYS: z.string().min(1),
    REDIS_URL: z.url(),
    CORS_ORIGIN: z.string().min(1),
    AUTH_SERVICE_URL: z.url(),
    PAYMENTS_ENABLED: booleanFromEnv.default(false),
    // BIL-01 (auditoria QA 2026-11-21): com PAYMENTS_ENABLED=false, PUT /subscriptions/me/plan
    // trocava para plano pago sem cobrança — em produção, qualquer usuário virava PRO de graça.
    // A troca direta (modo demonstração) agora depende deste flag. Sem valor, vale true fora de
    // produção e false com NODE_ENV=production (ver transform abaixo). O stack local em
    // container roda com NODE_ENV=production e liga o flag no próprio compose.
    ALLOW_DEMO_PLAN_CHANGE: booleanFromEnv.optional(),
    PAYMENT_PROVIDER: z.enum(['stripe', 'mercadopago']).default('stripe'),
    PAYMENT_API_BASE_URL: z.url(),
    PAYMENT_API_KEY: z.string().default(''),
    PAYMENT_WEBHOOK_SECRET: z.string().default(''),
    PAYMENT_SUCCESS_URL: z.url(),
    PAYMENT_CANCEL_URL: z.url(),
    // Achado 13 (pentest 2026-09-26): o bypass do rate limit em src/app.ts checava
    // NODE_ENV === 'integration-test' diretamente — um residuo desse valor em
    // staging/producao desligava o rate limit inteiro, sem nenhum aviso. Agora o
    // bypass depende deste flag explicito, que este schema recusa combinar com
    // NODE_ENV=production (ver superRefine abaixo).
    RATE_LIMIT_DISABLED: booleanFromEnv.default(false),
  })
  .superRefine((value, ctx) => {
    if (value.PAYMENTS_ENABLED) {
      if (!value.PAYMENT_API_KEY) {
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_API_KEY'],
          message: 'PAYMENT_API_KEY e obrigatorio quando PAYMENTS_ENABLED=true.',
        });
      }

      if (!value.PAYMENT_WEBHOOK_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_WEBHOOK_SECRET'],
          message: 'PAYMENT_WEBHOOK_SECRET e obrigatorio quando PAYMENTS_ENABLED=true.',
        });
      }
    }

    if (value.RATE_LIMIT_DISABLED && value.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['RATE_LIMIT_DISABLED'],
        message: 'RATE_LIMIT_DISABLED nao pode ser true quando NODE_ENV=production.',
      });
    }

    // Achado 7 (pentest 2026-09-26): CORS_ORIGIN=* liberava /plans, /subscriptions
    // etc. para qualquer origem via CORS sem necessidade. @fastify/cors trata "*"
    // dentro do array de origens como wildcard global (nao como um literal que
    // simplesmente nunca casaria) — a unica forma de garantir uma allowlist
    // explicita em producao e recusar o boot.
    const corsOrigins = value.CORS_ORIGIN.split(',').map((origin) => origin.trim());
    if (value.NODE_ENV === 'production' && corsOrigins.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGIN'],
        message: 'CORS_ORIGIN nao pode ser (ou incluir) * quando NODE_ENV=production; defina uma allowlist explicita de origens.',
      });
    }
  })
  .transform((value) => ({
    ...value,
    ALLOW_DEMO_PLAN_CHANGE: value.ALLOW_DEMO_PLAN_CHANGE ?? value.NODE_ENV !== 'production',
  }));

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables', parsedEnv.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsedEnv.data;
