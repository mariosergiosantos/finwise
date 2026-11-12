process.env.ADMIN_JWT_SECRET = 'test-jwt-secret-32-chars-minimum!';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_admin';
process.env.BILLING_SERVICE_URL = 'http://localhost:3003';
process.env.CORE_FINANCE_SERVICE_URL = 'http://localhost:3002';
process.env.NOTIFICATION_SERVICE_URL = 'http://localhost:3006';
// Achado I5: par de teste fixo (nao e segredo de producao) — o mesmo valor e reusado
// em todos os 7 servicos para simplificar fixtures de teste/integracao. Ver
// scripts/generate-internal-keys.mjs para gerar pares reais de producao.
process.env.INTERNAL_JWT_PRIVATE_KEY =
  '{"crv":"Ed25519","d":"gGBikMKhAruhPUPm41_KDt61mDN4DE0uts-1t9fMD1Q","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}';
process.env.ADMIN_PORTAL_ORIGINS = 'http://localhost:8081';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.NODE_ENV = 'test';
