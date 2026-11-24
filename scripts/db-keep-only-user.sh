#!/usr/bin/env bash
# Apaga do banco LOCAL todos os usuarios (e os dados deles) EXCETO um, e limpa as chaves deles no Redis.
# Padrao: dry-run (conta o que sairia, nao grava nada). Os admins (admin_db) nao sao tocados.
#
# Uso:
#   ./scripts/db-keep-only-user.sh                  # dry-run: mostra quantas linhas saem, por tabela
#   FORCE=1 ./scripts/db-keep-only-user.sh --apply  # faz backup (db-export.sh) e apaga
#
# Variaveis:
#   KEEP_EMAIL          e-mail do usuario mantido (padrao: mariosergio952@hotmail.com.br)
#   POSTGRES_CONTAINER  padrao financas-postgres      REDIS_CONTAINER  padrao financas-redis
#   AUTH_CONTAINER      padrao auth-service (apaga os arquivos de exportacao LGPD, se estiver no ar)
#   SKIP_BACKUP=1       pula o backup antes do --apply (nao recomendado)
#
# Por que SQL direto e nao o purge LGPD: o purge oficial so pega usuario com deletedAt e prazo vencido,
# exige os servicos no ar com o JWT interno e o billing chama o gateway de pagamento. Aqui nada disso
# acontece: assinaturas em Stripe/Mercado Pago NAO sao canceladas (pensado para o banco local).
# Preservado: categorias de sistema, planos/features/promocoes, payment_events, admin_db e os streams.
# Cada banco roda numa transacao; o auth_db vai por ultimo, entao se algo falhar no meio basta rodar
# de novo (todos os DELETEs sao idempotentes). O dump de db-export.sh restaura tudo (db-import.sh).

set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash nao pode reescrever caminhos passados ao container

KEEP_EMAIL="${KEEP_EMAIL:-mariosergio952@hotmail.com.br}"
PG="${POSTGRES_CONTAINER:-financas-postgres}"
RD="${REDIS_CONTAINER:-financas-redis}"
AUTH_CT="${AUTH_CONTAINER:-auth-service}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

APPLY=0
case "${1:-}" in
  "") ;;
  --apply) APPLY=1 ;;
  -h|--help) sed -n '2,20p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
  *) echo "erro: argumento desconhecido '$1' (use --apply ou --help)" >&2; exit 2 ;;
esac
if [ "$APPLY" = 1 ] && [ "${FORCE:-}" != "1" ]; then
  echo "erro: --apply apaga dados. Rode com FORCE=1 para confirmar." >&2
  exit 1
fi

KEEP_ID=""
KEEP_PHONE=""

# psql no banco $1, lendo o SQL do stdin. As variaveis :'keep', :'keep_email' e :'keep_phone'
# ficam disponiveis no SQL. Argumentos extras (ex. -v em=...) vao depois do banco.
psql_db() {
  local db="$1"; shift
  podman exec -i "$PG" psql -U postgres -d "$db" -At -v ON_ERROR_STOP=1 \
    -v keep="$KEEP_ID" -v keep_email="$KEEP_EMAIL" -v keep_phone="$KEEP_PHONE" "$@" | tr -d '\r'
}

# Tabelas a limpar por banco, na ordem do purge de cada servico: "tabela|condicao".
DELETES_core_db=(
  "transfer_suggestions|user_id <> :'keep'"
  "goal_contributions|user_id <> :'keep'"
  "goals|user_id <> :'keep'"
  "budgets|user_id <> :'keep'"
  "transactions|user_id <> :'keep'"
  "credit_card_bills|user_id <> :'keep'"
  "recurring_transactions|user_id <> :'keep'"
  "categorization_rules|user_id <> :'keep'"
  "user_category_visibility|user_id <> :'keep'"
  "imported_files|user_id <> :'keep'"
  "investment_movements|user_id <> :'keep'"
  "investments|user_id <> :'keep'"
  "financings|user_id <> :'keep'"
  "open_finance_webhook_events|item_id in (select item_id from open_finance_connections where user_id <> :'keep')"
  "accounts|user_id <> :'keep'"
  "open_finance_connections|user_id <> :'keep'"
  "institutions|user_id <> :'keep'"
  "categories|user_id is not null and user_id <> :'keep'"
  "user_income_plans|user_id <> :'keep'"
)
DELETES_billing_db=(
  "coupon_redemptions|user_id <> :'keep'"
  "checkout_sessions|user_id <> :'keep'"
  "invoices|user_id <> :'keep'"
  "family_members|user_id <> :'keep'"
  "family_groups|owner_id <> :'keep'"
  "user_subscriptions|user_id <> :'keep'"
  "coupons|restricted_to_user_id is not null and restricted_to_user_id <> :'keep'"
)
DELETES_ai_db=(
  "ai_insights|user_id <> :'keep'"
  "financial_insights|user_id <> :'keep'"
  "chat_messages|user_id <> :'keep'"
  "chat_conversations|user_id <> :'keep'"
  "transaction_cache|user_id is not null and user_id <> :'keep'"
  "company_intelligence|user_id is not null and user_id <> :'keep'"
)
# recipient e e-mail ou telefone; sem telefone, compara so com o e-mail (NOT IN com NULL apagaria tudo ou nada).
DELETES_notification_db=(
  "notifications|lower(recipient) <> lower(:'keep_email') and lower(recipient) <> lower(coalesce(nullif(:'keep_phone',''), :'keep_email'))"
)
DELETES_auth_db=(   # profiles, refresh_tokens, consentimentos e exportacoes saem por cascade
  "users|id <> :'keep'"
)
DB_ORDER=(core_db billing_db ai_db notification_db auth_db)

