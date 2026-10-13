const BASE_ENV = {
  NODE_ENV: 'test',
  PORT: '4001',
  ADMIN_JWT_SECRET: 'test-jwt-secret-32-chars-minimum!',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test_admin',
  BILLING_SERVICE_URL: 'http://localhost:3003',
  CORE_FINANCE_SERVICE_URL: 'http://localhost:3002',
  AUTH_SERVICE_URL: 'http://localhost:3001',
  INTERNAL_JWT_PRIVATE_KEY: '{"kty":"OKP","crv":"Ed25519","x":"test","d":"test"}',
  ADMIN_PORTAL_ORIGINS: 'http://localhost:8081',
  REDIS_URL: 'redis://localhost:6379',
};

function loadEnvWith(overrides: Record<string, string | undefined>): typeof import('./env').env {
  let loadedEnv!: typeof import('./env').env;

  const previousEnv = { ...process.env };
  Object.keys(process.env).forEach((key) => {
    if (key in BASE_ENV || key === 'RATE_LIMIT_DISABLED') {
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

// Ruling P11 (rodada 1 da Fase 5): admin-service/env.ts recusa a combinacao via
// `process.exit(1)` (nao `throw`), diferente dos outros 6 servicos — mesmo
// estilo ja usado neste arquivo para qualquer variavel invalida. Mocka-se
// `process.exit` para nao encerrar o processo de teste.
function expectEnvToExitWith(overrides: Record<string, string | undefined>): void {
  const previousEnv = { ...process.env };
  Object.keys(process.env).forEach((key) => {
    if (key in BASE_ENV || key === 'RATE_LIMIT_DISABLED') {
      delete process.env[key];
    }
  });
  Object.assign(process.env, BASE_ENV, overrides);

  const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

  jest.isolateModules(() => {
    require('./env');
  });

  expect(exitSpy).toHaveBeenCalledWith(1);

  exitSpy.mockRestore();
  errorSpy.mockRestore();
  process.env = previousEnv;
}

describe('env (RATE_LIMIT_DISABLED — achado 13, Ruling P11)', () => {
  it('defaults to false when unset', () => {
    const env = loadEnvWith({});
    expect(env.RATE_LIMIT_DISABLED).toBe(false);
  });

  it('accepts RATE_LIMIT_DISABLED=true outside production', () => {
    const env = loadEnvWith({ NODE_ENV: 'test', RATE_LIMIT_DISABLED: 'true' });
    expect(env.RATE_LIMIT_DISABLED).toBe(true);
  });

  it('refuses to boot when RATE_LIMIT_DISABLED=true with NODE_ENV=production', () => {
    expectEnvToExitWith({ NODE_ENV: 'production', RATE_LIMIT_DISABLED: 'true' });
  });

  it('allows NODE_ENV=production when RATE_LIMIT_DISABLED is false', () => {
    const env = loadEnvWith({ NODE_ENV: 'production', RATE_LIMIT_DISABLED: 'false' });
    expect(env.NODE_ENV).toBe('production');
    expect(env.RATE_LIMIT_DISABLED).toBe(false);
  });
});
