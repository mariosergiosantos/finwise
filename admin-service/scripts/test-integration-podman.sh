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
export NODE_ENV=test
export DATABASE_URL="postgresql://postgres:postgres@localhost:5433/admin_integration?schema=public"
export REDIS_URL="redis://localhost:6380"
export BILLING_SERVICE_URL="http://localhost:8088"
export CORE_FINANCE_SERVICE_URL="http://localhost:8088"
export ADMIN_JWT_SECRET="integration-admin-jwt-secret-0123456789abcdef"
export INTERNAL_JWT_SECRET="integration-internal-jwt-secret-0123456789ab"
export ADMIN_PORTAL_ORIGINS="*"

# admin-service NAO possui pasta de migrations Prisma — o schema e criado via db push.
echo "[integration] aplicando schema Prisma (db push)..."
npx prisma db push

echo "[integration] rodando Jest (integração)..."
npx jest --config jest.integration.config.js --runInBand "$@"
