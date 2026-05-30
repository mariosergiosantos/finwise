#!/usr/bin/env bash
set -euo pipefail

# Ancora no diretorio do servico (pai de scripts/), independente do cwd de invocacao.
cd "$(dirname "${BASH_SOURCE[0]}")/.."

COMPOSE_FILE="podman-compose.integration.yml"
cleanup() {
  podman compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[integration] subindo Postgres via Podman..."
podman compose -f "$COMPOSE_FILE" up -d --wait

export INTEGRATION_EXTERNAL_SERVICES=true
export NODE_ENV=test
export DATABASE_URL="postgresql://postgres:postgres@localhost:5433/wealth_integration?schema=public"
export JWT_SECRET="integration-jwt-secret-0123456789abcdef"
export SERVICE_TOKEN="integration-service-token-0123456789"
export CORS_ORIGIN="*"

echo "[integration] aplicando migracoes Prisma..."
npx prisma migrate deploy

echo "[integration] rodando Jest (integracao)..."
npx jest --config jest.integration.config.js --runInBand "$@"
