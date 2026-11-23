#!/usr/bin/env bash
# Deploy "BUILD AQUI, RUN LA": constroi as imagens nesta maquina (rapida), envia para a maquina que
# hospeda a stack (mais lenta) so as que mudaram, e dispara la o deploy sem build.
# Roda na maquina de trabalho. Nao faz parte do CI/CD.
#
#   aqui                                             la
#   1. confere: arvore limpa e HEAD == origin/main
#   2. podman compose build (com cache)
#   3. compara o ID de cada imagem com o de la
#   4. podman save | gzip | ssh | gunzip | podman load  -->  imagens carregadas
#   5. ssh: deploy-local.sh --no-build                  -->  git pull, migrations, up --no-build
#
# Configuracao: variaveis de ambiente ou o arquivo ~/.finwise-deploy.env (fora do repo, sem segredos):
#   DEPLOY_HOST=aceraspire3            # nome MagicDNS ou IP 100.x da maquina que hospeda a stack
#   DEPLOY_USER="stefany santos"       # usuario do Windows nela (aspas se tiver espaco)
#   DEPLOY_DIR=/c/Users/Public/projetos/finwise   # caminho do repo la, no formato do Git Bash
#   DEPLOY_BASH="C:/Program Files/Git/bin/bash.exe"  # caminho completo: o `bash` do PATH pode ser o do WSL
#   DEPLOY_BRANCH=main                 # opcional; branch implantada
#   DEPLOY_KEY=~/.ssh/finwise_deploy   # opcional; chave privada autorizada la
#   DEPLOY_PUBLIC_HOST=<host>.<tailnet>.ts.net   # opcional; se vazio, descobre pelo Tailscale de la
#
# Uso:
#   ./scripts/deploy-remoto.sh                 # build aqui + envio + deploy la
#   ./scripts/deploy-remoto.sh --dry-run       # constroi e mostra o que seria enviado; nao envia nem implanta
#   ./scripts/deploy-remoto.sh --force-send    # envia todas as imagens, mesmo as iguais
#   ./scripts/deploy-remoto.sh --remote-build [--all]   # modo antigo: constroi LA (lento); --all reconstroi tudo
# Preparo da maquina (OpenSSH, chave, repo, .env): docs/mover-stack-outra-maquina.md.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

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
DEPLOY_PUBLIC_HOST="${DEPLOY_PUBLIC_HOST:-}"
[ -f "$DEPLOY_KEY" ] || { echo "erro: chave SSH nao encontrada em $DEPLOY_KEY (defina DEPLOY_KEY)" >&2; exit 1; }

DRY_RUN=""; FORCE_SEND=""; REMOTE_BUILD=""; EXTRA=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --force-send) FORCE_SEND=1 ;;
    --remote-build) REMOTE_BUILD=1 ;;
    --all) EXTRA="${EXTRA:+$EXTRA }--all" ;;
    *) echo "Argumento desconhecido: $arg" >&2; exit 1 ;;
  esac
done
if [ -n "$EXTRA" ] && [ -z "$REMOTE_BUILD" ]; then
  echo "erro: --all so vale com --remote-build (aqui o build ja usa cache e envia o que mudou)" >&2; exit 1
fi

# Servicos com imagem propria. Cada compose esta em <servico>/ e o compose-project e o nome da
# pasta e cada compose fixa a imagem em localhost/finwise/<servico>:latest (ex.: localhost/finwise/auth-service).
SERVICES=(auth-service billing-service notification-service ai-service core-finance-service admin-service finwise-hub admin-hub)

# O shell padrao do OpenSSH no Windows e o cmd.exe: nao entende `VAR=valor comando` nem aspas
# simples. Por isso o comando remoto usa aspas duplas no executavel e no -lc; variaveis e aspas
# simples ficam DENTRO do bash (que as entende). Quem chama rsh() NAO pode usar aspas duplas.
# SEM -t: o pseudo-terminal (ConPTY) do OpenSSH no Windows trava com muita saida e, quando a
# sessao cai, o Windows encerra o que estava rodando. ServerAlive evita que etapas longas e
# silenciosas pareçam conexao morta.
SSH_OPTS=(-o BatchMode=yes -o IdentitiesOnly=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=60 -i "$DEPLOY_KEY")
rsh() { ssh "${SSH_OPTS[@]}" "${DEPLOY_USER}@${DEPLOY_HOST}" "\"${DEPLOY_BASH}\" -lc \"$1\""; }
# Remove o aviso de "post-quantum" do OpenSSH e os CR do Windows da saida.
clean() { grep -a -v -iE 'post-quantum|store now|server may need|openssh.com/pq' | tr -d '\r\000'; }

