import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'integration-test', 'production']).default('development'),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.url(),
  BILLING_SERVICE_URL: z.url(),
  CORE_FINANCE_SERVICE_URL: z.url(),
  NOTIFICATION_SERVICE_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  INTERNAL_JWT_SECRET: z.string().min(32),
  REDIS_URL: z.url(),
  CORS_ORIGIN: z.string().min(1),
  EXPORT_DIR: z.string().optional(),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables', parsedEnv.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsedEnv.data;
