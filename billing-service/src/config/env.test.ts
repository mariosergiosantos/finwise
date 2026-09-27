const BASE_ENV = {
  NODE_ENV: 'test',
  PORT: '3003',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/billing_test',
  JWT_SECRET: 'test-jwt-secret-0123456789012345678901',
  INTERNAL_JWT_SECRET: 'test-internal-jwt-secret-0123456789012345',
  REDIS_URL: 'redis://localhost:6379',
  CORS_ORIGIN: '*',
  AUTH_SERVICE_URL: 'http://localhost:3001',
  NOTIFICATION_SERVICE_URL: 'http://localhost:3006',
  PAYMENT_API_BASE_URL: 'https://api.stripe.com',
  PAYMENT_SUCCESS_URL: 'http://localhost:8080/settings?checkout=success',
  PAYMENT_CANCEL_URL: 'http://localhost:8080/settings?checkout=cancel',
};

function loadEnvWith(overrides: Record<string, string | undefined>): typeof import('./env').env {
  let loadedEnv!: typeof import('./env').env;

  const previousEnv = { ...process.env };
  Object.keys(process.env).forEach((key) => {
    if (key in BASE_ENV || key === 'RATE_LIMIT_DISABLED' || key.startsWith('PAYMENT')) {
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
    if (key in BASE_ENV || key === 'RATE_LIMIT_DISABLED' || key.startsWith('PAYMENT')) {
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