# Monta o SQL de um banco. $1=banco, $2=COMMIT|ROLLBACK.
build_sql() {
  local db="$1" end="$2" entry
  local -n entries="DELETES_$db"
  echo "begin;"
  for entry in "${entries[@]}"; do
    echo "\\echo $db.${entry%%|*}"
    echo "delete from ${entry%%|*} where ${entry#*|};"
  done
  echo "$end;"
}

# "banco.tabela: N" para cada DELETE. Os outros retornos do psql (BEGIN, COMMIT...) sao descartados.
run_deletes() {
  local db="$1" end="$2"
  build_sql "$db" "$end" | psql_db "$db" \
    | awk '/^[a-z_]+\.[a-z_]+$/ {name=$0} /^DELETE / {printf "  %s: %s\n", name, $2}'
}

# Contagens do usuario mantido e dos dados globais; antes e depois precisam ser iguais.
snapshot() {
  psql_db core_db <<'SQL'
select 'core.transactions', count(*) from transactions where user_id = :'keep'
union all select 'core.accounts', count(*) from accounts where user_id = :'keep'
union all select 'core.goals', count(*) from goals where user_id = :'keep'
union all select 'core.budgets', count(*) from budgets where user_id = :'keep'
union all select 'core.investments', count(*) from investments where user_id = :'keep'
union all select 'core.institutions', count(*) from institutions where user_id = :'keep'
union all select 'core.categories (do usuario)', count(*) from categories where user_id = :'keep'
union all select 'core.categories (sistema)', count(*) from categories where user_id is null;
SQL
  psql_db billing_db <<'SQL'
select 'billing.user_subscriptions', count(*) from user_subscriptions where user_id = :'keep'
union all select 'billing.family_groups', count(*) from family_groups where owner_id = :'keep'
union all select 'billing.plans', count(*) from plans;
SQL
  psql_db ai_db <<'SQL'
select 'ai.ai_insights', count(*) from ai_insights where user_id = :'keep'
union all select 'ai.financial_insights', count(*) from financial_insights where user_id = :'keep'
union all select 'ai.chat_messages', count(*) from chat_messages where user_id = :'keep';
SQL
  psql_db notification_db <<'SQL'
select 'notification.notifications', count(*) from notifications where lower(recipient) = lower(:'keep_email');
SQL
  psql_db auth_db <<'SQL'
select 'auth.users', count(*) from users
union all select 'auth.users (usuario mantido)', count(*) from users where id = :'keep'
union all select 'auth.profiles', count(*) from profiles where user_id = :'keep';
SQL
}

# ---------- checagens ----------
for ct in "$PG" "$RD"; do
  podman exec "$ct" true >/dev/null 2>&1 || { echo "erro: container $ct nao esta no ar" >&2; exit 1; }
done
podman exec "$PG" pg_isready -U postgres >/dev/null \
  || { echo "erro: $PG nao esta respondendo" >&2; exit 1; }

found="$(psql_db auth_db -v em="$KEEP_EMAIL" <<'SQL'
select id || '|' || coalesce(deleted_at::text, '') from users where lower(email) = lower(:'em');
SQL
)"
[ -n "$found" ] || { echo "erro: usuario $KEEP_EMAIL nao existe em auth_db. Nada foi alterado." >&2; exit 1; }
[ "$(printf '%s\n' "$found" | wc -l)" = 1 ] || { echo "erro: e-mail ambiguo em auth_db" >&2; exit 1; }
KEEP_ID="${found%%|*}"
[ -z "${found#*|}" ] || { echo "erro: $KEEP_EMAIL esta marcado como excluido (deleted_at). Nada foi alterado." >&2; exit 1; }
KEEP_PHONE="$(psql_db auth_db <<'SQL'
select coalesce(phone_number, '') from notification_preferences where user_id = :'keep';
SQL
)"

mapfile -t REMOVED < <(psql_db auth_db <<'SQL'
select id || '|' || lower(email) from users where id <> :'keep';
SQL
)
mapfile -t EXPORT_FILES < <(psql_db auth_db <<'SQL'
select file_path from data_export_requests where user_id <> :'keep' and file_path is not null;
SQL
)

