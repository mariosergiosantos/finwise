"use strict";
process.env.NODE_ENV ??= 'test';
process.env.PORT ??= '3002';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/core_test';
process.env.JWT_SECRET ??= 'test-jwt-secret-01234567890123456789';
process.env.INTERNAL_JWT_SECRET ??= 'test-internal-jwt-secret-0123456789012345';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.CORS_ORIGIN ??= '*';
process.env.BILLING_SERVICE_URL ??= 'http://localhost:3003';
