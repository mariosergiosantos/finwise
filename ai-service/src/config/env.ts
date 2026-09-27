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
    PORT: z.coerce.number().default(3004),
    DATABASE_URL: z.string().url(),
    JWT_SECRET: z.string().min(32),
    INTERNAL_JWT_SECRET: z.string().min(32),
    REDIS_URL: z.url(),
    CORS_ORIGIN: z.string().min(1),
    AUTH_SERVICE_URL: z.url(),
    BILLING_SERVICE_URL: z.url(),
    CORE_FINANCE_SERVICE_URL: z.url(),
    GEMINI_API_KEY: z.string().min(1),
    OLLAMA_HOST: z.string().min(1),
    OLLAMA_MODEL: z.string().min(1).default('llama3'),
    AI_PROVIDERS: z.string().min(1).default('gemini,ollama'),
    // Timeout por provedor em AIAdapter.generate (bug 14). Gemini 25s + fallback
    // Ollama 25s = 50s, abaixo dos 60s que o gateway agora espera em /ai-insights.
    AI_PROVIDER_TIMEOUT_MS: z.coerce.number().int().positive().default(25000),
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
  });

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables', parsedEnv.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsedEnv.data;
