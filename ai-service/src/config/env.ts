import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z.object({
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
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables', parsedEnv.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsedEnv.data;
