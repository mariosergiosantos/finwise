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
    INTERNAL_JWT_SECRET: z.string().min(32),
    REDIS_URL: z.url(),
    CORS_ORIGIN: z.string().min(1),
    AUTH_SERVICE_URL: z.url(),
    NOTIFICATION_SERVICE_URL: z.url(),
    PAYMENTS_ENABLED: booleanFromEnv.default(false),
    PAYMENT_PROVIDER: z.enum(['stripe', 'mercadopago']).default('stripe'),
    PAYMENT_API_BASE_URL: z.url(),
    PAYMENT_API_KEY: z.string().default(''),
    PAYMENT_WEBHOOK_SECRET: z.string().default(''),
    PAYMENT_SUCCESS_URL: z.url(),
    PAYMENT_CANCEL_URL: z.url(),
  })
  .superRefine((value, ctx) => {
    if (!value.PAYMENTS_ENABLED) {
      return;
    }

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
  });

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables', parsedEnv.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsedEnv.data;
