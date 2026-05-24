process.env.NODE_ENV ??= 'test';
process.env.PORT ??= '3001';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/auth_test';
process.env.BILLING_DB_URL ??= 'postgresql://postgres:postgres@localhost:5432/billing_test';
process.env.JWT_SECRET ??= 'test-jwt-secret-01234567890123456789';
process.env.SERVICE_TOKEN ??= 'service-token-0123456789';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.CORS_ORIGIN ??= '*';
