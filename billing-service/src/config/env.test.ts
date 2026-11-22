const BASE_ENV = {
  NODE_ENV: 'test',
  PORT: '3003',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/billing_test',
  JWT_SECRET: 'test-jwt-secret-0123456789012345678901',
  INTERNAL_JWT_PRIVATE_KEY: '{"kty":"OKP","crv":"Ed25519","x":"test","d":"test"}',
  INTERNAL_JWT_PUBLIC_KEYS: '{"billing-service":{"kty":"OKP","crv":"Ed25519","x":"test"}}',
  REDIS_URL: 'redis://localhost:6379',
  CORS_ORIGIN: '*',
  AUTH_SERVICE_URL: 'http://localhost:3001',
  PAYMENT_API_BASE_URL: 'https://api.stripe.com',
  PAYMENT_SUCCESS_URL: 'http://localhost:8080/settings?checkout=success',
  PAYMENT_CANCEL_URL: 'http://localhost:8080/settings?checkout=cancel',
};

function loadEnvWith(overrides: Record<string, string | undefined>): typeof import('./env').env {
  let loadedEnv!: typeof import('./env').env;

  const previousEnv = { ...process.env };
  Object.keys(process.env).forEach((key) => {
    if (key in BASE_ENV || key === 'RATE_LIMIT_DISABLED' || key === 'ALLOW_DEMO_PLAN_CHANGE' || key.startsWith('PAYMENT')) {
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
    if (key in BASE_ENV || key === 'RATE_LIMIT_DISABLED' || key === 'ALLOW_DEMO_PLAN_CHANGE' || key.startsWith('PAYMENT')) {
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
    const env = loadEnvWith({
      NODE_ENV: 'production',
      RATE_LIMIT_DISABLED: 'false',
      CORS_ORIGIN: 'https://app.example.com',
    });
    expect(env.NODE_ENV).toBe('production');
    expect(env.RATE_LIMIT_DISABLED).toBe(false);
  });
});

describe('env (CORS_ORIGIN — achado 7)', () => {
  it('accepts CORS_ORIGIN=* outside production', () => {
    const env = loadEnvWith({ NODE_ENV: 'development', CORS_ORIGIN: '*' });
    expect(env.CORS_ORIGIN).toBe('*');
  });

  it('refuses to boot when CORS_ORIGIN=* with NODE_ENV=production', () => {
    expectEnvToThrowWith({ NODE_ENV: 'production', CORS_ORIGIN: '*' });
  });

  it('refuses to boot when CORS_ORIGIN includes * alongside real origins in production', () => {
    expectEnvToThrowWith({
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://app.example.com,*',
    });
  });

  it('allows an explicit allowlist in production', () => {
    const env = loadEnvWith({
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://app.example.com,https://admin.example.com',
    });
    expect(env.CORS_ORIGIN).toBe('https://app.example.com,https://admin.example.com');
  });
});

describe('env (ALLOW_DEMO_PLAN_CHANGE — BIL-01, auditoria QA 2026-11-21)', () => {
  it('defaults to true outside production (dev e testes trocam de plano sem checkout)', () => {
    expect(loadEnvWith({ NODE_ENV: 'development' }).ALLOW_DEMO_PLAN_CHANGE).toBe(true);
    expect(loadEnvWith({ NODE_ENV: 'integration-test' }).ALLOW_DEMO_PLAN_CHANGE).toBe(true);
  });

  it('defaults to false in production', () => {
    const env = loadEnvWith({ NODE_ENV: 'production', CORS_ORIGIN: 'https://app.example.com' });
    expect(env.ALLOW_DEMO_PLAN_CHANGE).toBe(false);
  });

  it('accepts an explicit true in production (stack local em container roda com NODE_ENV=production)', () => {
    const env = loadEnvWith({
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://app.example.com',
      ALLOW_DEMO_PLAN_CHANGE: 'true',
    });
    expect(env.ALLOW_DEMO_PLAN_CHANGE).toBe(true);
  });

  it('accepts an explicit false outside production', () => {
    const env = loadEnvWith({ NODE_ENV: 'development', ALLOW_DEMO_PLAN_CHANGE: 'false' });
    expect(env.ALLOW_DEMO_PLAN_CHANGE).toBe(false);
  });
});
