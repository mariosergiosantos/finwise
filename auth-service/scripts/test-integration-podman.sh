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

# Carrega as variaveis de integracao do .env.integration (fonte unica,
# compartilhada com o CI para evitar divergencia entre local e pipeline).
set -a
# shellcheck disable=SC1091
source .env.integration
set +a
export EXPORT_DIR="$(pwd)/tmp/integration-exports"

echo "[integration] aplicando migracoes Prisma..."
npx prisma migrate deploy

echo "[integration] rodando Jest (integração)..."
npx jest --config jest.integration.config.js --runInBand "$@"
