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
#   ./scripts/start-stack.sh --build-only=auth-service,finwise-hub   # rebuild so desses
#   ./scripts/start-stack.sh --no-build   # nunca constroi; falha se faltar imagem (deploy "build aqui, run la")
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
  admin-service
  finwise-hub
  admin-hub
)

BUILD=""
BUILD_ONLY=""
NO_BUILD=""
DOWN=""
for arg in "$@"; do
  case "$arg" in
    --build) BUILD="--build" ;;
    # Nunca constroi: sobe so com as imagens que ja existem e FALHA se faltar alguma. E o modo
    # do deploy "build aqui, run la" (scripts/deploy-remoto.sh), em que as imagens vem prontas
    # de outra maquina e a de destino, mais lenta, nao deve compilar nada em silencio.
    --no-build) NO_BUILD="--no-build" ;;
    # Reconstrói só os serviços da lista (ex.: --build-only=auth-service,finwise-hub); os demais
    # sobem com a imagem que já existe. Usado pelo deploy-local.sh. Lista vazia = não reconstrói nenhum.
    --build-only=*) BUILD_ONLY=",${arg#*=}," ;;
    --down)  DOWN="1" ;;
    *) echo "Argumento desconhecido: $arg" >&2; exit 1 ;;
  esac
done

# Flag de build de um servico: tudo com --build; ou so os listados em --build-only.
build_flag_for() {
  if [ -n "$NO_BUILD" ]; then printf -- '--no-build'; return; fi
  if [ -n "$BUILD" ] || [[ "$BUILD_ONLY" == *",$1,"* ]]; then printf -- '--build'; fi
}

if [ -n "$NO_BUILD" ] && { [ -n "$BUILD" ] || [ -n "$BUILD_ONLY" ]; }; then
  echo "erro: --no-build nao combina com --build nem --build-only" >&2; exit 1
fi

# Le uma variavel do .env de um servico sem usar `source` (o bash removeria as aspas do JSON
# das chaves Ed25519). Aceita o valor cru ou entre aspas simples/duplas.
read_env_var() {
  local file="$1/.env" name="$2" value
  [ -f "$file" ] || return 0
  value="$(grep -m1 "^${name}=" "$file" | cut -d= -f2- | tr -d '\r' || true)"
  value="${value#\'}"; value="${value%\'}"
  value="${value#\"}"; value="${value%\"}"
  printf '%s' "$value"
}

# Os composes leem <SERVICO>_INTERNAL_JWT_PRIVATE_KEY e INTERNAL_JWT_PUBLIC_KEYS, mas o .env de
# cada servico guarda INTERNAL_JWT_PRIVATE_KEY sem prefixo. Exporta as prefixadas a partir dos
# .env, sem sobrescrever o que ja estiver definido no shell. Sem isso os containers caem com
# "INTERNAL_JWT_PRIVATE_KEY Too small".
export_internal_keys() {
  local svc prefix value
  for svc in auth-service billing-service notification-service ai-service \
             core-finance-service admin-service; do
    prefix="$(echo "${svc}" | tr 'a-z-' 'A-Z_')_INTERNAL_JWT_PRIVATE_KEY"
    if [ -z "${!prefix:-}" ]; then
      value="$(read_env_var "$svc" INTERNAL_JWT_PRIVATE_KEY)"
      if [ -n "$value" ]; then export "$prefix=$value"; else echo "aviso: $prefix nao definida ($svc/.env sem chave)" >&2; fi
    fi
  done
  if [ -z "${INTERNAL_JWT_PUBLIC_KEYS:-}" ]; then
    value="$(read_env_var auth-service INTERNAL_JWT_PUBLIC_KEYS)"
    [ -n "$value" ] && export "INTERNAL_JWT_PUBLIC_KEYS=$value" || echo "aviso: INTERNAL_JWT_PUBLIC_KEYS nao definida" >&2
  fi
}

