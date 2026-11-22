#!/usr/bin/env bash
# Dispara o deploy local (scripts/deploy-local.sh) em OUTRA maquina, por SSH pela tailnet.
# Roda na sua maquina de trabalho; o deploy em si acontece na maquina que hospeda a stack.
#
# Configuracao: variaveis de ambiente ou o arquivo ~/.finwise-deploy.env (fora do repo, sem segredos):
#   DEPLOY_HOST=aceraspire3            # nome MagicDNS ou IP 100.x da maquina que hospeda a stack
#   DEPLOY_USER=mario                  # usuario do Windows nela
#   DEPLOY_DIR=/c/Users/mario/projetos/financas   # caminho do repo, no formato do Git Bash
#   DEPLOY_BASH="C:/Program Files/Git/bin/bash.exe"  # opcional; padrao: bash (precisa estar no PATH do SSH)
#   DEPLOY_BRANCH=main                 # opcional
#
# Uso:  ./scripts/deploy-remoto.sh [--no-pull]
# Preparo da maquina (OpenSSH, chave, repo, .env): docs/mover-stack-outra-maquina.md.

set -euo pipefail

CONFIG="${DEPLOY_CONFIG:-$HOME/.finwise-deploy.env}"
if [ -f "$CONFIG" ]; then
  # Arquivo simples CHAVE=valor, mantido pelo proprio usuario (nao tem JSON nem segredo).
  # shellcheck disable=SC1090
  . "$CONFIG"
fi

: "${DEPLOY_HOST:?defina DEPLOY_HOST (ex.: aceraspire3) no ambiente ou em $CONFIG}"
: "${DEPLOY_USER:?defina DEPLOY_USER}"
: "${DEPLOY_DIR:?defina DEPLOY_DIR (caminho do repo na maquina remota, formato Git Bash)}"
DEPLOY_BASH="${DEPLOY_BASH:-bash}"
DEPLOY_BRANCH="${DEPLOY_BRANCH:-main}"

for arg in "$@"; do
  case "$arg" in
    --no-pull) EXTRA="--no-pull" ;;
    *) echo "Argumento desconhecido: $arg" >&2; exit 1 ;;
  esac
done
EXTRA="${EXTRA:-}"

echo "Deploy em ${DEPLOY_USER}@${DEPLOY_HOST}:${DEPLOY_DIR} (branch ${DEPLOY_BRANCH})"

# BatchMode: falha em vez de pedir senha (o acesso e por chave). -t aloca terminal para o log
# do podman/npm sair em tempo real.
ssh -t -o BatchMode=yes "${DEPLOY_USER}@${DEPLOY_HOST}" \
  "DEPLOY_BRANCH='${DEPLOY_BRANCH}' '${DEPLOY_BASH}' -lc \"cd '${DEPLOY_DIR}' && ./scripts/deploy-local.sh ${EXTRA}\""
