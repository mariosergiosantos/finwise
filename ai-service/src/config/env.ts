import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === 'string') {
    return value.toLowerCase() === 'true';
  }

  return value;
}, z.boolean());

// docker-compose repassa `${VAR:-}` como string vazia quando a variavel nao esta definida;
// para credenciais opcionais, vazio equivale a ausente (o superRefine abaixo continua
// exigindo a chave dos provedores listados em AI_PROVIDERS).
const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.url().optional(),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'integration-test', 'production']).default('development'),
    PORT: z.coerce.number().default(3004),
    DATABASE_URL: z.string().url(),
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
    AUTH_SERVICE_URL: z.url(),
    BILLING_SERVICE_URL: z.url(),
    CORE_FINANCE_SERVICE_URL: z.url(),
    // Chat com os dados: o wealth-service e opcional. Sem ele as ferramentas de investimentos e
    // financiamentos simplesmente nao sao oferecidas a IA (o resto do chat segue funcionando).
    WEALTH_SERVICE_URL: optionalUrl,
    // Ordem de tentativa dos provedores de IA (o primeiro que responder vence).
    // Mantenha `lmstudio` por ultimo para ele servir de fallback local.
    AI_PROVIDERS: z.string().min(1).default('gemini,lmstudio'),
    // Cada provedor listado em AI_PROVIDERS exige sua credencial (ver superRefine).
    // O modelo de cada um troca so editando a variavel *_MODEL correspondente.
    GEMINI_API_KEY: optionalString,
    GEMINI_MODEL: z.string().min(1).default('gemini-flash-lite-latest'),
    OPENROUTER_API_KEY: optionalString,
    OPENROUTER_MODEL: z.string().min(1).default('google/gemini-2.5-flash'),
    OPENROUTER_BASE_URL: z.url().default('https://openrouter.ai/api/v1'),
    ANTHROPIC_API_KEY: optionalString,
    ANTHROPIC_MODEL: z.string().min(1).default('claude-haiku-4-5-20251001'),
    ANTHROPIC_BASE_URL: z.url().default('https://api.anthropic.com'),
    // LM Studio (API compativel com OpenAI). URL ate o `/v1`: `http://localhost:1234/v1` no
    // host, `http://host.docker.internal:1234/v1` em container. O modelo e o id de `lms ls`
    // (ex.: `qwen/qwen3.5-9b` ou um Gemma 4). A chave so e usada se o servidor exigir token.
    LMSTUDIO_BASE_URL: optionalUrl,
    LMSTUDIO_MODEL: z.string().min(1).default('qwen/qwen3.5-9b'),
    LMSTUDIO_API_KEY: optionalString,
    // Esforco de raciocinio enviado como `reasoning_effort` (modelos "pensantes", ex.: Qwen3.5). `none`
    // desliga o raciocinio: a mesma resposta de uma categorizacao sai em ~0,2 s em vez de ~5 s, o que
    // cabe no timeout do fallback. Nao definido = nao envia o campo (comportamento do modelo).
    LMSTUDIO_REASONING_EFFORT: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.enum(['none', 'low', 'medium', 'high']).optional(),
    ),
    // Como o LM Studio participa do chat com ferramentas: `native` (tool_calls da API, com
    // fallback para <tool_call> no texto), `prompted` (protocolo JSON validado, uma ferramenta
    // por passo; padrao por ser o mais robusto em modelos pequenos) ou `off` (nao entra no loop;
    // o chat usa contexto pre-injetado).
    LMSTUDIO_TOOL_MODE: z.enum(['native', 'prompted', 'off']).default('prompted'),
    // Timeout por provedor em AIAdapter.generate (bug 14). Com N provedores o pior
    // caso e N x timeout; o gateway espera 60s em /ai-insights, entao ajuste este
    // valor se listar mais de dois provedores.
    AI_PROVIDER_TIMEOUT_MS: z.coerce.number().int().positive().default(25000),
    // Categorizacao em lote: transacoes por chamada de IA e chamadas simultaneas.
    // Blocos pequenos mantem a resposta curta (sem truncar) e dentro do timeout.
    AI_CATEGORIZATION_CHUNK_SIZE: z.coerce.number().int().min(1).max(200).default(40),
    AI_CATEGORIZATION_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(3),
    // Prazo total de uma requisicao de categorizacao. Passou dele, os blocos pendentes viram
    // "Outros" (sem cache) em vez de a chamada estourar o timeout do core-finance (45s) e do
    // gateway (60s) e perder o lote inteiro.
    AI_CATEGORIZATION_DEADLINE_MS: z.coerce.number().int().min(1000).default(40000),
    // Chat com os dados (loop de tool calling). O prazo total precisa ficar abaixo do timeout do
    // gateway em /ai-chat (90s) e do timeout do cliente (95s).
    AI_CHAT_MAX_STEPS: z.coerce.number().int().min(1).max(10).default(5),
    AI_CHAT_DEADLINE_MS: z.coerce.number().int().min(5000).default(80000),
    AI_CHAT_DAILY_LIMIT: z.coerce.number().int().min(1).default(100),
    AI_CHAT_RETENTION_DAYS: z.coerce.number().int().min(1).default(90),
    AI_CHAT_HISTORY_MESSAGES: z.coerce.number().int().min(0).max(40).default(10),
    AI_CHAT_MAX_TOOL_RESULT_BYTES: z.coerce.number().int().min(1000).default(6000),
    // Achado 13 (pentest 2026-09-26): o bypass do rate limit em src/app.ts checava
    // NODE_ENV === 'integration-test' diretamente — um residuo desse valor em
    // staging/producao desligava o rate limit inteiro, sem nenhum aviso. Agora o
    // bypass depende deste flag explicito, que este schema recusa combinar com
    // NODE_ENV=production (ver superRefine abaixo).
    RATE_LIMIT_DISABLED: booleanFromEnv.default(false),
  })
  .superRefine((value, ctx) => {
    const requiredByProvider: Record<string, keyof typeof value> = {
      gemini: 'GEMINI_API_KEY',
      openrouter: 'OPENROUTER_API_KEY',
      anthropic: 'ANTHROPIC_API_KEY',
      lmstudio: 'LMSTUDIO_BASE_URL',
    };

    for (const name of value.AI_PROVIDERS.split(',').map((item) => item.trim().toLowerCase())) {
      const requiredKey = requiredByProvider[name];
      if (!requiredKey) {
        ctx.addIssue({
          code: 'custom',
          path: ['AI_PROVIDERS'],
          message: `Provedor de IA desconhecido: "${name}". Validos: ${Object.keys(requiredByProvider).join(', ')}.`,
        });
      } else if (!value[requiredKey]) {
        ctx.addIssue({
          code: 'custom',
          path: [requiredKey],
          message: `${requiredKey} e obrigatoria quando "${name}" esta em AI_PROVIDERS.`,
        });
      }
    }

    if (value.RATE_LIMIT_DISABLED && value.NODE_ENV === 'production') {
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
