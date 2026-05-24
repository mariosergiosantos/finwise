describe('app error handler branches', () => {
  const baseEnv = {
    JWT_SECRET: 'test-jwt-secret-01234567890123456789',
    GEMINI_API_KEY: 'test-key',
    DATABASE_URL: 'postgresql://localhost/test',
    ENCRYPTION_KEY: '12345678901234567890123456789012',
    OLLAMA_HOST: 'http://localhost:11434',
    OLLAMA_MODEL: 'llama3',
    REDIS_URL: 'redis://localhost:6379',
    PORT: 3333,
  };

  async function loadProductionApp() {
    jest.resetModules();

    jest.doMock('./config/env', () => ({
      env: {
        ...baseEnv,
        NODE_ENV: 'production',
        CORS_ORIGIN: 'http://localhost:3000,https://finwise.app',
      },
    }));

    jest.doMock('./lib/redis', () => ({
      redis: { ping: jest.fn().mockResolvedValue('PONG') },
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

    app.get('/test/throw-429-default', async () => {
      const error: any = new Error();
      error.statusCode = 429;
      throw error;
    });

    app.get('/test/throw-request-default', async () => {
      const error: any = new Error();
      error.statusCode = 418;
      throw error;
    });

    app.get('/test/throw-generic-production', async () => {
      throw new Error('should not be logged in production');
    });

    await app.ready();
    return app;
  }

  it('should use default messages for 429 and generic request errors', async () => {
    const app = await loadProductionApp();

    const tooManyRequests = await app.inject({ method: 'GET', url: '/test/throw-429-default' });
    const requestError = await app.inject({ method: 'GET', url: '/test/throw-request-default' });

    expect(JSON.parse(tooManyRequests.body)).toEqual({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too Many Requests',
    });
    expect(JSON.parse(requestError.body)).toEqual({ message: 'Request Error' });

    await app.close();
  });

  it('should avoid logging generic errors in production', async () => {
    const app = await loadProductionApp();
    const errorSpy = jest.spyOn(app.log, 'error');

    const response = await app.inject({ method: 'GET', url: '/test/throw-generic-production' });

    expect(response.statusCode).toBe(500);
    expect(JSON.parse(response.body)).toEqual({ message: 'Internal Server Error' });
    expect(errorSpy).not.toHaveBeenCalled();

    await app.close();
  });
});
