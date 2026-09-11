#!/usr/bin/env bash
set -euo pipefail

coverage=0
for arg in "$@"; do
  case "$arg" in
    --coverage)
      coverage=1
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      exit 2
      ;;
  esac
done

if ! command -v podman >/dev/null 2>&1; then
  echo "podman was not found in PATH." >&2
  exit 1
fi

if command -v npm.cmd >/dev/null 2>&1; then
  npm_bin="npm.cmd"
else
  npm_bin="npm"
fi

run_id="${INTEGRATION_RUN_ID:-$(date +%s)-$$}"
pg_name="finwise-it-postgres-$run_id"
redis_name="finwise-it-redis-$run_id"
wiremock_name="finwise-it-wiremock-$run_id"

cleanup() {
  podman rm -f "$wiremock_name" "$redis_name" "$pg_name" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

cleanup

podman run -d --name "$pg_name" \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=finwise_integration \
  -p 5432 \
  postgres:16-alpine >/dev/null

podman run -d --name "$redis_name" \
  -p 6379 \
  redis:7-alpine >/dev/null

podman run -d --name "$wiremock_name" \
  -p 8080 \
  wiremock/wiremock:3.9.2 >/dev/null

host_port() {
  local container="$1"
  local port="$2"
  local mapping
  mapping="$(podman port "$container" "$port/tcp" | head -n 1)"
  mapping="${mapping##* }"
  mapping="${mapping##*:}"
  if [ -z "$mapping" ]; then
    echo "Could not resolve mapped port $port for $container" >&2
    exit 1
  fi
  echo "$mapping"
}

wait_for_postgres() {
  for _ in $(seq 1 60); do
    if podman exec "$pg_name" pg_isready -U postgres -d finwise_integration >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "Postgres did not become ready." >&2
  podman logs "$pg_name" >&2 || true
  exit 1
}

wait_for_redis() {
  for _ in $(seq 1 30); do
    if [ "$(podman exec "$redis_name" redis-cli ping 2>/dev/null || true)" = "PONG" ]; then
      return 0
    fi
    sleep 1
  done
  echo "Redis did not become ready." >&2
  podman logs "$redis_name" >&2 || true
  exit 1
}

wait_for_wiremock() {
  local port="$1"
  for _ in $(seq 1 60); do
    if curl -fsS "http://127.0.0.1:$port/__admin" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "WireMock did not become ready." >&2
  podman logs "$wiremock_name" >&2 || true
  exit 1
}

wait_for_postgres
wait_for_redis

pg_port="$(host_port "$pg_name" 5432)"
redis_port="$(host_port "$redis_name" 6379)"
wiremock_port="$(host_port "$wiremock_name" 8080)"

wait_for_wiremock "$wiremock_port"

export INTEGRATION_EXTERNAL_SERVICES=true
export NODE_ENV=integration-test
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:$pg_port/finwise_integration?schema=public"
export REDIS_URL="redis://127.0.0.1:$redis_port"
export OLLAMA_HOST="http://127.0.0.1:$wiremock_port"
export OLLAMA_MODEL="${OLLAMA_MODEL:-llama3}"
export AI_PROVIDERS=ollama
export ENCRYPTION_KEY="${ENCRYPTION_KEY:-01234567890123456789012345678901}"
export GEMINI_API_KEY="${GEMINI_API_KEY:-integration-gemini-placeholder}"
export JWT_SECRET="${JWT_SECRET:-integration-jwt-secret-01234567890123456789}"
export CORS_ORIGIN="${CORS_ORIGIN:-*}"

if [ "$coverage" -eq 1 ]; then
  "$npm_bin" run test:integration -- --coverage --coverageReporters=text --runInBand
else
  "$npm_bin" run test:integration -- --runInBand
fi
