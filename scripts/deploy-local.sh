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
#   ./scripts/deploy-local.sh --all           # reconstrói TODAS as imagens (ignora o que mudou)
#   ./scripts/deploy-local.sh --no-build      # NAO constroi: usa as imagens ja carregadas (ver abaixo)
#
# Modo --no-build ("build aqui, run la"): as imagens foram construidas em outra maquina e enviadas
# por scripts/deploy-remoto.sh. Aqui so atualiza o codigo, aplica as migrations e sobe com
# `start-stack.sh --no-build`, que falha se faltar alguma imagem. DEPLOY_EXPECT_COMMIT (opcional)
# aborta se o codigo daqui nao for o commit que originou as imagens.
#
# Rebuild seletivo: so reconstroi os servicos cujo diretorio mudou desde o ultimo deploy bem
# sucedido (guardado em .deploy-state, ignorado pelo git). Reconstroi tudo quando nao ha estado
# (primeiro deploy, banco recem importado), quando o commit anterior sumiu do repo, com --all, e
# reconstroi tambem qualquer servico cujo container nao exista. O estado so avanca quando o deploy
# termina inteiro, entao um build que cai no meio e refeito no proximo deploy.
#
# Migrations: os containers NAO rodam migrations e a imagem de producao nao leva o CLI do Prisma,
# entao `prisma migrate deploy` roda aqui no host (precisa de Node), por servico, contra o
# Postgres publicado em localhost:5432. So migrations aditivas (expand/contract), ver docs/ci-cd.md.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BRANCH="${DEPLOY_BRANCH:-main}"
PULL=1
FORCE_ALL=""
NO_BUILD=""
for arg in "$@"; do
  case "$arg" in
    --no-pull) PULL="" ;;
    --all) FORCE_ALL=1 ;;
    --no-build) NO_BUILD=1 ;;
    *) echo "Argumento desconhecido: $arg" >&2; exit 1 ;;
  esac
done

# Servicos com banco proprio (mesma ordem do start-stack.sh).
DB_SERVICES=(auth-service billing-service notification-service ai-service core-finance-service admin-service)
# Tudo que tem imagem propria (cada um builda a partir do proprio diretorio, sem codigo compartilhado).
ALL_SERVICES=("${DB_SERVICES[@]}" finwise-hub admin-hub)
STATE_FILE="$ROOT/.deploy-state"

# Decide o que reconstruir. Preenche BUILD_FLAG (argumento do start-stack.sh), REBUILD_LIST e
# RELOAD_GATEWAY. Na duvida, reconstroi tudo.
plan_build() {
  BUILD_FLAG="--build"; REBUILD_LIST="todos"; RELOAD_GATEWAY=""
  if [ -n "$FORCE_ALL" ]; then echo "  motivo: --all"; return; fi

  local last
  last="$(cat "$STATE_FILE" 2>/dev/null || true)"
  if [ -z "$last" ]; then echo "  motivo: sem deploy anterior registrado"; return; fi
  if ! git cat-file -e "${last}^{commit}" 2>/dev/null; then
    echo "  motivo: o commit do ultimo deploy (${last:0:7}) nao existe mais neste repo"; return
  fi

  # Alterados desde o ultimo deploy: commits novos + working tree + arquivos novos nao rastreados.
  local changed svc picked=()
  changed="$({ git diff --name-only "$last"; git ls-files --others --exclude-standard; } | sort -u)"
  for svc in "${ALL_SERVICES[@]}"; do
    if grep -q "^${svc}/" <<<"$changed"; then
      picked+=("$svc")
    elif ! podman ps -a --format '{{.Names}}' | grep -q "$svc"; then
      echo "  $svc: sem container, sera construido"
      picked+=("$svc")
    fi
  done
  grep -q '^docker/nginx/' <<<"$changed" && RELOAD_GATEWAY=1

  local list=""
  [ "${#picked[@]}" -eq 0 ] || list="$(IFS=,; echo "${picked[*]}")"
  BUILD_FLAG="--build-only=${list}"
  REBUILD_LIST="${list:-nenhum}"
  echo "  alterados desde ${last:0:7}: $(wc -l <<<"$changed" | tr -d ' ') arquivo(s)"
}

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

if [ -n "$NO_BUILD" ] && [ -n "$FORCE_ALL" ]; then
  echo "erro: --no-build nao combina com --all (nao ha o que reconstruir aqui)" >&2; exit 1
fi
# As imagens foram construidas a partir de um commit; o compose e as migrations daqui precisam ser
# desse mesmo commit, senao a stack sobe com codigo de uma versao e configuracao de outra.
if [ -n "${DEPLOY_EXPECT_COMMIT:-}" ] && [ "$(git rev-parse HEAD)" != "$DEPLOY_EXPECT_COMMIT" ]; then
  echo "erro: o codigo daqui esta em $(git rev-parse --short HEAD), mas as imagens foram construidas de ${DEPLOY_EXPECT_COMMIT:0:7}." >&2
  echo "      Publique o commit (git push) e rode o deploy de novo." >&2
  exit 1
fi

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

if [ -n "$NO_BUILD" ]; then
  # Imagens vindas prontas: nada a planejar. O reload do gateway e barato e idempotente, entao
  # roda sempre (nao ha como saber aqui se docker/nginx mudou entre os dois deploys).
  BUILD_FLAG="--no-build"; RELOAD_GATEWAY=1
  echo "== Sem build neste deploy (imagens ja carregadas) =="
else
  echo "== Planejando o rebuild =="
  plan_build
  echo "  reconstruir: $REBUILD_LIST"
fi

echo "== Subindo a stack =="
./scripts/start-stack.sh "$BUILD_FLAG"

# As rotas do gateway sao montadas como pasta: basta recarregar, sem recriar o container.
if [ -n "$RELOAD_GATEWAY" ]; then
  echo "== Recarregando o gateway (docker/nginx mudou) =="
  podman exec financas-nginx nginx -t && podman exec financas-nginx nginx -s reload
fi

echo
echo "== Containers =="
podman ps --format '{{.Names}}\t{{.Status}}'

# Registra o estado so se tudo acima passou (set -e) e o working tree rastreado esta limpo: com
# alteracoes nao commitadas o commit nao descreve o que foi implantado, entao o proximo deploy
# recalcula a partir do estado anterior.
if [ -z "$(git status --porcelain --untracked-files=no)" ]; then
  git rev-parse HEAD > "$STATE_FILE"
else
  echo "aviso: working tree com alteracoes; estado do deploy nao atualizado (o proximo deploy reconstroi o que mudou)" >&2
fi
echo
echo "Deploy concluido: $(git rev-parse --short HEAD) em $(date '+%Y-%m-%d %H:%M:%S')"
