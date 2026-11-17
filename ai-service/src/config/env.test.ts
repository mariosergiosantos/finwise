const BASE_ENV = {
  NODE_ENV: 'test',
  PORT: '3004',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/ai_test',
  JWT_SECRET: 'test-jwt-secret-0123456789012345678901',
  INTERNAL_JWT_PRIVATE_KEY: '{"kty":"OKP","crv":"Ed25519","x":"test","d":"test"}',
  INTERNAL_JWT_PUBLIC_KEYS: '{"auth-service":{"kty":"OKP","crv":"Ed25519","x":"test"}}',
  REDIS_URL: 'redis://localhost:6379',
  CORS_ORIGIN: '*',
  AUTH_SERVICE_URL: 'http://localhost:3001',
  BILLING_SERVICE_URL: 'http://localhost:3003',
  CORE_FINANCE_SERVICE_URL: 'http://localhost:3002',
  GEMINI_API_KEY: 'test-gemini-key',
  LMSTUDIO_BASE_URL: 'http://localhost:1234/v1',
};

const AI_KEYS = [
  'AI_PROVIDERS',
  'LMSTUDIO_REASONING_EFFORT',
  'GEMINI_MODEL',
  'OPENROUTER_API_KEY',
  'OPENROUTER_MODEL',
  'OPENROUTER_BASE_URL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_MODEL',
  'ANTHROPIC_BASE_URL',
  'LMSTUDIO_MODEL',
  'LMSTUDIO_API_KEY',
];

function loadEnvWith(overrides: Record<string, string | undefined>): typeof import('./env').env {
  let loadedEnv!: typeof import('./env').env;

  const previousEnv = { ...process.env };
  Object.keys(process.env).forEach((key) => {
    if (key in BASE_ENV || key === 'RATE_LIMIT_DISABLED' || AI_KEYS.includes(key)) {
      delete process.env[key];
    }
  });
  Object.assign(process.env, BASE_ENV, overrides);

  jest.isolateModules(() => {
    loadedEnv = require('./env').env;
  });

  process.env = previousEnv;
  return loadedEnv;
}

function expectEnvToThrowWith(overrides: Record<string, string | undefined>): void {
  const previousEnv = { ...process.env };
  Object.keys(process.env).forEach((key) => {
    if (key in BASE_ENV || key === 'RATE_LIMIT_DISABLED' || AI_KEYS.includes(key)) {
      delete process.env[key];
    }
  });
  Object.assign(process.env, BASE_ENV, overrides);

  const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

  expect(() => {
    jest.isolateModules(() => {
      require('./env');
    });
  }).toThrow('Invalid environment variables.');

  errorSpy.mockRestore();
  process.env = previousEnv;
}

describe('env (RATE_LIMIT_DISABLED — achado 13)', () => {
  it('defaults to false when unset', () => {
    const env = loadEnvWith({});
    expect(env.RATE_LIMIT_DISABLED).toBe(false);
  });

  it('accepts RATE_LIMIT_DISABLED=true outside production', () => {
    const env = loadEnvWith({ NODE_ENV: 'integration-test', RATE_LIMIT_DISABLED: 'true' });
    expect(env.RATE_LIMIT_DISABLED).toBe(true);
  });

  it('refuses to boot when RATE_LIMIT_DISABLED=true with NODE_ENV=production', () => {
    expectEnvToThrowWith({ NODE_ENV: 'production', RATE_LIMIT_DISABLED: 'true' });
  });

  it('allows NODE_ENV=production when RATE_LIMIT_DISABLED is false', () => {
    const env = loadEnvWith({ NODE_ENV: 'production', RATE_LIMIT_DISABLED: 'false' });
    expect(env.NODE_ENV).toBe('production');
    expect(env.RATE_LIMIT_DISABLED).toBe(false);
  });
});

