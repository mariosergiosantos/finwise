# Rodar a stack em outra máquina Windows e fazer deploy de longe

Este guia tira a stack desta máquina e a coloca em outra máquina Windows (Podman no WSL, como aqui),
com o deploy disparado por SSH pela tailnet. **É um processo local: não passa pelo CI/CD** (`cd.yml`
continua intocado). Visão geral:

```
máquina de trabalho ──ssh (Tailscale)──► máquina da stack (HOST)
   scripts/deploy-remoto.sh                 scripts/deploy-local.sh --no-build
   build das imagens + envio                  └─ git pull → migrations → up --no-build
```

Convenção abaixo: **HOST** = a máquina que passa a hospedar a stack; **TRABALHO** = esta máquina.

## 1. Preparar o HOST (uma vez)

1. **Tailscale** instalado e logado na mesma conta, com *Enable HTTPS Certificates* já ligado na
   tailnet (painel > DNS). O acesso de fora de casa funciona sozinho: o `start-stack.sh` detecta o
   domínio do HOST (`<host>.<tailnet>.ts.net`) e publica o hub remoto; não há nada a configurar.
2. **WSL + Podman** com uma máquina Podman criada e iniciada (`podman machine init` / `start`).
   Veja os tropeços conhecidos em "Podman no Windows (WSL)" de `docs/stack-runtime.md`.
   O `podman compose` precisa de um **provedor de compose**: `winget install Docker.DockerCompose`
   (só o cliente, sem Docker Engine nem Desktop; quem roda os containers segue sendo o Podman).
3. **Git for Windows** (traz o Git Bash, que roda os `.sh`), **Node** (basta uma versão recente: aqui
   ele só roda o CLI do Prisma nas migrations) e o **Tailscale CLI** no PATH. O `bash` do PATH do
   Windows costuma ser o do WSL: use sempre o Git Bash por caminho completo (`DEPLOY_BASH`).
4. **Clonar o repositório** com uma **deploy key somente leitura** (o `git fetch` roda por SSH e o
   helper de credenciais do HTTPS não funciona sem sessão interativa):
   ```bash
   ssh-keygen -t ed25519 -N "" -f ~/.ssh/finwise_github_deploy         # no HOST
   # cadastre a chave pública em GitHub > repo > Settings > Deploy keys, SEM "Allow write access"
   git clone git@github.com:<owner>/<repo>.git <pasta>
   ```
   Em `~/.ssh/config` do HOST: `Host github.com` com `IdentityFile ~/.ssh/finwise_github_deploy` e
   `IdentitiesOnly yes`. Grave as chaves de host do GitHub (`gh api meta --jq ".ssh_keys[]"`) no
   `known_hosts` em vez de aceitar na primeira conexão.
5. **Copiar os `.env`** (estão no `.gitignore` e têm segredos e as chaves internas Ed25519): os 9
   arquivos `*/.env` da máquina de TRABALHO para as mesmas pastas no HOST. Copie por canal seguro
   (pendrive, `scp` pela tailnet); nunca por commit nem chat. `admin-hub` e `e2e` são opcionais.
   Os `.env` apontam para `localhost:5432` e `localhost:6379`, o que também vale no HOST.

## 2. Habilitar SSH no HOST (uma vez)

Em um PowerShell **como administrador** no HOST:

```powershell
Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0
Set-Service sshd -StartupType Automatic; Start-Service sshd
# Aceita conexões só da tailnet (100.64.0.0/10), não da rede local inteira:
Set-NetFirewallRule -Name OpenSSH-Server-In-TCP -RemoteAddress 100.64.0.0/10
```

Chave de acesso. Na TRABALHO: `ssh-keygen -t ed25519 -f ~/.ssh/finwise_deploy` e envie a **pública**:

- usuário comum: acrescente a linha em `C:\Users\<usuario>\.ssh\authorized_keys` do HOST;
- usuário administrador: use `C:\ProgramData\ssh\administrators_authorized_keys` e ajuste a permissão
  (`icacls C:\ProgramData\ssh\administrators_authorized_keys /inheritance:r /grant "*S-1-5-32-544:F" /grant "*S-1-5-18:F"`).
  Use os SIDs, não os nomes: num Windows em português o grupo é "Administradores" e
  `"Administrators:F"` falha, deixando o arquivo sem permissão e o `sshd` recusando a chave.
  Para saber se o usuário é administrador em qualquer idioma:
  `net localgroup (Get-LocalGroup -SID S-1-5-32-544).Name`. Grave a chave com `-Encoding ascii`.

Teste: `ssh -i ~/.ssh/finwise_deploy <usuario>@<host> echo ok`.

## 3. Mover os dados (na hora da virada)

Os dados moram no volume Podman `postgres_data` da TRABALHO. Para não perder nada, faça nesta ordem
e **sem usar a app no meio**:

```bash
# TRABALHO
./scripts/db-export.sh ~/finwise-dump          # gera um .dump por banco (auth, billing, core, ai, admin, notification)
# copie ~/finwise-dump para o HOST (scp pela tailnet, por exemplo)

# HOST (infra de pé, bancos criados vazios pelo init)
podman compose -f docker/docker-compose.yml up -d
./scripts/db-import.sh ~/finwise-dump          # recusa banco que já tem tabelas (FORCE=1 sobrescreve)
./scripts/deploy-local.sh --no-pull            # aplica migrations novas e sobe a stack
```

