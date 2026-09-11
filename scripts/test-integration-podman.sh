#!/usr/bin/env bash
set -euo pipefail

# Ancora no diretório do serviço (pai de scripts/), independente do cwd de invocação.
cd "$(dirname "${BASH_SOURCE[0]}")/.."

COMPOSE_FILE="podman-compose.integration.yml"
cleanup() {
  podman compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[integration] subindo Postgres/Redis/WireMock via Podman..."
podman compose -f "$COMPOSE_FILE" up -d --wait

export INTEGRATION_EXTERNAL_SERVICES=true
export NODE_ENV=integration-test
export DATABASE_URL="postgresql://postgres:postgres@localhost:5433/billing_integration?schema=public"
export REDIS_URL="redis://localhost:6380"
export AUTH_SERVICE_URL="http://localhost:8088"
export NOTIFICATION_SERVICE_URL="http://localhost:8088"
export JWT_SECRET="integration-jwt-secret-0123456789abcdef"
export INTERNAL_JWT_SECRET="integration-internal-jwt-secret-0123456789ab"
export CORS_ORIGIN="*"
export PAYMENTS_ENABLED=false
export PAYMENT_PROVIDER=stripe
export PAYMENT_API_BASE_URL="http://localhost:8088"
export PAYMENT_API_KEY="integration-payment-api-key"
export PAYMENT_WEBHOOK_SECRET="integration-payment-webhook-secret"
export PAYMENT_SUCCESS_URL="http://localhost:8080/settings?checkout=success"
export PAYMENT_CANCEL_URL="http://localhost:8080/settings?checkout=cancel"

echo "[integration] aplicando migracoes Prisma..."
npx prisma migrate deploy

echo "[integration] rodando Jest (integração)..."
npx jest --config jest.integration.config.js --runInBand "$@"