echo "Usuario mantido: $KEEP_EMAIL ($KEEP_ID)"
echo "Usuarios a remover em auth_db: ${#REMOVED[@]}"
[ "$APPLY" = 1 ] && echo "Modo: APPLY (grava)" || echo "Modo: dry-run (nada e gravado; use --apply para apagar)"

echo
echo "-- Familia (billing_db)"
psql_db billing_db <<'SQL'
select 'membros de outros usuarios no grupo dele (saem): ' || count(*) from family_members
  where user_id <> :'keep' and family_group_id in (select id from family_groups where owner_id = :'keep')
union all select 'ele e membro de grupo de outro dono (perde o plano herdado): ' || count(*) from family_members
  where user_id = :'keep' and family_group_id not in (select id from family_groups where owner_id = :'keep');
SQL

SNAP_BEFORE="$(snapshot)"

# ---------- backup ----------
if [ "$APPLY" = 1 ] && [ "${SKIP_BACKUP:-}" != "1" ]; then
  BACKUP_DIR="$HOME/finwise-antes-da-limpeza-$(date +%Y%m%d-%H%M%S)"
  echo
  echo "-- Backup em $BACKUP_DIR"
  "$ROOT/scripts/db-export.sh" "$BACKUP_DIR" || { echo "erro: backup falhou, nada foi apagado" >&2; exit 1; }
fi

# ---------- postgres ----------
END="ROLLBACK"; [ "$APPLY" = 1 ] && END="COMMIT"
for db in "${DB_ORDER[@]}"; do
  echo
  echo "-- $db ($([ "$APPLY" = 1 ] && echo apagadas || echo "sairiam"))"
  run_deletes "$db" "$END"
done

# ---------- redis ----------
echo
echo "-- redis"
VALUES_FILE="$(mktemp)"; KEYS_FILE="$(mktemp)"; DEL_FILE="$(mktemp)"
trap 'rm -f "$VALUES_FILE" "$KEYS_FILE" "$DEL_FILE"' EXIT
for r in "${REMOVED[@]+"${REMOVED[@]}"}"; do printf '%s\n%s\n' "${r%%|*}" "${r#*|}"; done > "$VALUES_FILE"
if [ -s "$VALUES_FILE" ]; then
  podman exec "$RD" redis-cli --scan | tr -d '\r' > "$KEYS_FILE"
  # Chaves de admin e as do usuario mantido nunca entram, mesmo que o texto case por acaso.
  grep -F -f "$VALUES_FILE" "$KEYS_FILE" \
    | grep -v '^admin' | grep -vF -e "$KEEP_ID" -e "$(echo "$KEEP_EMAIL" | tr 'A-Z' 'a-z')" > "$DEL_FILE" || true
fi
echo "  chaves de usuarios removidos: $(wc -l < "$DEL_FILE" | tr -d ' ')"
if [ "$APPLY" = 1 ] && [ -s "$DEL_FILE" ]; then
  xargs -d '\n' -n 200 podman exec "$RD" redis-cli DEL < "$DEL_FILE" >/dev/null
  echo "  apagadas"
fi

# ---------- arquivos de exportacao LGPD ----------
echo
echo "-- arquivos de exportacao LGPD: ${#EXPORT_FILES[@]}"
if [ "$APPLY" = 1 ] && [ "${#EXPORT_FILES[@]}" -gt 0 ]; then
  if podman exec "$AUTH_CT" true >/dev/null 2>&1; then
    for f in "${EXPORT_FILES[@]}"; do podman exec "$AUTH_CT" rm -f -- "$f"; done
    echo "  apagados em $AUTH_CT"
  else
    echo "  aviso: $AUTH_CT fora do ar, arquivos nao apagados (caminhos acima em data_export_requests ja sairam do banco)"
  fi
fi

# ---------- conferencia ----------
echo
echo "-- usuario mantido e dados globais: antes x depois"
SNAP_AFTER="$(snapshot)"
if [ "$APPLY" = 1 ]; then
  # auth.users e o unico valor que muda de proposito (so sobra o mantido).
  strip() { grep -v '^auth.users|'; }
  if [ "$(printf '%s\n' "$SNAP_BEFORE" | strip)" = "$(printf '%s\n' "$SNAP_AFTER" | strip)" ] \
     && printf '%s\n' "$SNAP_AFTER" | grep -qx 'auth.users|1'; then
    printf '%s\n' "$SNAP_AFTER" | sed 's/|/: /; s/^/  /'
    echo "OK: nada do usuario mantido nem dos dados globais mudou; auth.users = 1."
  else
    echo "DIVERGENCIA. Antes:"; printf '%s\n' "$SNAP_BEFORE" | sed 's/^/  /'
    echo "Depois:"; printf '%s\n' "$SNAP_AFTER" | sed 's/^/  /'
    echo "Restaure com: FORCE=1 ./scripts/db-import.sh ${BACKUP_DIR:-<pasta do backup>}" >&2
    exit 1
  fi
else
  printf '%s\n' "$SNAP_AFTER" | sed 's/|/: /; s/^/  /'
  echo "(dry-run) rollback feito, nada foi gravado."
fi
