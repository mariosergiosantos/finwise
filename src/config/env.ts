import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'integration-test', 'production']).default('development'),
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().length(32),
  GEMINI_API_KEY: z.string().min(1).default('dummykeystring'),
  OLLAMA_HOST: z.string().min(1).default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().min(1).default('llama3'),
  AI_PROVIDERS: z.string().min(1).default('gemini,ollama'),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  CORS_ORIGIN: z.string().min(1).default('*'),
  EXPORT_DIR: z.string().optional(),
  DUAL_WRITE_ENABLED: z.coerce.boolean().default(false),
  DUAL_WRITE_STRICT: z.coerce.boolean().default(false),
  DUAL_WRITE_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  SERVICE_TOKEN: z.string().min(16).default('service-token-0123456789'),
  WEALTH_SERVICE_URL: z.string().url().default('http://localhost:3005'),
  CORE_FINANCE_SERVICE_URL: z.string().url().default('http://localhost:3002'),
  BILLING_SERVICE_URL: z.string().url().default('http://localhost:3003'),
  AUTH_SERVICE_URL: z.string().url().default('http://localhost:3001'),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('❌ Invalid environment variables', _env.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = _env.data;
