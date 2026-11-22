#!/usr/bin/env bash
set -euo pipefail

# Delega ao runner da raiz: sobe o compose deste servico (portas proprias),
# le o .env.integration linha a linha, aplica o schema, roda o Jest e derruba a infra.
# Argumentos extras vao para o Jest. Para rodar varios servicos juntos:
# node scripts/test-integration-all.mjs (na raiz).
exec node "$(dirname "${BASH_SOURCE[0]}")/../../scripts/test-integration-all.mjs" --only notification-service -- "$@"
