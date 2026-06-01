import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4001),
  ADMIN_JWT_SECRET: z.string().min(32, 'ADMIN_JWT_SECRET deve ter ao menos 32 caracteres'),
  DATABASE_URL: z.string().url('DATABASE_URL inválida'),
  BILLING_SERVICE_URL: z.string().url('BILLING_SERVICE_URL inválida').default('http://localhost:3003'),
  CORE_FINANCE_SERVICE_URL: z.string().url('CORE_FINANCE_SERVICE_URL inválida').default('http://localhost:3333'),
  AUTH_SERVICE_URL: z.string().url('AUTH_SERVICE_URL inválida').default('http://localhost:3001'),
  SERVICE_TOKEN: z.string().min(16, 'SERVICE_TOKEN deve ter ao menos 16 caracteres'),
  ADMIN_PORTAL_ORIGINS: z.string().default('http://localhost:8081'),
  ADMIN_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  REDIS_URL: z.string().url('REDIS_URL inválida').default('redis://localhost:6379'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Variáveis de ambiente inválidas:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
