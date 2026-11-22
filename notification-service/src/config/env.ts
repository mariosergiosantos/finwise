import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === 'string') {
    return value.toLowerCase() === 'true';
  }

  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'integration-test', 'production']).default('development'),
  PORT: z.coerce.number().default(3006),
  DATABASE_URL: z.url(),
  // Achado I5 (pentest 2026-09-26): antes um unico INTERNAL_JWT_SECRET (HMAC) era
  // compartilhado pelos 7 servicos — quem o tivesse forjava qualquer `iss`. Agora
  // cada servico assina com a propria chave privada Ed25519 (JWK) e so aceita a
  // assinatura de um `iss` cuja chave publica esteja no mapa abaixo. Ver
  // `src/lib/internal-jwt.ts` e `scripts/generate-internal-keys.mjs` na raiz do repo.
  INTERNAL_JWT_PRIVATE_KEY: z.string().min(1),
  INTERNAL_JWT_PUBLIC_KEYS: z.string().min(1),
  REDIS_URL: z.url().default('redis://localhost:6379'),
  CORS_ORIGIN: z.string().min(1),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: booleanFromEnv.default(false),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().min(1),
  // Endereco publico do portal (ex.: https://app.finwise.com.br), usado nos botoes e links dos
  // e-mails. Opcional: sem ele os e-mails seguem com a instrucao em texto, sem link.
  APP_PUBLIC_URL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.url().optional(),
  ),
  NOTIFICATION_WORKERS_ENABLED: booleanFromEnv.default(true),
  NOTIFICATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  // Atraso entre tentativas de entrega: base * 2^(tentativa-1), limitado pelo teto (IA-02).
  NOTIFICATION_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(0).default(30_000),
  NOTIFICATION_RETRY_MAX_DELAY_MS: z.coerce.number().int().min(0).default(900_000),
  TWILIO_API_BASE_URL: z.url().default('https://api.twilio.com'),
  TWILIO_ACCOUNT_SID: z.string().default(''),
  TWILIO_AUTH_TOKEN: z.string().default(''),
  TWILIO_SMS_FROM: z.string().default(''),
  TWILIO_WHATSAPP_FROM: z.string().default(''),
  SMS_ENABLED: booleanFromEnv.default(false),
  WHATSAPP_ENABLED: booleanFromEnv.default(false),
  // Achado 13 (pentest 2026-09-26): o bypass do rate limit em src/app.ts checava
  // NODE_ENV === 'integration-test' diretamente — um residuo desse valor em
  // staging/producao desligava o rate limit inteiro, sem nenhum aviso. Agora o
  // bypass depende deste flag explicito, que este schema recusa combinar com
  // NODE_ENV=production (ver superRefine abaixo).
  RATE_LIMIT_DISABLED: booleanFromEnv.default(false),
}).superRefine((data, ctx) => {
  if (data.SMS_ENABLED) {
    if (!data.TWILIO_ACCOUNT_SID) {
      ctx.addIssue({
        code: 'custom',
        path: ['TWILIO_ACCOUNT_SID'],
        message: 'TWILIO_ACCOUNT_SID e obrigatorio quando SMS_ENABLED=true.',
      });
    }
    if (!data.TWILIO_AUTH_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['TWILIO_AUTH_TOKEN'],
        message: 'TWILIO_AUTH_TOKEN e obrigatorio quando SMS_ENABLED=true.',
      });
    }
    if (!data.TWILIO_SMS_FROM) {
      ctx.addIssue({
        code: 'custom',
        path: ['TWILIO_SMS_FROM'],
        message: 'TWILIO_SMS_FROM e obrigatorio quando SMS_ENABLED=true.',
      });
    }
  }

  if (data.WHATSAPP_ENABLED) {
    if (!data.TWILIO_ACCOUNT_SID) {
      ctx.addIssue({
        code: 'custom',
        path: ['TWILIO_ACCOUNT_SID'],
        message: 'TWILIO_ACCOUNT_SID e obrigatorio quando WHATSAPP_ENABLED=true.',
      });
    }
    if (!data.TWILIO_AUTH_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['TWILIO_AUTH_TOKEN'],
        message: 'TWILIO_AUTH_TOKEN e obrigatorio quando WHATSAPP_ENABLED=true.',
      });
    }
    if (!data.TWILIO_WHATSAPP_FROM) {
      ctx.addIssue({
        code: 'custom',
        path: ['TWILIO_WHATSAPP_FROM'],
        message: 'TWILIO_WHATSAPP_FROM e obrigatorio quando WHATSAPP_ENABLED=true.',
      });
    }
  }

  if (data.RATE_LIMIT_DISABLED && data.NODE_ENV === 'production') {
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
