#!/usr/bin/env bash
# ════════════════════════════════════════════════════════════════════════════
# Smoke test pós-deploy.
#
# O healthcheck do compose responde "o processo subiu". Isso não é a mesma
# coisa que "o sistema funciona": um serviço sobe feliz com DATABASE_URL
# errada, com a migration pela metade ou com a rota do gateway apontando para
# lugar nenhum. Este script atravessa o gateway, como um cliente real faria.
#
# Deliberadamente raso e sem estado: não cria usuário, não escreve no banco.
# Verifica que cada serviço está de pé e roteado. Um teste que sujasse o banco
# de produção a cada deploy seria pior que o problema que resolve.
#
# Sai com 0 se tudo passar; 1 na primeira falha — e é isso que dispara o
# rollback em deploy-remote.sh.
# ════════════════════════════════════════════════════════════════════════════
set -uo pipefail

GATEWAY_URL="${GATEWAY_URL:-http://127.0.0.1}"
TIMEOUT="${SMOKE_TIMEOUT:-10}"
RETRIES="${SMOKE_RETRIES:-5}"
FAILURES=0

log()  { printf '[smoke] %s\n' "$*"; }
fail() { printf '[smoke] FALHOU: %s\n' "$*" >&2; FAILURES=$((FAILURES + 1)); }

# Aceita qualquer código esperado da lista: o /health do gateway devolve 200,
# mas uma rota protegida devolver 401 também é sinal de saúde — significa que
# o serviço está no ar e a autenticação funciona. Um 502 aí seria a falha real.
#
# O 4º argumento opcional é o Host enviado: o gateway escolhe o site por ele
# (admin.* vai para o portal admin; qualquer outro, para o app).
check() {
  local description="$1" path="$2" expected="$3" host="${4:-}"
  local url="${GATEWAY_URL}${path}"
  local status
  local host_args=()
  [ -n "$host" ] && host_args=(-H "Host: ${host}")

  for attempt in $(seq 1 "$RETRIES"); do
    # Na falha de conexão o próprio -w já escreve 000; um `|| echo 000` extra
    # duplicaria o código e tornaria a mensagem de erro confusa.
    status=$(curl -s -o /dev/null -w '%{http_code}' ${host_args[@]+"${host_args[@]}"} \
               --max-time "$TIMEOUT" "$url" 2>/dev/null) || true
    status="${status:-000}"

    if [[ " $expected " == *" $status "* ]]; then
      log "ok   ${description} (${status})"
      return 0
    fi

    # 000 = sem resposta; o serviço pode ainda estar aquecendo.
    if [ "$attempt" -lt "$RETRIES" ]; then
      sleep 3
    fi
  done

  fail "${description} — ${url} devolveu ${status}, esperado um de: ${expected}"
  return 1
}

log "alvo: ${GATEWAY_URL}"

# ── Gateway ─────────────────────────────────────────────────────────────────
check 'gateway responde' '/health' '200'

# ── Serviços atrás do gateway ───────────────────────────────────────────────
# 401/403 são respostas legítimas: provam que a rota chegou ao serviço e que a
# checagem de credencial rodou. 502/504 significam upstream fora do ar. No app,
# a API vive sob /api (veja docker/nginx/nginx.prod.conf).
check 'auth-service roteado'     '/api/me/consents'    '200 401 403'
check 'billing-service roteado'  '/api/plans'          '200 401 403'
check 'core-finance roteado'     '/api/transactions'   '200 401 403'
check 'wealth-service roteado'   '/api/investments'    '200 401 403'
check 'ai-service roteado'       '/api/ai-insights'    '200 401 403'
check '/internal bloqueado'      '/api/internal/users' '404'

# ── Frontends ───────────────────────────────────────────────────────────────
check 'finwise-hub servindo'  '/'             '200 304'
# Rota do SPA com o mesmo nome de um prefixo da API: tem que vir a página.
check 'finwise-hub deep link' '/transactions' '200 304'

# ── Portal admin ────────────────────────────────────────────────────────────
check 'admin-hub servindo'    '/'                        '200 304'     'admin.smoke'
check 'admin-service roteado' '/admin/dashboard/metrics' '200 401 403' 'admin.smoke'

# ── Veredito ────────────────────────────────────────────────────────────────
if [ "$FAILURES" -gt 0 ]; then
  log "${FAILURES} verificacao(oes) falharam."
  exit 1
fi

log 'todas as verificacoes passaram.'
exit 0
