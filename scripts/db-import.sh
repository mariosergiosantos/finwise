#!/usr/bin/env bash
# Restaura os dumps gerados por scripts/db-export.sh no Postgres desta maquina (financas-postgres).
#
# Uso:  ./scripts/db-import.sh <pasta-com-os-.dump>
#
# Pre-requisito: a infra esta de pe (podman compose -f docker/docker-compose.yml up -d), o que cria
# os bancos e roles vazios pelo init-multiple-dbs.sh. Por seguranca o script RECUSA restaurar em um
# banco que ja tem tabelas; para sobrescrever de proposito use FORCE=1.
# Depois de importar, rode ./scripts/deploy-local.sh: as migrations novas entram por cima.

set -euo pipefail

DUMP_DIR="${1:?uso: db-import.sh <pasta-com-os-.dump>}"
CONTAINER="${POSTGRES_CONTAINER:-financas-postgres}"
DBS=(auth_db billing_db core_db ai_db admin_db notification_db)

podman exec "$CONTAINER" pg_isready -U postgres >/dev/null \
  || { echo "erro: $CONTAINER nao esta respondendo (suba a infra antes)" >&2; exit 1; }

# Confere tudo antes de mexer em qualquer banco.
for db in "${DBS[@]}"; do
  [ -s "$DUMP_DIR/$db.dump" ] || { echo "erro: falta $DUMP_DIR/$db.dump" >&2; exit 1; }
  tables="$(podman exec "$CONTAINER" psql -U postgres -d "$db" -At \
    -c "select count(*) from information_schema.tables where table_schema='public'" | tr -d '\r')"
  if [ "${tables:-0}" != "0" ] && [ "${FORCE:-}" != "1" ]; then
    echo "erro: $db ja tem $tables tabela(s). Nada foi restaurado. Use FORCE=1 para sobrescrever." >&2
    exit 1
  fi
done

for db in "${DBS[@]}"; do
  printf -- '-- %s ... ' "$db"
  # --clean --if-exists deixa o restore idempotente; o stdin atravessa o `podman exec -i`.
  podman exec -i "$CONTAINER" pg_restore -U postgres -d "$db" --clean --if-exists --exit-on-error \
    < "$DUMP_DIR/$db.dump"
  echo "ok"
done

echo
echo "Importado. Proximo passo: ./scripts/deploy-local.sh --no-pull (aplica migrations e sobe a stack)."
