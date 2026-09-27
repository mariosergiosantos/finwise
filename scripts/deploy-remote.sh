#!/usr/bin/env bash
# ════════════════════════════════════════════════════════════════════════════
# Deploy no host — executado por SSH pelo workflow de CD.
#
# A promessa deste script: ou a stack termina rodando a IMAGE_TAG nova e
# saudável, ou volta inteira para a tag anterior. Nunca um meio-termo em que
# parte dos serviços subiu e parte não.
#
# Como o rollback funciona: a tag em uso fica gravada no .env do host. Antes de
# trocar, a atual é copiada para .env.previous. Se qualquer etapa falhar, o
# trap restaura esse arquivo e sobe a stack de novo.
#
# LIMITE IMPORTANTE — migrations não são revertidas. O rollback volta apenas a
# imagem. Uma migration destrutiva (DROP COLUMN, renomear, NOT NULL sem default)
# deixaria a versão anterior sem conseguir ler o banco, e aí o rollback não
# salva. Por isso a regra: migrations sempre aditivas (expand/contract) —
# primeiro adiciona e passa a escrever nos dois lugares, só numa release
# posterior remove o antigo.
#
# Variáveis esperadas do CD:
#   IMAGE_TAG       tag a aplicar (ex.: sha-a1b2c3d)
#   GHCR_OWNER      owner/repo (ex.: mariosergiosantos/financas)
#   REGISTRY_USER   usuário para login no ghcr.io
#   REGISTRY_TOKEN  token para login no ghcr.io
#   GATEWAY_URL     URL interna do gateway para o smoke test
# ════════════════════════════════════════════════════════════════════════════
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="${DEPLOY_DIR}/docker/docker-compose.prod.yml"
ENV_FILE="${DEPLOY_DIR}/.env"
PREV_ENV_FILE="${DEPLOY_DIR}/.env.previous"

: "${IMAGE_TAG:?IMAGE_TAG e obrigatoria}"
: "${GHCR_OWNER:?GHCR_OWNER e obrigatoria}"
GATEWAY_URL="${GATEWAY_URL:-http://127.0.0.1}"

compose() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

log() { printf '[deploy] %s\n' "$*"; }
fail() { printf '[deploy] ERRO: %s\n' "$*" >&2; }

# ── Pré-condições ───────────────────────────────────────────────────────────
# O .env do host guarda os segredos de produção e nunca é versionado. Sem ele,
# o compose subiria com variáveis vazias — melhor parar aqui.
if [ ! -f "$ENV_FILE" ]; then
  fail "nao encontrei ${ENV_FILE}."
  fail "Crie-o no host com os segredos de producao (veja docker-compose.prod.yml)."
  exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
  fail "nao encontrei ${COMPOSE_FILE}."
  exit 1
fi

# O gateway (docker-compose.prod.yml) recusa subir se GATEWAY_TRUSTED_PROXIES
# e GATEWAY_NO_TRUSTED_PROXIES estiverem ambos vazios (fail-safe do achado
# 15/3). Se isso não estiver configurado, o `compose up` mais abaixo entra em
# crash-loop e o rollback não recupera, porque a imagem do nginx não muda com
# a IMAGE_TAG. Falhar aqui, antes de tocar em qualquer container.
gateway_trusted_proxies="$(grep -E '^GATEWAY_TRUSTED_PROXIES=' "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true)"
gateway_no_trusted_proxies="$(grep -E '^GATEWAY_NO_TRUSTED_PROXIES=' "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true)"
if [ -z "$gateway_trusted_proxies" ] && [ "$gateway_no_trusted_proxies" != "true" ]; then
  fail "GATEWAY_TRUSTED_PROXIES e GATEWAY_NO_TRUSTED_PROXIES nao estao definidos em ${ENV_FILE}."
  fail "Defina os CIDRs do proxy confiavel em GATEWAY_TRUSTED_PROXIES, ou GATEWAY_NO_TRUSTED_PROXIES=true se o gateway fica exposto direto (sem LB/CDN). Veja docs/ci-cd.md secao 3.1."
  exit 1
fi

