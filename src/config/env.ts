import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'integration-test', 'production']).default('development'),
  PORT: z.coerce.number().default(3004),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  SERVICE_TOKEN: z.string().min(16),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  CORS_ORIGIN: z.string().min(1).default('*'),
  AUTH_SERVICE_URL: z.string().url().default('http://localhost:3001'),
  BILLING_SERVICE_URL: z.string().url().default('http://localhost:3003'),
  CORE_FINANCE_SERVICE_URL: z.string().url().default('http://localhost:3002'),
  GEMINI_API_KEY: z.string().min(1).default('dummykeystring'),
  OLLAMA_HOST: z.string().min(1).default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().min(1).default('llama3'),
  AI_PROVIDERS: z.string().min(1).default('gemini,ollama'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables', parsedEnv.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsedEnv.data;
