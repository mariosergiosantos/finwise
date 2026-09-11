#!/usr/bin/env bash
set -euo pipefail

# Ancora no diretorio do servico (pai de scripts/), independente do cwd de invocacao.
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
export DATABASE_URL="postgresql://postgres:postgres@localhost:5433/ai_integration?schema=public"
export REDIS_URL="redis://localhost:6380"
export AUTH_SERVICE_URL="http://localhost:8088"
export BILLING_SERVICE_URL="http://localhost:8088"
export CORE_FINANCE_SERVICE_URL="http://localhost:8088"
export OLLAMA_HOST="http://localhost:8088"
export OLLAMA_MODEL="llama3"
export AI_PROVIDERS="ollama"
export GEMINI_API_KEY="integration-gemini-placeholder"
export JWT_SECRET="integration-jwt-secret-0123456789abcdef"
export INTERNAL_JWT_SECRET="integration-internal-jwt-secret-0123456789ab"
export CORS_ORIGIN="*"

echo "[integration] aplicando migracoes Prisma..."
npx prisma migrate deploy

echo "[integration] rodando Jest (integracao)..."
npx jest --config jest.integration.config.js --runInBand "$@"
