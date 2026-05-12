describe('app health branches', () => {
  const baseEnv = {
    JWT_SECRET: 'test-jwt-secret-01234567890123456789',
    GEMINI_API_KEY: 'test-key',
    DATABASE_URL: 'postgresql://localhost/test',
    ENCRYPTION_KEY: '12345678901234567890123456789012',
    OLLAMA_HOST: 'http://localhost:11434',
    OLLAMA_MODEL: 'llama3',
    REDIS_URL: 'redis://localhost:6379',
    CORS_ORIGIN: '*',
    PORT: 3333,
  };

  async function loadAppWithRedis(pingImplementation: () => Promise<string>) {
    jest.resetModules();

    const ping = jest.fn().mockImplementation(pingImplementation);

    jest.doMock('./config/env', () => ({
      env: {
        ...baseEnv,
        NODE_ENV: 'development',
      },
    }));

    jest.doMock('./lib/redis', () => ({
      redis: { ping },
    }));

    jest.doMock('./modules/auth/auth.routes', () => ({ authRoutes: jest.fn() }));
    jest.doMock('./modules/transactions/transaction.routes', () => ({ transactionRoutes: jest.fn() }));
    jest.doMock('./modules/invoices/invoice.routes', () => ({ invoiceRoutes: jest.fn() }));
    jest.doMock('./modules/analytics/analytics.routes', () => ({ analyticsRoutes: jest.fn() }));
    jest.doMock('./modules/investments/investment.routes', () => ({ investmentRoutes: jest.fn() }));
    jest.doMock('./modules/financings/financing.routes', () => ({ financingRoutes: jest.fn() }));
    jest.doMock('./modules/budgets/budget.routes', () => ({ budgetRoutes: jest.fn() }));
    jest.doMock('./modules/imported-files/imported-file.routes', () => ({ importedFileRoutes: jest.fn() }));
    jest.doMock('./modules/categories/category.routes', () => ({ categoryRoutes: jest.fn() }));

    const { app } = require('./app');
    await app.ready();

    return { app, ping };
  }

  afterEach(async () => {
    jest.clearAllMocks();
  });

  it('should report redis ok when ping succeeds outside test mode', async () => {
    const { app, ping } = await loadAppWithRedis(async () => 'PONG');

    const response = await app.inject({ method: 'GET', url: '/health' });
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(body.redis).toBe('ok');
    expect(ping).toHaveBeenCalled();

    await app.close();
  });

  it('should report redis unavailable when ping fails outside test mode', async () => {
    const { app, ping } = await loadAppWithRedis(async () => {
      throw new Error('redis down');
    });

    const response = await app.inject({ method: 'GET', url: '/health' });
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(body.redis).toBe('unavailable');
    expect(ping).toHaveBeenCalled();

    await app.close();
  });
});
