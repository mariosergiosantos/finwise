#!/usr/bin/env bash
# Deploy LOCAL: roda na maquina que hospeda a stack (Podman no WSL).
#
# Atualiza o codigo (so fast-forward), aplica as migrations de cada servico e (re)sobe a stack com
# `start-stack.sh --build`. Nao faz parte do CI/CD: e o processo manual de deploy da stack local.
# Para disparar daqui de outra maquina, use scripts/deploy-remoto.sh.
#
# Uso:
#   ./scripts/deploy-local.sh                 # branch main
#   DEPLOY_BRANCH=feat/x ./scripts/deploy-local.sh
#   ./scripts/deploy-local.sh --no-pull       # nao mexe no git (deploy do working tree atual)
#
# Migrations: os containers NAO rodam migrations e a imagem de producao nao leva o CLI do Prisma,
# entao `prisma migrate deploy` roda aqui no host (precisa de Node), por servico, contra o
# Postgres publicado em localhost:5432. So migrations aditivas (expand/contract), ver docs/ci-cd.md.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BRANCH="${DEPLOY_BRANCH:-main}"
PULL=1
for arg in "$@"; do
  case "$arg" in
    --no-pull) PULL="" ;;
    *) echo "Argumento desconhecido: $arg" >&2; exit 1 ;;
  esac
done

# Servicos com banco proprio (mesma ordem do start-stack.sh).
DB_SERVICES=(auth-service billing-service notification-service ai-service core-finance-service admin-service)

# Le uma variavel do .env sem `source` (o bash estraga o JSON das chaves Ed25519).
read_env_var() {
  local file="$1/.env" name="$2" value
  [ -f "$file" ] || return 0
  value="$(grep -m1 "^${name}=" "$file" | cut -d= -f2- | tr -d '\r' || true)"
  value="${value#\'}"; value="${value%\'}"
  value="${value#\"}"; value="${value%\"}"
  printf '%s' "$value"
}

echo "== Conferindo o Podman =="
if ! podman info >/dev/null 2>&1; then
  echo "Podman nao responde; tentando iniciar a maquina..."
  podman machine start >/dev/null 2>&1 || true
  podman info >/dev/null 2>&1 || { echo "erro: Podman indisponivel (podman machine list)" >&2; exit 1; }
fi

if [ -n "$PULL" ]; then
  echo "== Atualizando o codigo ($BRANCH) =="
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "erro: ha alteracoes locais nao commitadas; o deploy so faz fast-forward. Resolva ou use --no-pull." >&2
    git status --short --untracked-files=no >&2
    exit 1
  fi
  git fetch origin "$BRANCH"
  git checkout "$BRANCH"
  git merge --ff-only "origin/$BRANCH"
fi
echo "Commit em deploy: $(git rev-parse --short HEAD) - $(git log -1 --format=%s)"

echo "== Subindo a infra (Postgres e Redis) =="
podman compose -f docker/docker-compose.yml up -d
printf '  aguardando o Postgres'
for _ in $(seq 1 60); do
  if podman exec financas-postgres pg_isready -U postgres >/dev/null 2>&1; then echo " ok"; break; fi
  printf '.'; sleep 2
done
podman exec financas-postgres pg_isready -U postgres >/dev/null 2>&1 \
  || { echo "erro: Postgres nao ficou pronto" >&2; exit 1; }

echo "== Aplicando migrations =="
for svc in "${DB_SERVICES[@]}"; do
  url="$(read_env_var "$svc" DATABASE_URL)"
  [ -n "$url" ] || { echo "erro: $svc/.env sem DATABASE_URL (copie os .env, ver docs/mover-stack-outra-maquina.md)" >&2; exit 1; }
  echo "-- $svc"
  (
    cd "$svc"
    # Reinstala so quando falta node_modules ou o lockfile mudou.
    if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
      npm ci
    fi
    if [ -d prisma/migrations ]; then
      DATABASE_URL="$url" npx prisma migrate deploy
    else
      # admin-service nao tem migrations: db push (recusa sozinho mudanca que perderia dados).
      DATABASE_URL="$url" npx prisma db push
    fi
  )
done

echo "== Subindo a stack (build das imagens) =="
./scripts/start-stack.sh --build

echo
echo "== Containers =="
podman ps --format '{{.Names}}\t{{.Status}}'
echo
echo "Deploy concluido: $(git rev-parse --short HEAD) em $(date '+%Y-%m-%d %H:%M:%S')"
