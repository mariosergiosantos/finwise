process.env.NODE_ENV = 'test';
process.env.PORT = '3005';
process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/wealth_db';
process.env.JWT_SECRET = '12345678901234567890123456789012';
process.env.CORS_ORIGIN = '*';
process.env.BILLING_SERVICE_URL = 'http://billing.test';
process.env.INTERNAL_JWT_SECRET = 'internal-jwt-secret-0123456789abcdef';
process.env.REDIS_URL = 'redis://localhost:6379';
