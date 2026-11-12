import { z } from 'zod';

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === 'string') {
    return value.toLowerCase() === 'true';
  }

  return value;
}, z.boolean());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(4001),
    ADMIN_JWT_SECRET: z.string().min(32, 'ADMIN_JWT_SECRET deve ter ao menos 32 caracteres'),
    DATABASE_URL: z.string().url('DATABASE_URL inválida'),
    BILLING_SERVICE_URL: z.string().url('BILLING_SERVICE_URL inválida').default('http://localhost:3003'),
    CORE_FINANCE_SERVICE_URL: z.string().url('CORE_FINANCE_SERVICE_URL inválida').default('http://localhost:3002'),
    AUTH_SERVICE_URL: z.string().url('AUTH_SERVICE_URL inválida').default('http://localhost:3001'),
    // E-mails de recuperacao de senha de admin (codigo e aviso de senha alterada).
    NOTIFICATION_SERVICE_URL: z.string().url('NOTIFICATION_SERVICE_URL inválida').default('http://localhost:3006'),
    // Achado I5 (pentest 2026-09-26): antes um unico INTERNAL_JWT_SECRET (HMAC) era
    // compartilhado pelos 7 servicos — quem o tivesse forjava qualquer `iss`. Agora
    // cada servico assina com a propria chave privada Ed25519 (JWK). admin-service
    // nunca recebe chamadas internas (so chama), entao so precisa da chave privada —
    // sem mapa de chaves publicas de emissores confiados. Ver `src/lib/internal-jwt.ts`
    // e `scripts/generate-internal-keys.mjs` na raiz do repo.
    INTERNAL_JWT_PRIVATE_KEY: z.string().min(1, 'INTERNAL_JWT_PRIVATE_KEY e obrigatorio'),
    ADMIN_PORTAL_ORIGINS: z.string().default('http://localhost:8081'),
    ADMIN_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
    REDIS_URL: z.string().url('REDIS_URL inválida').default('redis://localhost:6379'),
    // Achado 13 (pentest 2026-09-26), Ruling P11: o bypass do rate limit em
    // src/app.ts checava NODE_ENV === 'test' diretamente. Agora depende deste
    // flag explicito, igual aos outros 6 servicos, que este schema recusa
    // combinar com NODE_ENV=production (ver superRefine abaixo).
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

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Variáveis de ambiente inválidas:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
