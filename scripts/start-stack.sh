#!/usr/bin/env bash
# Sobe (ou derruba) a stack completa do monorepo financas com Podman Compose.
#
# Modelo de runtime (ver docs/stack-runtime.md):
#   1. Infra compartilhada (Postgres + Redis + Nginx gateway) em docker/docker-compose.yml
#   2. Cada microservico / frontend no seu proprio docker-compose.yml, ligado a rede finwise_net
#
# Uso:
#   ./scripts/start-stack.sh           # sobe tudo em background (sem rebuild)
#   ./scripts/start-stack.sh --build   # forca rebuild das imagens ao subir
#   ./scripts/start-stack.sh --down    # derruba tudo na ordem inversa

set -euo pipefail

# Raiz do monorepo = pasta pai deste script. Todos os paths abaixo sao relativos a ela.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

INFRA="docker/docker-compose.yml"

# Ordem de subida respeita as dependencias logicas entre os servicos.
# (auth e billing primeiro; ai antes do core; frontend por ultimo.)
SERVICES=(
  auth-service
  billing-service
  notification-service
  ai-service
  core-finance-service
  wealth-service
  admin-service
  finwise-hub
  admin-hub
)

BUILD=""
DOWN=""
for arg in "$@"; do
  case "$arg" in
    --build) BUILD="--build" ;;
    --down)  DOWN="1" ;;
    *) echo "Argumento desconhecido: $arg" >&2; exit 1 ;;
  esac
done

wait_healthy() {
  local container="$1"
  local timeout="${2:-120}"
  local deadline=$(( $(date +%s) + timeout ))
  local status=""
  printf '  aguardando %s ficar saudavel' "$container"
  while [ "$(date +%s)" -lt "$deadline" ]; do
    status="$(podman inspect --format '{{.State.Health.Status}}' "$container" 2>/dev/null || true)"
    if [ "$status" = "healthy" ]; then echo " ok"; return 0; fi
    printf '.'
    sleep 2
  done
  echo
  echo "Timeout aguardando $container ficar saudavel (ultimo status: '$status')" >&2
  exit 1
}

if [ -n "$DOWN" ]; then
  echo "== Derrubando aplicacoes =="
  for (( idx=${#SERVICES[@]}-1; idx>=0; idx-- )); do
    svc="${SERVICES[$idx]}"
    echo "-- $svc"
    podman compose -f "$svc/docker-compose.yml" down
  done
  echo "== Derrubando infra =="
  podman compose -f "$INFRA" down
  echo "Stack derrubada."
  exit 0
fi

echo "== Subindo infra ($INFRA) =="
podman compose -f "$INFRA" up -d $BUILD

wait_healthy financas-postgres
wait_healthy financas-redis

for svc in "${SERVICES[@]}"; do
  echo "== Subindo $svc =="
  podman compose -f "$svc/docker-compose.yml" up -d $BUILD
done

echo
echo "Stack no ar:"
echo "  Gateway API : http://localhost:9000"
echo "  Frontend    : http://localhost:8080"
echo "  Health checks por servico em docs/stack-runtime.md"
