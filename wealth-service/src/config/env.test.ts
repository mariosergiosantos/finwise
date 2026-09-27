describe('env config', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.resetModules();
  });

  it('should parse valid environment variables', async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '3005',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/wealth_db',
      JWT_SECRET: '12345678901234567890123456789012',
      CORS_ORIGIN: '*',
    };

    let envModule: typeof import('./env');
    jest.isolateModules(() => {
      envModule = require('./env');
    });

    expect(envModule!.env.PORT).toBe(3005);
    expect(envModule!.env.NODE_ENV).toBe('test');
  });

  it('should throw on invalid environment variables', () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '3005',
      DATABASE_URL: 'not-a-url',
      JWT_SECRET: 'short',
      CORS_ORIGIN: '*',
    };

    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => {
      jest.isolateModules(() => {
        require('./env');
      });
    }).toThrow('Invalid environment variables.');

    errorSpy.mockRestore();
  });

  describe('RATE_LIMIT_DISABLED (achado 13)', () => {
    it('defaults to false when unset', () => {
      process.env = { ...originalEnv };
      delete process.env.RATE_LIMIT_DISABLED;

      let envModule: typeof import('./env');
      jest.isolateModules(() => {
        envModule = require('./env');
      });

      expect(envModule!.env.RATE_LIMIT_DISABLED).toBe(false);
    });

    it('accepts RATE_LIMIT_DISABLED=true outside production', () => {
      process.env = { ...originalEnv, NODE_ENV: 'integration-test', RATE_LIMIT_DISABLED: 'true' };

      let envModule: typeof import('./env');
      jest.isolateModules(() => {
        envModule = require('./env');
      });

      expect(envModule!.env.RATE_LIMIT_DISABLED).toBe(true);
    });

    it('refuses to boot when RATE_LIMIT_DISABLED=true with NODE_ENV=production', () => {
      process.env = { ...originalEnv, NODE_ENV: 'production', RATE_LIMIT_DISABLED: 'true' };

      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      expect(() => {
        jest.isolateModules(() => {
          require('./env');
        });
      }).toThrow('Invalid environment variables.');

      errorSpy.mockRestore();
    });

    it('allows NODE_ENV=production when RATE_LIMIT_DISABLED is false', () => {
      process.env = {
        ...originalEnv,
        NODE_ENV: 'production',
        RATE_LIMIT_DISABLED: 'false',
        CORS_ORIGIN: 'https://app.example.com',
      };

      let envModule: typeof import('./env');
      jest.isolateModules(() => {
        envModule = require('./env');
      });

      expect(envModule!.env.NODE_ENV).toBe('production');
      expect(envModule!.env.RATE_LIMIT_DISABLED).toBe(false);
    });
  });

  describe('CORS_ORIGIN (achado 7)', () => {
    it('accepts CORS_ORIGIN=* outside production', () => {
      process.env = { ...originalEnv, NODE_ENV: 'development', CORS_ORIGIN: '*' };

      let envModule: typeof import('./env');
      jest.isolateModules(() => {
        envModule = require('./env');
      });

      expect(envModule!.env.CORS_ORIGIN).toBe('*');
    });

    it('refuses to boot when CORS_ORIGIN=* with NODE_ENV=production', () => {
      process.env = { ...originalEnv, NODE_ENV: 'production', CORS_ORIGIN: '*' };

      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      expect(() => {
        jest.isolateModules(() => {
          require('./env');
        });
      }).toThrow('Invalid environment variables.');

      errorSpy.mockRestore();
    });

    it('allows an explicit allowlist in production', () => {
      process.env = {
        ...originalEnv,
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://app.example.com,https://admin.example.com',
      };

      let envModule: typeof import('./env');
      jest.isolateModules(() => {
        envModule = require('./env');
      });

      expect(envModule!.env.CORS_ORIGIN).toBe('https://app.example.com,https://admin.example.com');
    });
  });
});
