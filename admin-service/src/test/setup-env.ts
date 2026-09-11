process.env.ADMIN_JWT_SECRET = 'test-jwt-secret-32-chars-minimum!';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_admin';
process.env.BILLING_SERVICE_URL = 'http://localhost:3003';
process.env.CORE_FINANCE_SERVICE_URL = 'http://localhost:3333';
process.env.INTERNAL_JWT_SECRET = 'test-internal-jwt-secret-0123456789012345';
process.env.ADMIN_PORTAL_ORIGINS = 'http://localhost:8081';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.NODE_ENV = 'test';
