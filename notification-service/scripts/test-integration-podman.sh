#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

COMPOSE_FILE="podman-compose.integration.yml"
cleanup() {
  podman compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[integration] subindo Postgres/Redis/Mailpit via Podman..."
podman compose -f "$COMPOSE_FILE" up -d --wait

export INTEGRATION_EXTERNAL_SERVICES=true
export NODE_ENV=integration-test
export RATE_LIMIT_DISABLED=true
export DATABASE_URL="postgresql://postgres:postgres@localhost:5434/notification_integration?schema=public"
export REDIS_URL="redis://localhost:6381"
export INTERNAL_JWT_SECRET="integration-internal-jwt-secret-0123456789ab"
export CORS_ORIGIN="*"
export SMTP_HOST="localhost"
export SMTP_PORT="1026"
export SMTP_SECURE="false"
export SMTP_USER=""
export SMTP_PASS=""
export SMTP_FROM="FinWise <no-reply@finwise.local>"
export NOTIFICATION_WORKERS_ENABLED="false"
export NOTIFICATION_MAX_ATTEMPTS="3"
export MAILPIT_API_URL="http://localhost:8026"

echo "[integration] aplicando migracoes Prisma..."
npx prisma migrate deploy

echo "[integration] rodando Jest (integracao)..."
npx jest --config jest.integration.config.js --runInBand "$@"