TARGET="${DEPLOY_USER}@${DEPLOY_HOST}:${DEPLOY_DIR}"

# --- modo antigo: build la -----------------------------------------------------------------
if [ -n "$REMOTE_BUILD" ]; then
  echo "Deploy (build LA) em ${TARGET} (branch ${DEPLOY_BRANCH})"
  rsh "cd '${DEPLOY_DIR}' && DEPLOY_BRANCH='${DEPLOY_BRANCH}' ./scripts/deploy-local.sh ${EXTRA}"
  exit 0
fi

# --- 1. precondicoes ------------------------------------------------------------------------
echo "== 1/5 Conferindo o commit =="
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "erro: ha alteracoes nao commitadas; o que for construido nao corresponderia a nenhum commit." >&2
  git status --short --untracked-files=no >&2
  exit 1
fi
git fetch -q origin "$DEPLOY_BRANCH"
COMMIT="$(git rev-parse HEAD)"
if [ "$COMMIT" != "$(git rev-parse "origin/${DEPLOY_BRANCH}")" ]; then
  echo "erro: o HEAD (${COMMIT:0:7}) nao e o origin/${DEPLOY_BRANCH} ($(git rev-parse --short "origin/${DEPLOY_BRANCH}"))." >&2
  echo "      A maquina de destino so enxerga o que esta no GitHub: faca checkout da ${DEPLOY_BRANCH} atualizada" >&2
  echo "      ou publique o commit (git push) antes de implantar." >&2
  exit 1
fi
echo "  commit: ${COMMIT:0:7} - $(git log -1 --format=%s)"

# Dominio publico (Tailscale) da maquina de destino: vai cravado no hub remoto, que e construido aqui.
PUBLIC_HOST="$DEPLOY_PUBLIC_HOST"
if [ -z "$PUBLIC_HOST" ]; then
  PUBLIC_HOST="$(rsh 'tailscale status --json' 2>/dev/null | clean | node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d)).on("end", () => {
      try { process.stdout.write((JSON.parse(s).CertDomains || [])[0] || ""); } catch {}
    });' 2>/dev/null || true)"
fi
if [ -n "$PUBLIC_HOST" ]; then
  export REMOTE_API_URL="https://${PUBLIC_HOST}:8443" REMOTE_SITE_URL="https://${PUBLIC_HOST}"
  echo "  acesso remoto do destino: https://${PUBLIC_HOST}"
else
  echo "  aviso: destino sem dominio HTTPS do Tailscale; o hub remoto nao sera construido" >&2
fi

# --- 2. build aqui --------------------------------------------------------------------------
echo "== 2/5 Construindo as imagens aqui =="
IMAGES=()
for svc in "${SERVICES[@]}"; do
  echo "-- $svc"
  podman compose -f "$svc/docker-compose.yml" build 2>&1 | tail -3
  IMAGES+=("${svc}")
done
if [ -n "$PUBLIC_HOST" ]; then
  echo "-- finwise-hub-remoto"
  podman compose -f finwise-hub/docker-compose.remote.yml build 2>&1 | tail -3
  IMAGES+=("finwise-hub-remoto")
fi

# Nome da imagem, o mesmo que cada compose fixa em `image:` (aqui e no destino). Como o nome e
# explicito, o `compose build` grava sempre com ele, sem variar o prefixo (docker.io/library ou localhost).
full() { echo "localhost/finwise/$1:latest"; }
canonicalize() {
  podman image inspect "$(full "$1")" >/dev/null 2>&1 || { echo "erro: nao achei a imagem $(full "$1") aqui depois do build" >&2; return 1; }
}

