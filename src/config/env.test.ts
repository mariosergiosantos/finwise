import { z } from 'zod';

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
    const envSchema = z.object({
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      PORT: z.coerce.number().default(3333),
      DATABASE_URL: z.string().url(),
      JWT_SECRET: z.string().min(32),
      ENCRYPTION_KEY: z.string().length(32),
      GEMINI_API_KEY: z.string().min(1).default('dummykeystring'),
      OLLAMA_HOST: z.string().url().default('http://localhost:11434'),
      OLLAMA_MODEL: z.string().min(1).default('llama3'),
      REDIS_URL: z.string().url().default('redis://localhost:6379'),
      CORS_ORIGIN: z.string().min(1).default('*'),
    });

    it('should validate valid environment variables', () => {
      process.env = {
        NODE_ENV: 'test',
        PORT: '3333',
        DATABASE_URL: 'postgresql://localhost/test',
        JWT_SECRET: 'test-jwt-secret-01234567890123456789',
        ENCRYPTION_KEY: '01234567890123456789012345678901',
        GEMINI_API_KEY: 'test-gemini-key',
        OLLAMA_HOST: 'http://localhost:11434',
        OLLAMA_MODEL: 'llama3',
        CORS_ORIGIN: 'http://localhost:5173',
      };

      const result = envSchema.safeParse(process.env);
      expect(result.success).toBe(true);
    });

    it('should use default values when optional vars are missing', () => {
      process.env = {
        DATABASE_URL: 'postgresql://localhost/test',
        ENCRYPTION_KEY: '01234567890123456789012345678901',
        JWT_SECRET: 'test-jwt-secret-01234567890123456789',
      };

      const result = envSchema.safeParse(process.env);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.NODE_ENV).toBe('development');
        expect(result.data.PORT).toBe(3333);
        expect(result.data.CORS_ORIGIN).toBe('*');
      }
    });

    it('should fail when ENCRYPTION_KEY is not 32 characters', () => {
      process.env = {
        DATABASE_URL: 'postgresql://localhost/test',
        ENCRYPTION_KEY: 'short-key',
        JWT_SECRET: 'test-jwt-secret-01234567890123456789',
      };

      const result = envSchema.safeParse(process.env);
      expect(result.success).toBe(false);
    });

    it('should fail when JWT_SECRET is missing', () => {
      process.env = {
        DATABASE_URL: 'postgresql://localhost/test',
        ENCRYPTION_KEY: '01234567890123456789012345678901',
      };

      const result = envSchema.safeParse(process.env);
      expect(result.success).toBe(false);
    });

    it('should fail when OLLAMA_HOST is invalid URL', () => {
      process.env = {
        DATABASE_URL: 'postgresql://localhost/test',
        ENCRYPTION_KEY: '01234567890123456789012345678901',
        JWT_SECRET: 'test-jwt-secret-01234567890123456789',
        OLLAMA_HOST: 'not-a-url',
      };

      const result = envSchema.safeParse(process.env);
      expect(result.success).toBe(false);
    });

    it('should accept valid NODE_ENV values', () => {
      const validEnvs = ['development', 'test', 'production'] as const;

      validEnvs.forEach((nodeEnv) => {
        process.env = {
          NODE_ENV: nodeEnv,
          DATABASE_URL: 'postgresql://localhost/test',
          ENCRYPTION_KEY: '01234567890123456789012345678901',
          JWT_SECRET: 'test-jwt-secret-01234567890123456789',
        };

        const result = envSchema.safeParse(process.env);
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.NODE_ENV).toBe(nodeEnv);
        }
      });
    });

    it('should reject invalid NODE_ENV values', () => {
      process.env = {
        NODE_ENV: 'invalid',
        DATABASE_URL: 'postgresql://localhost/test',
        ENCRYPTION_KEY: '01234567890123456789012345678901',
        JWT_SECRET: 'test-jwt-secret-01234567890123456789',
      };

      const result = envSchema.safeParse(process.env);
      expect(result.success).toBe(false);
    });

    it('should coerce PORT to number', () => {
      process.env = {
        PORT: '8080',
        DATABASE_URL: 'postgresql://localhost/test',
        ENCRYPTION_KEY: '01234567890123456789012345678901',
        JWT_SECRET: 'test-jwt-secret-01234567890123456789',
      };

      const result = envSchema.safeParse(process.env);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.PORT).toBe(8080);
      }
    });
  });
});
