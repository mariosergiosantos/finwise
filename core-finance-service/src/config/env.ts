import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === 'string') {
    return value.toLowerCase() === 'true';
  }

  return value;
}, z.boolean());

// O compose de producao entrega variavel nao definida como string vazia (`${VAR:-}`).
const optionalFromEnv = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'integration-test', 'production']).default('development'),
    PORT: z.coerce.number().default(3002),
    DATABASE_URL: z.url(),
    JWT_SECRET: z.string().min(32),
    // Achado I5 (pentest 2026-09-26): antes um unico INTERNAL_JWT_SECRET (HMAC) era
    // compartilhado pelos 7 servicos — quem o tivesse forjava qualquer `iss`. Agora
    // cada servico assina com a propria chave privada Ed25519 (JWK) e so aceita a
    // assinatura de um `iss` cuja chave publica esteja no mapa abaixo. Ver
    // `src/lib/internal-jwt.ts` e `scripts/generate-internal-keys.mjs` na raiz do repo.
    INTERNAL_JWT_PRIVATE_KEY: z.string().min(1),
    INTERNAL_JWT_PUBLIC_KEYS: z.string().min(1),
    REDIS_URL: z.url(),
    CORS_ORIGIN: z.string().min(1),
    BILLING_SERVICE_URL: z.url(),
    AUTH_SERVICE_URL: z.url(),
    IA_SERVICE_URL: z.url(),
    // Achado 13 (pentest 2026-09-26): o bypass do rate limit em src/app.ts checava
    // NODE_ENV === 'integration-test' diretamente — um residuo desse valor em
    // staging/producao desligava o rate limit inteiro, sem nenhum aviso. Agora o
    // bypass depende deste flag explicito, que este schema recusa combinar com
    // NODE_ENV=production (ver superRefine abaixo).
    RATE_LIMIT_DISABLED: booleanFromEnv.default(false),
    // Open Finance fica desligado ate existir contrato com a Pluggy, termos revisados e
    // LGPD federada. Com a flag desligada nenhuma credencial e exigida.
    OPEN_FINANCE_ENABLED: booleanFromEnv.default(false),
    PLUGGY_BASE_URL: z.url().default('https://api.pluggy.ai'),
    PLUGGY_CLIENT_ID: optionalFromEnv(z.string().min(1)),
    PLUGGY_CLIENT_SECRET: optionalFromEnv(z.string().min(1)),
    PLUGGY_WEBHOOK_SECRET: optionalFromEnv(z.string().min(32)),
    // Aceito junto do atual durante a rotacao: um 401 nunca e reentregue pela Pluggy.
    PLUGGY_WEBHOOK_SECRET_PREVIOUS: optionalFromEnv(z.string().min(32)),
    // Conectores extras permitidos no widget, separados por virgula. Uso: conector
    // MeuPluggy (200) para o dono testar com as proprias contas. Nunca em producao.
    OPEN_FINANCE_EXTRA_CONNECTOR_IDS: z.string().default(''),
    WEALTH_SERVICE_URL: optionalFromEnv(z.url()),
    // Onde ficam as posicoes de Open Finance e a contagem por conta de investimento: `remote` (wealth-service,
    // via WEALTH_SERVICE_URL) ou `local` (tabelas do proprio core). Flag do cutover; sai quando o wealth sair.
    WEALTH_POSITIONS_MODE: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.enum(['remote', 'local']).default('remote'),
    ),
  })
  .superRefine((value, ctx) => {
    if (value.RATE_LIMIT_DISABLED && value.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['RATE_LIMIT_DISABLED'],
        message: 'RATE_LIMIT_DISABLED nao pode ser true quando NODE_ENV=production.',
      });
    }

    if (value.OPEN_FINANCE_ENABLED) {
      // Em modo local as posicoes vao para o proprio core: a URL do wealth deixa de ser exigida.
      const required = ['PLUGGY_CLIENT_ID', 'PLUGGY_CLIENT_SECRET', 'PLUGGY_WEBHOOK_SECRET'] as const;
      const remoteRequired = value.WEALTH_POSITIONS_MODE === 'remote' ? (['WEALTH_SERVICE_URL'] as const) : [];

      for (const key of [...required, ...remoteRequired]) {
        if (!value[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} e obrigatorio quando OPEN_FINANCE_ENABLED=true.`,
          });
        }
      }
    }
  });

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables', parsedEnv.error.format());
  throw new Error('Invalid environment variables.');
}

export const env = parsedEnv.data;