# ── Guarda o estado atual para o rollback ───────────────────────────────────
PREVIOUS_TAG="$(grep -E '^IMAGE_TAG=' "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true)"
cp "$ENV_FILE" "$PREV_ENV_FILE"

if [ -n "$PREVIOUS_TAG" ]; then
  log "tag atual: ${PREVIOUS_TAG} -> nova: ${IMAGE_TAG}"
else
  log "primeiro deploy neste host; aplicando ${IMAGE_TAG}"
fi

ROLLED_BACK=0
rollback() {
  local code=$?
  [ "$code" -eq 0 ] && return 0
  [ "$ROLLED_BACK" -eq 1 ] && return 0
  ROLLED_BACK=1

  if [ -z "$PREVIOUS_TAG" ]; then
    fail "deploy falhou e nao ha versao anterior para restaurar."
    fail "A stack pode estar parcialmente no ar — inspecione com 'docker compose ps'."
    return 0
  fi

  fail "deploy falhou; restaurando ${PREVIOUS_TAG}..."
  cp "$PREV_ENV_FILE" "$ENV_FILE"
  if compose up -d --wait --wait-timeout 180; then
    log "rollback para ${PREVIOUS_TAG} concluido."
  else
    fail "o rollback tambem falhou. Intervencao manual necessaria no host."
  fi
}
trap rollback EXIT

# ── Aplica a nova tag ───────────────────────────────────────────────────────
set_env_var() {
  local key="$1" value="$2"
  if grep -qE "^${key}=" "$ENV_FILE"; then
    # Delimitador `|` porque valores podem conter `/` (owner/repo).
    sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

set_env_var IMAGE_TAG "$IMAGE_TAG"
set_env_var GHCR_OWNER "$(echo "$GHCR_OWNER" | tr '[:upper:]' '[:lower:]')"

# ── Registry ────────────────────────────────────────────────────────────────
if [ -n "${REGISTRY_TOKEN:-}" ]; then
  log "autenticando no ghcr.io..."
  printf '%s' "$REGISTRY_TOKEN" | docker login ghcr.io -u "${REGISTRY_USER:-x}" --password-stdin
fi

log "baixando imagens da tag ${IMAGE_TAG}..."
compose pull --quiet

# ── Infraestrutura primeiro ─────────────────────────────────────────────────
# As migrations precisam de um Postgres saudável, e ele precisa estar de pé
# antes de qualquer container de aplicação.
log "subindo Postgres e Redis..."
compose up -d --wait --wait-timeout 120 postgres redis

# ── Migrations antes dos containers novos ───────────────────────────────────
# `run --rm` usa a imagem NOVA para migrar, mas sem colocar o serviço no ar:
# o esquema é atualizado antes de qualquer tráfego chegar à versão nova.
log "aplicando migrations..."
for svc in auth-service core-finance-service billing-service admin-service \
           wealth-service notification-service ai-service; do
  log "  migrations: ${svc}"
  if ! compose run --rm --no-deps "$svc" npx prisma migrate deploy; then
    fail "migration de ${svc} falhou."
    exit 1
  fi
done

# ── Sobe a stack ────────────────────────────────────────────────────────────
# `--wait` respeita os healthchecks do compose: o comando só retorna quando
# todo serviço responde, ou falha no timeout.
log "subindo a stack completa..."
compose up -d --wait --wait-timeout 300 --remove-orphans

# ── Smoke test ──────────────────────────────────────────────────────────────
# Healthcheck diz que o processo subiu; o smoke diz que o sistema responde de
# ponta a ponta, atravessando o gateway.
log "executando smoke test contra ${GATEWAY_URL}..."
if ! GATEWAY_URL="$GATEWAY_URL" bash "${DEPLOY_DIR}/scripts/smoke-test.sh"; then
  fail "smoke test reprovou."
  exit 1
fi

# ── Sucesso ─────────────────────────────────────────────────────────────────
trap - EXIT
log "limpando imagens orfas..."
docker image prune -f --filter 'until=168h' >/dev/null 2>&1 || true

log "deploy de ${IMAGE_TAG} concluido com sucesso."
compose ps --format 'table {{.Service}}\t{{.Status}}'
