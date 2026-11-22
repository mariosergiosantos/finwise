const BASE_ENV = {
  NODE_ENV: 'test',
  PORT: '3006',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/notification_test',
  INTERNAL_JWT_PRIVATE_KEY: '{"kty":"OKP","crv":"Ed25519","x":"test","d":"test"}',
  INTERNAL_JWT_PUBLIC_KEYS: '{"auth-service":{"kty":"OKP","crv":"Ed25519","x":"test"}}',
  REDIS_URL: 'redis://localhost:6379',
  CORS_ORIGIN: '*',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
  SMTP_USER: '',
  SMTP_PASS: '',
  SMTP_FROM: 'FinWise <no-reply@finwise.local>',
  NOTIFICATION_WORKERS_ENABLED: 'false',
  NOTIFICATION_MAX_ATTEMPTS: '3',
};

function loadEnvWith(overrides: Record<string, string | undefined>): typeof import('./env').env {
  let loadedEnv!: typeof import('./env').env;

  const previousEnv = { ...process.env };
  Object.keys(process.env).forEach((key) => {
    if (key in BASE_ENV || key.startsWith('TWILIO_') || key === 'SMS_ENABLED' || key === 'WHATSAPP_ENABLED') {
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
    if (key in BASE_ENV || key.startsWith('TWILIO_') || key === 'SMS_ENABLED' || key === 'WHATSAPP_ENABLED') {
      delete process.env[key];
    }
  });
  Object.assign(process.env, BASE_ENV, overrides);

  expect(() => {
    jest.isolateModules(() => {
      require('./env');
    });
  }).toThrow('Invalid environment variables.');

  process.env = previousEnv;
}

describe('env (Twilio/SMS/WhatsApp flags)', () => {
  it('is valid when SMS_ENABLED and WHATSAPP_ENABLED are false without Twilio credentials', () => {
    const env = loadEnvWith({
      SMS_ENABLED: 'false',
      WHATSAPP_ENABLED: 'false',
      TWILIO_ACCOUNT_SID: '',
      TWILIO_AUTH_TOKEN: '',
      TWILIO_SMS_FROM: '',
      TWILIO_WHATSAPP_FROM: '',
    });

    expect(env.SMS_ENABLED).toBe(false);
    expect(env.WHATSAPP_ENABLED).toBe(false);
    expect(env.TWILIO_API_BASE_URL).toBe('https://api.twilio.com');
  });

  it('fails when SMS_ENABLED=true without Twilio credentials', () => {
    expectEnvToThrowWith({
      SMS_ENABLED: 'true',
      TWILIO_ACCOUNT_SID: '',
      TWILIO_AUTH_TOKEN: '',
      TWILIO_SMS_FROM: '',
    });
  });

  it('is valid when SMS_ENABLED=true with all Twilio credentials present', () => {
    const env = loadEnvWith({
      SMS_ENABLED: 'true',
      TWILIO_ACCOUNT_SID: 'AC123',
      TWILIO_AUTH_TOKEN: 'auth-token',
      TWILIO_SMS_FROM: '+15550001111',
    });

    expect(env.SMS_ENABLED).toBe(true);
    expect(env.TWILIO_SMS_FROM).toBe('+15550001111');
  });

  it('fails when WHATSAPP_ENABLED=true without Twilio credentials', () => {
    expectEnvToThrowWith({
      WHATSAPP_ENABLED: 'true',
      TWILIO_ACCOUNT_SID: '',
      TWILIO_AUTH_TOKEN: '',
      TWILIO_WHATSAPP_FROM: '',
    });
  });

  it('is valid when WHATSAPP_ENABLED=true with all Twilio credentials present', () => {
    const env = loadEnvWith({
      WHATSAPP_ENABLED: 'true',
      TWILIO_ACCOUNT_SID: 'AC123',
      TWILIO_AUTH_TOKEN: 'auth-token',
      TWILIO_WHATSAPP_FROM: '+15550002222',
    });

    expect(env.WHATSAPP_ENABLED).toBe(true);
    expect(env.TWILIO_WHATSAPP_FROM).toBe('+15550002222');
  });

  it('fails when SMS_ENABLED=true with only partial Twilio credentials', () => {
    expectEnvToThrowWith({
      SMS_ENABLED: 'true',
      TWILIO_ACCOUNT_SID: 'AC123',
      TWILIO_AUTH_TOKEN: '',
      TWILIO_SMS_FROM: '',
    });
  });
});

describe('env (atraso entre tentativas de entrega — IA-02)', () => {
  it('usa 30s de base e 15 min de teto por padrão e aceita sobrescrever', () => {
    expect(loadEnvWith({})).toMatchObject({ NOTIFICATION_RETRY_BASE_DELAY_MS: 30_000, NOTIFICATION_RETRY_MAX_DELAY_MS: 900_000 });
    expect(loadEnvWith({ NOTIFICATION_RETRY_BASE_DELAY_MS: '1000', NOTIFICATION_RETRY_MAX_DELAY_MS: '5000' })).toMatchObject({
      NOTIFICATION_RETRY_BASE_DELAY_MS: 1000,
      NOTIFICATION_RETRY_MAX_DELAY_MS: 5000,
    });
  });
});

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