# LM Studio (fallback da IA) roda no Windows. Com Podman em WSL, `host.docker.internal` aponta para o gateway da
# rede do Podman DENTRO da VM (ex.: 10.89.4.1), nao para o Windows: o container recebe ECONNREFUSED e o fallback
# nunca funciona. O Windows e o gateway padrao da propria VM (ex.: 172.17.224.1; muda quando o WSL reinicia).
# Resolve esse IP e exporta LMSTUDIO_BASE_URL para o compose do ai-service, sem sobrescrever o que o usuario ja
# definiu no shell ou em ai-service/.env. So age com WSL + maquina Podman; em Linux/Docker nao faz nada.
export_lmstudio_base_url() {
  [ -z "${LMSTUDIO_BASE_URL:-}" ] || return 0
  [ -z "$(read_env_var ai-service LMSTUDIO_BASE_URL)" ] || return 0
  command -v wsl >/dev/null 2>&1 || return 0

  local machine="${PODMAN_MACHINE:-}"
  if [ -z "$machine" ]; then
    machine="$(podman machine list --format '{{.Name}} {{.Running}}' 2>/dev/null | awk '$2=="true"{print $1; exit}' | tr -d '*')"
  fi
  [ -n "$machine" ] || return 0

  local gateway
  gateway="$(podman machine ssh "$machine" "ip route | awk '/default/ {print \$3; exit}'" 2>/dev/null | tr -d '')"
  if [[ "$gateway" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    export LMSTUDIO_BASE_URL="http://${gateway}:1234/v1"
    echo "LM Studio: usando ${LMSTUDIO_BASE_URL} (Windows visto pela VM do Podman)"
  else
    echo "aviso: nao consegui descobrir o IP do Windows na VM do Podman; o fallback para o LM Studio pode falhar" >&2
  fi
}

# Depois de reiniciar a VM do Podman (Windows/WSL) o netavark pode deixar regras DNAT antigas,
# apontando para o IP de um container que nao existe mais (o IP e reaproveitado por outro).
# A porta publicada passa a responder 000 mesmo com o container saudavel. Remove so as regras
# cujo destino nao bate com o IP:porta atual do container que publica aquela porta.
# So age quando ha WSL + maquina Podman; em Linux/Docker nao faz nada. Ver docs/stack-runtime.md.
clean_stale_dnat() {
  command -v wsl >/dev/null 2>&1 || return 0
  local machine="${PODMAN_MACHINE:-}"
  if [ -z "$machine" ]; then
    machine="$(podman machine list --format '{{.Name}} {{.Running}}' 2>/dev/null | awk '$2=="true"{print $1; exit}' | tr -d '*')"
  fi
  [ -n "$machine" ] || return 0

  # esperado: "<porta-host> <ip>:<porta-container>", uma linha por porta publicada
  local expected="" name ips line hostport cport ip
  for name in $(podman ps --format '{{.Names}}'); do
    ips="$(podman inspect "$name" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}')"
    while read -r line; do
      cport="${line%%/*}"; hostport="${line##*:}"
      [ -n "$cport" ] && [ -n "$hostport" ] || continue
      for ip in $ips; do expected+="${hostport} ${ip}:${cport}"$'\n'; done
    done < <(podman port "$name" 2>/dev/null | tr -d '\r')
  done
  [ -n "$expected" ] || return 0

  local removed=0 rule dport dest
  while read -r rule; do
    dport="$(sed -n 's/.*--dport \([0-9]*\) .*/\1/p' <<<"$rule")"
    dest="$(sed -n 's/.*--to-destination \([0-9.]*:[0-9]*\).*/\1/p' <<<"$rule")"
    [ -n "$dport" ] && [ -n "$dest" ] || continue
    # So mexe em portas que algum container atual publica
    grep -q "^${dport} " <<<"$expected" || continue
    grep -qxF "${dport} ${dest}" <<<"$expected" && continue
    if wsl -d "$machine" -u root -- iptables -t nat -D ${rule#-A } >/dev/null 2>&1; then
      echo "  DNAT antigo removido: porta $dport -> $dest"
      removed=$((removed+1))
    fi
  done < <(wsl -d "$machine" -u root -- iptables -t nat -S 2>/dev/null | tr -d '\r' | grep -E '^-A NETAVARK-DN-.* -j DNAT ')
  [ "$removed" -eq 0 ] || echo "  $removed regra(s) DNAT antiga(s) removida(s)."
}

# Acesso de fora de casa via Tailscale (HTTPS), em paralelo ao acesso local.
# Detecta o dominio da tailnet (so existe com "Enable HTTPS" ligado no painel do Tailscale) e
# exporta o que os composes usam: CORS_ORIGIN passa a aceitar tambem a origem remota, e
# REMOTE_API_URL/REMOTE_SITE_URL alimentam o hub remoto. Sem Tailscale, sem HTTPS ou com
# REMOTE_ACCESS=off, nao faz nada e a stack sobe so local, como antes.
TS_BIN=""
REMOTE_HOST=""
detect_remote_access() {
  [ "${REMOTE_ACCESS:-auto}" != "off" ] || return 0
  TS_BIN="$(command -v tailscale 2>/dev/null || command -v tailscale.exe 2>/dev/null || true)"
  if [ -z "$TS_BIN" ] && [ -x "/c/Program Files/Tailscale/tailscale.exe" ]; then
    TS_BIN="/c/Program Files/Tailscale/tailscale.exe"
  fi
  [ -n "$TS_BIN" ] || return 0

  REMOTE_HOST="$("$TS_BIN" status --json 2>/dev/null | node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d)).on("end", () => {
      try { process.stdout.write((JSON.parse(s).CertDomains || [])[0] || ""); } catch {}
    });' 2>/dev/null | tr -d '\r' || true)"
  if [ -z "$REMOTE_HOST" ]; then
    echo "aviso: Tailscale sem HTTPS habilitado (ou desconectado); subindo so o acesso local" >&2
    return 0
  fi

  export REMOTE_API_URL="https://${REMOTE_HOST}:8443"
  export REMOTE_SITE_URL="https://${REMOTE_HOST}"
  export CORS_ORIGIN="${CORS_ORIGIN:-http://localhost:8080},https://${REMOTE_HOST}"
  echo "Acesso remoto: https://${REMOTE_HOST} (API em ${REMOTE_API_URL})"
}

# Publica o hub remoto (443) e o gateway da API (8443) na tailnet. Idempotente.
publish_remote_access() {
  [ -n "$REMOTE_HOST" ] || return 0
  echo "== Subindo finwise-hub-remoto =="
  podman compose -f finwise-hub/docker-compose.remote.yml up -d $(build_flag_for finwise-hub)
  echo "== Publicando na tailnet (tailscale serve) =="
  "$TS_BIN" serve --bg --https=443 http://127.0.0.1:8082 >/dev/null \
    || echo "aviso: falha ao publicar o hub remoto (443)" >&2
  "$TS_BIN" serve --bg --https=8443 http://127.0.0.1:9000 >/dev/null \
    || echo "aviso: falha ao publicar a API (8443)" >&2
}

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
  # Hub remoto e publicacao na tailnet (no-op quando nunca foram criados).
  if [ -f finwise-hub/docker-compose.remote.yml ]; then
    echo "== Derrubando acesso remoto =="
    REMOTE_API_URL=down podman compose -f finwise-hub/docker-compose.remote.yml down || true
    detect_remote_access
    if [ -n "$REMOTE_HOST" ]; then
      "$TS_BIN" serve --https=443 off >/dev/null 2>&1 || true
      "$TS_BIN" serve --https=8443 off >/dev/null 2>&1 || true
    fi
  fi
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

export_internal_keys
export_lmstudio_base_url
detect_remote_access

echo "== Subindo infra ($INFRA) =="
podman compose -f "$INFRA" up -d $BUILD

wait_healthy financas-postgres
wait_healthy financas-redis

for svc in "${SERVICES[@]}"; do
  echo "== Subindo $svc =="
  podman compose -f "$svc/docker-compose.yml" up -d $(build_flag_for "$svc")
done

echo "== Limpando regras DNAT antigas (se houver) =="
clean_stale_dnat

publish_remote_access

echo
echo "Stack no ar:"
echo "  Gateway API : http://localhost:9000"
echo "  Frontend    : http://localhost:8080"
[ -z "$REMOTE_HOST" ] || echo "  Remoto      : https://${REMOTE_HOST}  (so dispositivos da sua tailnet)"
echo "  Health checks por servico em docs/stack-runtime.md"
