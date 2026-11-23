#!/usr/bin/env bash
# Dispara o deploy local (scripts/deploy-local.sh) em OUTRA maquina, por SSH pela tailnet.
# Roda na sua maquina de trabalho; o deploy em si acontece na maquina que hospeda a stack.
#
# Configuracao: variaveis de ambiente ou o arquivo ~/.finwise-deploy.env (fora do repo, sem segredos):
#   DEPLOY_HOST=aceraspire3            # nome MagicDNS ou IP 100.x da maquina que hospeda a stack
#   DEPLOY_USER=mario                  # usuario do Windows nela
#   DEPLOY_DIR=/c/Users/mario/projetos/financas   # caminho do repo, no formato do Git Bash
#   DEPLOY_BASH="C:/Program Files/Git/bin/bash.exe"  # use o caminho completo: o `bash` do PATH pode ser o do WSL
#   DEPLOY_BRANCH=main                 # opcional
#   DEPLOY_KEY=~/.ssh/finwise_deploy   # opcional; chave privada que o servidor remoto autoriza (padrao acima)
#
# Uso:  ./scripts/deploy-remoto.sh [--no-pull] [--all]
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
DEPLOY_KEY="${DEPLOY_KEY:-$HOME/.ssh/finwise_deploy}"
[ -f "$DEPLOY_KEY" ] || { echo "erro: chave SSH nao encontrada em $DEPLOY_KEY (defina DEPLOY_KEY)" >&2; exit 1; }

EXTRA=""
for arg in "$@"; do
  case "$arg" in
    --no-pull|--all) EXTRA="${EXTRA:+$EXTRA }$arg" ;;   # repassados ao deploy-local.sh
    *) echo "Argumento desconhecido: $arg" >&2; exit 1 ;;
  esac
done

echo "Deploy em ${DEPLOY_USER}@${DEPLOY_HOST}:${DEPLOY_DIR} (branch ${DEPLOY_BRANCH})"

# O shell padrao do OpenSSH no Windows e o cmd.exe: nao entende `VAR=valor comando` nem aspas
# simples. Por isso o comando remoto usa aspas duplas no executavel e no -lc, e a variavel e a
# aspa simples ficam DENTRO do bash (que as entende). Em Windows com WSL, o `bash` do PATH e o do
# WSL, nao o Git Bash: use o caminho completo em DEPLOY_BASH.
# BatchMode: falha em vez de pedir senha (o acesso e por chave). SEM -t: o pseudo-terminal
# (ConPTY) do OpenSSH no Windows trava com muita saida e, quando a sessao cai, o Windows encerra o
# deploy junto (visto no primeiro deploy, que parou no meio do build). ServerAlive evita que
# etapas longas e silenciosas (npm ci, build de imagem) pareçam conexao morta.
ssh -o BatchMode=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=60 -o IdentitiesOnly=yes -i "${DEPLOY_KEY}" "${DEPLOY_USER}@${DEPLOY_HOST}" \
  "\"${DEPLOY_BASH}\" -lc \"cd '${DEPLOY_DIR}' && DEPLOY_BRANCH='${DEPLOY_BRANCH}' ./scripts/deploy-local.sh ${EXTRA}\""
