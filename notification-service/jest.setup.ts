process.env.NODE_ENV ??= 'test';
process.env.PORT ??= '3006';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/notification_test';
// Achado I5: par de teste fixo (nao e segredo de producao) — o mesmo valor e reusado
// em todos os 7 servicos para simplificar fixtures de teste/integracao. Ver
// scripts/generate-internal-keys.mjs para gerar pares reais de producao.
process.env.INTERNAL_JWT_PRIVATE_KEY ??=
  '{"crv":"Ed25519","d":"gGBikMKhAruhPUPm41_KDt61mDN4DE0uts-1t9fMD1Q","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}';
process.env.INTERNAL_JWT_PUBLIC_KEYS ??=
  '{"auth-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"billing-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"core-finance-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"admin-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"ai-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"notification-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"wealth-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}}';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.CORS_ORIGIN ??= '*';
process.env.SMTP_HOST ??= 'localhost';
process.env.SMTP_PORT ??= '1025';
process.env.SMTP_SECURE ??= 'false';
process.env.SMTP_USER ??= '';
process.env.SMTP_PASS ??= '';
process.env.SMTP_FROM ??= 'FinWise <no-reply@finwise.local>';
process.env.NOTIFICATION_WORKERS_ENABLED ??= 'false';
process.env.NOTIFICATION_MAX_ATTEMPTS ??= '3';
