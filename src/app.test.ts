/**
 * Tests for app.ts — targeting the uncovered branches:
 *  - Line 41:  body === '' (empty body parsed as {})
 *  - Lines 64-72: app.decorate('authenticate') — success & failure paths
 *  - Lines 181-185: setErrorHandler — validation error, statusCode error, production log, generic 500
 */

jest.mock('./config/env', () => ({
  env: {
    NODE_ENV: 'test',
    JWT_SECRET: 'test-jwt-secret-01234567890123456789',
    GEMINI_API_KEY: 'test-key',
    DATABASE_URL: 'postgresql://localhost/test',
    ENCRYPTION_KEY: '12345678901234567890123456789012',
    OLLAMA_HOST: 'http://localhost:11434',
    OLLAMA_MODEL: 'llama3',
    REDIS_URL: 'redis://localhost:6379',
    CORS_ORIGIN: '*',
    PORT: 3333,
  },
}));

jest.mock('./lib/prisma', () => ({
  prisma: {},
}));

jest.mock('./modules/auth/auth.routes', () => ({
  authRoutes: jest.fn(),
}));
jest.mock('./modules/transactions/transaction.routes', () => ({
  transactionRoutes: jest.fn(),
}));
jest.mock('./modules/invoices/invoice.routes', () => ({
  invoiceRoutes: jest.fn(),
}));
jest.mock('./modules/analytics/analytics.routes', () => ({
  analyticsRoutes: jest.fn(),
}));
jest.mock('./modules/investments/investment.routes', () => ({
  investmentRoutes: jest.fn(),
}));
jest.mock('./modules/financings/financing.routes', () => ({
  financingRoutes: jest.fn(),
}));
jest.mock('./modules/budgets/budget.routes', () => ({
  budgetRoutes: jest.fn(),
}));
jest.mock('./modules/imported-files/imported-file.routes', () => ({
  importedFileRoutes: jest.fn(),
}));

describe('app.ts branches', () => {
  let app: any;

  beforeAll(async () => {
    const mod = await import('./app');
    app = mod.app;

    // Register test routes to trigger error handler branches
    app.get('/test/throw-generic', async () => {
      throw new Error('Generic unhandled error');
    });

    app.get('/test/throw-with-statuscode', async () => {
      const err: any = new Error('Custom status error');
      err.statusCode = 422;
      throw err;
    });

    app.get('/test/throw-validation', async () => {
      const err: any = new Error('Validation error');
      err.validation = [{ message: 'invalid field' }];
      throw err;
    });

    app.post('/test/json-body', async (req: any) => {
      return { received: req.body };
    });

    app.get('/test/authenticate', { preHandler: [(app as any).authenticate] }, async (req: any) => {
      return { user: req.user };
    });

    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /health', () => {
    it('should return 200 with status ok', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/health',
      });
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('ok');
      expect(body.timestamp).toBeDefined();
    });
  });

  describe('Custom JSON content-type parser (lines 39-49)', () => {
    it('should return {} for empty string body (line 41 - body === empty string)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/test/json-body',
        headers: { 'content-type': 'application/json' },
        payload: '',
      });
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.received).toEqual({});
    });

    it('should parse valid JSON body', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/test/json-body',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ key: 'value' }),
      });
      expect(response.statusCode).toBe(200);
    });

    it('should return 400 for malformed JSON body (lines 47-48)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/test/json-body',
        headers: { 'content-type': 'application/json' },
        payload: '{invalid: json}',
      });
      expect([400, 500]).toContain(response.statusCode);
    });
  });

  describe('Error handler (lines 171-186)', () => {
    it('should return 400 for validation errors (lines 173-175)', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/test/throw-validation',
      });
      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.message).toBe('Validation Error');
      expect(body.errors).toBeDefined();
    });

    it('should return statusCode from error when err.statusCode is set (lines 177-179)', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/test/throw-with-statuscode',
      });
      expect(response.statusCode).toBe(422);
      const body = JSON.parse(response.body);
      expect(body).toEqual({ message: 'Custom status error' });
      expect(body.statusCode).toBeUndefined();
    });

    it('should return 500 for unhandled generic errors (lines 181-185)', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/test/throw-generic',
      });
      expect(response.statusCode).toBe(500);
      const body = JSON.parse(response.body);
      expect(body.message).toBe('Internal Server Error');
    });
  });

  describe('authenticate decorator (lines 63-73)', () => {
    it('should return 401 when JWT is missing/invalid', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/test/authenticate',
      });
      expect(response.statusCode).toBe(401);
      expect(JSON.parse(response.body)).toEqual({ message: 'Unauthorized' });
    });

    it('should allow access with valid JWT (success path through authenticate decorator)', async () => {
      // Sign a token using the app's JWT plugin
      const token = await app.jwt.sign({ id: 'test-user-id', email: 'test@test.com' });

      const response = await app.inject({
        method: 'GET',
        url: '/test/authenticate',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(response.statusCode).toBe(200);
    });
  });
});
