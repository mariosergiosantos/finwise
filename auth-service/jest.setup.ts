process.env.NODE_ENV ??= 'test';
process.env.PORT ??= '3001';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/auth_test';
process.env.BILLING_DB_URL ??= 'postgresql://postgres:postgres@localhost:5432/billing_test';
process.env.BILLING_SERVICE_URL ??= 'http://localhost:3003';
process.env.CORE_FINANCE_SERVICE_URL ??= 'http://localhost:3002';
process.env.WEALTH_SERVICE_URL ??= 'http://localhost:3005';
process.env.AI_SERVICE_URL ??= 'http://localhost:3004';
process.env.NOTIFICATION_SERVICE_URL ??= 'http://localhost:3006';
process.env.AUTH_SERVICE_URL ??= 'http://localhost:3001';
process.env.JWT_SECRET ??= 'test-jwt-secret-01234567890123456789';
// Achado I5: par de teste fixo (nao e segredo de producao) — o mesmo valor e reusado
// em todos os 7 servicos para simplificar fixtures de teste/integracao. Ver
// scripts/generate-internal-keys.mjs para gerar pares reais de producao.
process.env.INTERNAL_JWT_PRIVATE_KEY ??=
  '{"crv":"Ed25519","d":"gGBikMKhAruhPUPm41_KDt61mDN4DE0uts-1t9fMD1Q","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}';
process.env.INTERNAL_JWT_PUBLIC_KEYS ??=
  '{"auth-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"billing-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"core-finance-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"admin-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"ai-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"notification-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"wealth-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}}';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.CORS_ORIGIN ??= '*';