O Redis não migra (cache, filas e códigos temporários): as sessões expiram e a pessoa entra de novo.
`wealth_db` é legado de um serviço removido e fica de fora. O dump tem dados financeiros pessoais:
apague a pasta depois de importar. O `db-export`/`db-import` foi testado restaurando uma cópia
descartável e comparando as contagens de linhas das 6 bases.

Depois de confirmar a stack no HOST, derrube a da TRABALHO: `./scripts/start-stack.sh --down`.

## 4. Fazer deploy daqui: build aqui, run lá

As imagens são **construídas na máquina de trabalho** (rápida) e só **rodam no HOST** (lenta). O HOST
nunca compila nada: recebe as imagens prontas.

Crie `~/.finwise-deploy.env` na TRABALHO (fora do repo, sem segredos):

```env
DEPLOY_HOST=<nome-do-host-na-tailnet>
DEPLOY_USER="<usuario-windows-no-host>"   # com aspas se tiver espaço
DEPLOY_DIR=/c/Users/<usuario>/projetos/<pasta-do-repo-no-host>
DEPLOY_BASH="C:/Program Files/Git/bin/bash.exe"   # obrigatório se o `bash` do PATH for o do WSL
```

A chave SSH padrão é `~/.ssh/finwise_deploy` (`DEPLOY_KEY` para trocar). Um deploy é:

```bash
./scripts/deploy-remoto.sh              # build aqui + envia só o que mudou + implanta lá
./scripts/deploy-remoto.sh --dry-run    # constrói e mostra o que seria enviado; não envia nem implanta
./scripts/deploy-remoto.sh --force-send # envia todas as imagens, mesmo as iguais
./scripts/deploy-remoto.sh --remote-build [--all]   # modo antigo: constrói no HOST (lento)
```

Em ordem, o `deploy-remoto.sh`:

1. **Confere o commit.** Recusa se houver alteração não commitada ou se o `HEAD` não for o
   `origin/main`: o HOST só enxerga o que está no GitHub, então o que for construído precisa ser um
   commit publicado.
2. **Constrói** as imagens com `podman compose build` (com cache, então é barato quando nada mudou).
3. **Compara o ID** de cada imagem com o do HOST. O ID é determinado pelo conteúdo e é preservado no
   envio, então ID igual = imagem igual.
4. **Envia só as diferentes** num único arquivo (`podman save --multi-image-archive | gzip | ssh |
   podman load`; as camadas compartilhadas, como o Node base, vão uma vez só) e confere os IDs lá.
5. **Implanta** com `deploy-local.sh --no-build` no HOST: `git pull` (fast-forward), `prisma migrate
   deploy` por serviço (`db push` no admin-service), `start-stack.sh --no-build` e reload do gateway.

O `--no-build` **falha com erro claro** se faltar uma imagem, em vez de compilar em silêncio. O
`deploy-local.sh` ainda aborta se o código do HOST não for o commit que originou as imagens
(`DEPLOY_EXPECT_COMMIT`), para não subir imagens de uma versão com compose de outra.

Pontos de atenção:

- **O hub remoto é construído aqui**, com a URL da API do HOST (`https://<host>.<tailnet>.ts.net:8443`,
  descoberta pelo Tailscale do HOST). O hub local do HOST (`localhost:8080`) usa a API local dele.
- **As imagens têm nome fixo** `localhost/finwise/<servico>:latest`, definido em `image:` no compose
  de cada serviço (antes o compose gerava `docker.io/library/<servico>-<servico>`, com o nome duplicado).
  É o mesmo nome aqui e no HOST, qualquer que seja a versão do Podman (que grava `localhost/` ou
  `docker.io/library/` conforme a versão). Imagens antigas com o nome duplicado ficam órfãs: remova
  só elas, pelo nome (`podman rmi <servico>-<servico>`). Evite `podman image prune -a`, que apaga
  também as imagens base e o cache de camadas e deixa o próximo build lento.
- **Depois de adotar esses nomes, o primeiro `start-stack.sh` sem `--build` precisa que as imagens
  existam** com o nome novo (um `--build` ou `podman tag <id-antigo> localhost/finwise/<servico>:latest`),
  senão o compose tenta baixá-las de um registro e falha.
- **`.env` não entra na imagem** (é lido na subida), então mudar um `.env` não exige envio: copie o
  arquivo para o HOST e rode o deploy de novo (os containers são recriados com o ambiente novo).
- **O build aqui atualiza as imagens locais** de mesmo nome. Os containers daqui não são reiniciados.
- Se a conexão cair no meio do envio, rode de novo: só o que ainda não chegou é reenviado.

O deploy antigo no HOST (`deploy-local.sh` sem `--no-build`) continua existindo, com rebuild seletivo
por `.deploy-state` e a opção `--all`. É o que o `--remote-build` usa.

## Cuidados

- **Migrations só aditivas** (expand/contract): aqui não há rollback automático como no CD; reverter é
  voltar o código com `git` e reconstruir, e o banco fica como está. Veja `docs/ci-cd.md`.
- **Reinício do HOST**: a máquina Podman não sobe sozinha no boot do Windows. O `deploy-local.sh`
  tenta iniciá-la; para a stack voltar sem deploy, rode `podman machine start` e
  `./scripts/start-stack.sh` no HOST.
- **Mesmo `finwise-hub` local e remoto**: no HOST o acesso local é `http://localhost:8080` e o de fora é
  `https://<host>.<tailnet>.ts.net`, igual ao descrito em `docs/stack-runtime.md`.
- **Nunca rodar a stack nas duas máquinas ao mesmo tempo** com a mesma conta de Open Finance/Pluggy:
  os dois sincronizariam e disputariam os mesmos dados.
