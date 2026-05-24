import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4001),
  ADMIN_JWT_SECRET: z.string().min(32, 'ADMIN_JWT_SECRET deve ter ao menos 32 caracteres'),
  DATABASE_URL: z.string().url('DATABASE_URL inválida'),
  BILLING_DB_URL: z.string().url('BILLING_DB_URL inválida'),
  REDIS_URL: z.string().url('REDIS_URL inválida').default('redis://localhost:6379'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Variáveis de ambiente inválidas:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
