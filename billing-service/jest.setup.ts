process.env.NODE_ENV ??= 'test';
process.env.PORT ??= '3003';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/billing_test';
process.env.JWT_SECRET ??= 'test-jwt-secret-01234567890123456789';
// Achado I5: par de teste fixo (nao e segredo de producao) — reusado nos 7 servicos.
process.env.INTERNAL_JWT_PRIVATE_KEY ??=
  '{"crv":"Ed25519","d":"gGBikMKhAruhPUPm41_KDt61mDN4DE0uts-1t9fMD1Q","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}';
process.env.INTERNAL_JWT_PUBLIC_KEYS ??=
  '{"auth-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"billing-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"core-finance-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"admin-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"ai-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"notification-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"},"wealth-service":{"crv":"Ed25519","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}}';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.CORS_ORIGIN ??= '*';
process.env.AUTH_SERVICE_URL ??= 'http://localhost:3001';
process.env.NOTIFICATION_SERVICE_URL ??= 'http://localhost:3006';
process.env.PAYMENTS_ENABLED ??= 'false';
process.env.PAYMENT_PROVIDER ??= 'stripe';
process.env.PAYMENT_API_BASE_URL ??= 'http://localhost:8088';
process.env.PAYMENT_API_KEY ??= 'test-payment-api-key';
process.env.PAYMENT_WEBHOOK_SECRET ??= 'test-payment-webhook-secret';
process.env.PAYMENT_SUCCESS_URL ??= 'http://localhost:8080/settings?checkout=success';
process.env.PAYMENT_CANCEL_URL ??= 'http://localhost:8080/settings?checkout=cancel';
