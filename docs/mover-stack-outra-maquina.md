# Rodar a stack em outra máquina Windows e fazer deploy de longe

Este guia tira a stack desta máquina e a coloca em outra máquina Windows (Podman no WSL, como aqui),
com o deploy disparado por SSH pela tailnet. **É um processo local: não passa pelo CI/CD** (`cd.yml`
continua intocado). Visão geral:

```
máquina de trabalho ──ssh (Tailscale)──► máquina da stack
   scripts/deploy-remoto.sh                 scripts/deploy-local.sh
                                              └─ git pull → migrations → start-stack.sh --build
```

Convenção abaixo: **HOST** = a máquina que passa a hospedar a stack; **TRABALHO** = esta máquina.

## 1. Preparar o HOST (uma vez)

1. **Tailscale** instalado e logado na mesma conta, com *Enable HTTPS Certificates* já ligado na
   tailnet (painel > DNS). O acesso de fora de casa funciona sozinho: o `start-stack.sh` detecta o
   domínio do HOST (`<host>.<tailnet>.ts.net`) e publica o hub remoto; não há nada a configurar.
2. **WSL + Podman** com uma máquina Podman criada e iniciada (`podman machine init` / `start`).
   Veja os tropeços conhecidos em "Podman no Windows (WSL)" de `docs/stack-runtime.md`.
3. **Git for Windows** (traz o Git Bash, que roda os `.sh`), **Node 22** e o **Tailscale CLI** no PATH.
4. **Clonar o repositório** (o caminho em formato Git Bash, ex.: `/c/Users/<usuario>/projetos/financas`):
   ```bash
   git clone https://github.com/mariosergiosantos/finwise.git financas
   ```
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

## 4. Fazer deploy daqui

Crie `~/.finwise-deploy.env` na TRABALHO (fora do repo, sem segredos):

```env
DEPLOY_HOST=<nome-do-host-na-tailnet>
DEPLOY_USER=<usuario-windows-no-host>
DEPLOY_DIR=/c/Users/<usuario>/projetos/financas
# DEPLOY_BASH="C:/Program Files/Git/bin/bash.exe"   # se o bash não estiver no PATH do SSH
```

E use o ssh-agent ou `-i`/`~/.ssh/config` para a chave. A partir daí, um deploy é:

```bash
./scripts/deploy-remoto.sh            # atualiza a main, aplica migrations, reconstrói o que mudou e sobe
./scripts/deploy-remoto.sh --no-pull  # não mexe no git: implanta o working tree que já está no HOST
./scripts/deploy-remoto.sh --all      # força o rebuild de todas as imagens
```

O que o `deploy-local.sh` faz, em ordem: confere o Podman (tenta iniciar a máquina), faz
`git fetch` + fast-forward da `main` (**recusa** se houver alteração local não commitada), sobe a
infra, roda `prisma migrate deploy` por serviço (`db push` no admin-service), decide o que
reconstruir e chama `start-stack.sh`. Ele só atualiza a branch indicada em `DEPLOY_BRANCH` (padrão `main`).

### Rebuild só do que mudou

Cada serviço builda a partir do próprio diretório (sem código compartilhado), então o deploy compara
o último commit implantado (arquivo `.deploy-state` no HOST, ignorado pelo git) com o estado atual e
reconstrói só os serviços cujo diretório mudou. Mudou `docs/` ou `scripts/`: nada é reconstruído.
Mudou `docker/nginx/`: o gateway é recarregado, sem recriar o container.

Reconstrói **tudo** quando: não há `.deploy-state` (primeiro deploy, banco recém-importado), o commit
anterior não existe mais no repo, ou você usa `--all`. Reconstrói também qualquer serviço que não
tenha container. O estado só avança quando o deploy termina inteiro, então um build que cai no meio
é refeito no deploy seguinte. Se o working tree tiver alteração não commitada (`--no-pull`), o
estado não é atualizado.

Quando usar `--all`: depois de mudar um `.env`, a imagem base ou uma dependência do sistema, e sempre
que desconfiar de imagem velha. O `.env` é lido pelos containers na subida, mas não entra no cálculo
de "o que mudou".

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
