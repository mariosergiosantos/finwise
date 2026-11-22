#!/usr/bin/env bash
# Exporta os bancos da stack local (container financas-postgres) para uma pasta FORA do repo.
# Usado para levar os dados para outra maquina (scripts/db-import.sh). Somente leitura no banco.
#
# Uso:  ./scripts/db-export.sh [pasta-de-saida]     # padrao: ~/finwise-dump-AAAAMMDD-HHMMSS
#
# Para nao perder dados, rode no momento da virada: pare de usar a app aqui, exporte, importe na
# outra maquina e so entao derrube a stack desta. O dump tem dados financeiros pessoais: guarde em
# local seguro e apague depois. Redis nao e exportado (cache, filas e codigos temporarios): ao
# trocar de maquina as sessoes expiram e a pessoa entra de novo.

set -euo pipefail

CONTAINER="${POSTGRES_CONTAINER:-financas-postgres}"
DBS=(auth_db billing_db core_db ai_db admin_db notification_db)   # wealth_db e legado (servico removido)
OUT="${1:-$HOME/finwise-dump-$(date +%Y%m%d-%H%M%S)}"

podman exec "$CONTAINER" pg_isready -U postgres >/dev/null \
  || { echo "erro: $CONTAINER nao esta respondendo" >&2; exit 1; }

mkdir -p "$OUT"
for db in "${DBS[@]}"; do
  printf -- '-- %s ... ' "$db"
  # Formato custom (-Fc): comprimido e restauravel com pg_restore. Mantem donos e GRANTs
  # (ai_db pertence ao role "user"; billing_db da SELECT ao admin_role).
  podman exec "$CONTAINER" pg_dump -U postgres -Fc "$db" > "$OUT/$db.dump"
  echo "$(wc -c < "$OUT/$db.dump") bytes"
done

echo
echo "Exportado em: $OUT"
echo "Proximo passo: copie essa pasta para a outra maquina e rode ./scripts/db-import.sh <pasta>"