describe('env (provedores de IA)', () => {
  it('usa os defaults de modelo e a ordem gemini,lmstudio', () => {
    const env = loadEnvWith({});
    expect(env.AI_PROVIDERS).toBe('gemini,lmstudio');
    expect(env.GEMINI_MODEL).toBe('gemini-flash-lite-latest');
    expect(env.OPENROUTER_MODEL).toBe('google/gemini-2.5-flash');
    expect(env.ANTHROPIC_MODEL).toBe('claude-haiku-4-5-20251001');
    expect(env.LMSTUDIO_MODEL).toBe('qwen/qwen3.5-9b');
    expect(env.LMSTUDIO_API_KEY).toBeUndefined();
  });

  it('LMSTUDIO_REASONING_EFFORT é opcional e só aceita none, low, medium ou high', () => {
    expect(loadEnvWith({}).LMSTUDIO_REASONING_EFFORT).toBeUndefined();
    expect(loadEnvWith({ LMSTUDIO_REASONING_EFFORT: 'none' }).LMSTUDIO_REASONING_EFFORT).toBe('none');
    expect(loadEnvWith({ LMSTUDIO_REASONING_EFFORT: '' }).LMSTUDIO_REASONING_EFFORT).toBeUndefined();
    expect(() => loadEnvWith({ LMSTUDIO_REASONING_EFFORT: 'enorme' })).toThrow();
  });

  it('aceita os quatro provedores com suas credenciais e modelos customizados', () => {
    const env = loadEnvWith({
      AI_PROVIDERS: 'anthropic,openrouter,gemini,lmstudio',
      ANTHROPIC_API_KEY: 'a',
      ANTHROPIC_MODEL: 'claude-sonnet-5-5',
      OPENROUTER_API_KEY: 'o',
      OPENROUTER_MODEL: 'anthropic/claude-sonnet-4',
      LMSTUDIO_MODEL: 'google/gemma-4-12b',
    });
    expect(env.ANTHROPIC_MODEL).toBe('claude-sonnet-5-5');
    expect(env.LMSTUDIO_MODEL).toBe('google/gemma-4-12b');
    expect(env.OPENROUTER_MODEL).toBe('anthropic/claude-sonnet-4');
  });

  it('recusa provedor listado sem a chave correspondente', () => {
    expectEnvToThrowWith({ AI_PROVIDERS: 'anthropic,lmstudio' });
    expectEnvToThrowWith({ AI_PROVIDERS: 'openrouter,lmstudio' });
    expectEnvToThrowWith({ AI_PROVIDERS: 'lmstudio', LMSTUDIO_BASE_URL: '' });
    expectEnvToThrowWith({ AI_PROVIDERS: 'lmstudio', LMSTUDIO_BASE_URL: 'nao-e-url' });
  });

  it('recusa provedor desconhecido (inclusive o antigo ollama)', () => {
    expectEnvToThrowWith({ AI_PROVIDERS: 'gemini,foo' });
    expectEnvToThrowWith({ AI_PROVIDERS: 'gemini,ollama' });
  });

  it('nao exige GEMINI_API_KEY nem LMSTUDIO_BASE_URL quando fora da lista', () => {
    const env = loadEnvWith({
      AI_PROVIDERS: 'anthropic',
      ANTHROPIC_API_KEY: 'a',
      GEMINI_API_KEY: undefined,
      LMSTUDIO_BASE_URL: undefined,
    });
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.LMSTUDIO_BASE_URL).toBeUndefined();
  });

  it('trata credencial vazia (docker-compose repassa ${VAR:-} como "") como ausente fora da lista', () => {
    const env = loadEnvWith({
      AI_PROVIDERS: 'gemini,lmstudio',
      OPENROUTER_API_KEY: '',
      ANTHROPIC_API_KEY: '   ',
    });
    expect(env.OPENROUTER_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBe('test-gemini-key');
  });

  it('continua exigindo a chave de um provedor listado quando ela vem vazia', () => {
    expectEnvToThrowWith({ AI_PROVIDERS: 'anthropic', ANTHROPIC_API_KEY: '' });
  });
});