# --- 3. comparar IDs ------------------------------------------------------------------------
echo "== 3/5 Comparando com o destino =="
REMOTE_IDS="$(rsh 'for n in '"${IMAGES[*]}"'; do echo $n $(podman image inspect localhost/finwise/$n:latest --format {{.Id}} 2>/dev/null); done' | clean)"
SEND=()
for n in "${IMAGES[@]}"; do
  canonicalize "$n" || exit 1
  local_id="$(podman image inspect "$(full "$n")" --format '{{.Id}}')"
  remote_id="$(awk -v n="$n" '$1==n {print $2}' <<<"$REMOTE_IDS")"
  if [ -n "$FORCE_SEND" ] || [ "$local_id" != "$remote_id" ]; then
    printf '  enviar   %-44s %s\n' "$n" "${local_id:0:12}"
    SEND+=("$(full "$n")")
  else
    printf '  igual    %-44s %s\n' "$n" "${local_id:0:12}"
  fi
done

if [ -n "$DRY_RUN" ]; then
  echo; echo "--dry-run: ${#SEND[@]} imagem(ns) seria(m) enviada(s) para ${TARGET}. Nada foi enviado nem implantado."
  exit 0
fi

# --- 4. enviar ------------------------------------------------------------------------------
if [ "${#SEND[@]}" -gt 0 ]; then
  echo "== 4/5 Enviando ${#SEND[@]} imagem(ns) =="
  # Um arquivo so: --multi-image-archive deduplica as camadas compartilhadas (o Node base).
  podman save --multi-image-archive "${SEND[@]}" \
    | gzip -1 \
    | ssh "${SSH_OPTS[@]}" "${DEPLOY_USER}@${DEPLOY_HOST}" "\"${DEPLOY_BASH}\" -lc \"gzip -d | podman load\"" 2>&1 \
    | clean | grep -a -E 'Loaded|rror' || true
  # Confere que chegou igual (o ID e preservado no envio).
  REMOTE_IDS="$(rsh 'for n in '"${IMAGES[*]}"'; do echo $n $(podman image inspect localhost/finwise/$n:latest --format {{.Id}} 2>/dev/null); done' | clean)"
  for n in "${IMAGES[@]}"; do
    local_id="$(podman image inspect "$(full "$n")" --format '{{.Id}}')"
    remote_id="$(awk -v n="$n" '$1==n {print $2}' <<<"$REMOTE_IDS")"
    [ "$local_id" = "$remote_id" ] || { echo "erro: $n chegou diferente em ${DEPLOY_HOST} (${remote_id:0:12} != ${local_id:0:12})" >&2; exit 1; }
  done
  echo "  todas as imagens conferem com o destino"
else
  echo "== 4/5 Nada a enviar: o destino ja tem todas as imagens =="
fi

# --- 5. implantar la ------------------------------------------------------------------------
echo "== 5/5 Implantando em ${TARGET} (sem build) =="
# O deploy-local.sh que roda la e o do PROPRIO clone do destino, e ele so se atualiza (git pull)
# depois de interpretar os argumentos. Se o script la for mais velho que este (ex.: ainda sem
# --no-build), ele recusaria os argumentos antes de se atualizar. Por isso o destino e levado ao
# commit construido aqui ANTES de rodar o script, e o proprio deploy-local.sh recusa continuar se
# ficar em outro commit (DEPLOY_EXPECT_COMMIT). Recusa alteracao local para nao perder trabalho.
rsh "cd '${DEPLOY_DIR}' && [ -z \$(git status --porcelain --untracked-files=no | head -1) ] && git fetch -q origin '${DEPLOY_BRANCH}' && git checkout -q '${DEPLOY_BRANCH}' && git merge -q --ff-only 'origin/${DEPLOY_BRANCH}' && echo \"codigo no destino: \$(git rev-parse --short HEAD)\"" \
  || { echo "erro: nao consegui atualizar o codigo em ${TARGET} (alteracao local ou historico divergente)" >&2; exit 1; }
rsh "cd '${DEPLOY_DIR}' && DEPLOY_BRANCH='${DEPLOY_BRANCH}' DEPLOY_EXPECT_COMMIT='${COMMIT}' ./scripts/deploy-local.sh --no-build"
echo
echo "Concluido: ${COMMIT:0:7} em ${DEPLOY_HOST}"
