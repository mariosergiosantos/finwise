import { envSchema } from './env';

describe('env module', () => {
  it('should throw when ENCRYPTION_KEY is invalid at module load time', () => {
    jest.resetModules();
    const saved = process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEY = 'tooshort';

    expect(() => require('./env')).toThrow('Invalid environment variables.');

    process.env.ENCRYPTION_KEY = saved;
    jest.resetModules();
  });

  it('should export env object with valid environment', () => {
    jest.resetModules();
    const { env } = require('./env');
    expect(env).toHaveProperty('ENCRYPTION_KEY');
    expect(env.ENCRYPTION_KEY).toHaveLength(32);
  });
});

describe('env', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('envSchema validation', () => {
    // Baseline minimo valido contra o schema REAL exportado por ./env.
    // Inclui apenas o que e obrigatorio sem default: secrets e CORS_ORIGIN.
    const validEnv = {
      DATABASE_URL: 'postgresql://localhost/test',
      JWT_SECRET: 'test-jwt-secret-01234567890123456789',
      ENCRYPTION_KEY: '01234567890123456789012345678901',
      GEMINI_API_KEY: 'test-gemini-key',
      CORS_ORIGIN: 'http://localhost:5173',
      SERVICE_TOKEN: 'service-token-0123456789',
    };

    it('valida um ambiente completo', () => {
      expect(envSchema.safeParse(validEnv).success).toBe(true);
    });

    it('aplica defaults apenas para variaveis realmente opcionais', () => {
      const result = envSchema.safeParse(validEnv);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.NODE_ENV).toBe('development');
        expect(result.data.PORT).toBe(3333);
        expect(result.data.OLLAMA_MODEL).toBe('llama3');
        expect(result.data.REDIS_URL).toBe('redis://localhost:6379');
      }
    });

    it('exige CORS_ORIGIN (sem default permissivo)', () => {
      const { CORS_ORIGIN, ...rest } = validEnv;
      expect(envSchema.safeParse(rest).success).toBe(false);
    });

    it('exige GEMINI_API_KEY (sem default dummy)', () => {
      const { GEMINI_API_KEY, ...rest } = validEnv;
      expect(envSchema.safeParse(rest).success).toBe(false);
    });

    it('exige SERVICE_TOKEN com no minimo 16 caracteres', () => {
      const { SERVICE_TOKEN, ...rest } = validEnv;
      expect(envSchema.safeParse(rest).success).toBe(false);
      expect(envSchema.safeParse({ ...validEnv, SERVICE_TOKEN: 'curto' }).success).toBe(false);
    });

    it('falha quando ENCRYPTION_KEY nao tem 32 caracteres', () => {
      expect(envSchema.safeParse({ ...validEnv, ENCRYPTION_KEY: 'short-key' }).success).toBe(false);
    });

    it('falha quando JWT_SECRET esta ausente', () => {
      const { JWT_SECRET, ...rest } = validEnv;
      expect(envSchema.safeParse(rest).success).toBe(false);
    });

    it('aceita valores validos de NODE_ENV', () => {
      const validEnvs = ['development', 'test', 'integration-test', 'production'] as const;

      validEnvs.forEach((nodeEnv) => {
        const result = envSchema.safeParse({ ...validEnv, NODE_ENV: nodeEnv });
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.NODE_ENV).toBe(nodeEnv);
        }
      });
    });

    it('rejeita valores invalidos de NODE_ENV', () => {
      expect(envSchema.safeParse({ ...validEnv, NODE_ENV: 'invalid' }).success).toBe(false);
    });

    it('faz coerce de PORT para number', () => {
      const result = envSchema.safeParse({ ...validEnv, PORT: '8080' });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.PORT).toBe(8080);
      }
    });
  });
});
