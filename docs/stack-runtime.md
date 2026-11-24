# Stack Runtime

Comandos operacionais atualizados para o monorepo `financas`.

## Subir tudo de uma vez (recomendado)

Os scripts `scripts/start-stack.ps1` (PowerShell) e `scripts/start-stack.sh` (bash) sobem a
infra, aguardam Postgres/Redis ficarem saudaveis e entao sobem cada microservico e frontend na
ordem de dependencia:

```powershell
.\scripts\start-stack.ps1            # sobe tudo em background
.\scripts\start-stack.ps1 -Build     # forca rebuild das imagens
.\scripts\start-stack.ps1 -Down      # derruba tudo na ordem inversa
```

```bash
./scripts/start-stack.sh               # idem, em bash
./scripts/start-stack.sh --build
./scripts/start-stack.sh --down
```

Antes da primeira subida, defina as variaveis da secao
[Variaveis de ambiente dos composes](#variaveis-de-ambiente-dos-composes): sem as chaves internas
os containers caem no boot.

As secoes abaixo descrevem os comandos individuais por tras do script.

### Acesso de fora de casa (Tailscale)

O `start-stack.sh` sobe o acesso remoto **em paralelo** ao local, sem alterar o local
(`http://localhost:8080` + API em `http://localhost:9000`). Pre-requisitos, uma vez so: Tailscale
instalado nesta maquina e **HTTPS habilitado** no painel (login.tailscale.com/admin/dns > "Enable
HTTPS Certificates"); o dispositivo que acessa precisa estar conectado na mesma tailnet.

Sem HTTPS na tailnet (ou sem Tailscale) o script avisa e sobe so o acesso local. Para desligar o
remoto de proposito: `REMOTE_ACCESS=off ./scripts/start-stack.sh`.

| Onde | URL | Quem atende |
|---|---|---|
| Local | `http://localhost:8080` | `finwise-hub` (API em `localhost:9000`) |
| Remoto | `https://<maquina>.<tailnet>.ts.net` (porta 443, sem digitar porta) | `finwise-hub-remoto` (`:8082`) |
| API do remoto | `https://<maquina>.<tailnet>.ts.net:8443` (o hub usa sozinho) | gateway `:9000` via `tailscale serve` |

Por que existe um segundo hub: a URL da API e fixada no build (`VITE_API_URL`), e `localhost` em
outro aparelho nao e esta maquina. `finwise-hub/docker-compose.remote.yml` builda a mesma imagem
apontando para a API da tailnet. Por que HTTPS: o cookie do refresh token e `Secure`
(`NODE_ENV=production`) e o navegador o descarta em HTTP fora do `localhost`.

O script tambem exporta `CORS_ORIGIN="http://localhost:8080,https://<dominio>"` para
auth, billing, core-finance e ai (a lista separada por virgula ja era suportada). O admin-hub nao e
publicado. `./scripts/start-stack.sh --down` desfaz o hub remoto e os `tailscale serve` 443/8443.
O `start-stack.ps1` nao faz o remoto: use o `.sh` (Git Bash).

Para hospedar a stack em **outra maquina** e fazer deploy de longe (SSH pela tailnet, sem CI/CD),
veja `docs/mover-stack-outra-maquina.md` (`scripts/deploy-local.sh`, `deploy-remoto.sh`,
`db-export.sh`, `db-import.sh`).

Para limpar o banco **local** e deixar só um usuario (os de teste e os dados deles saem; admins,
planos e categorias de sistema ficam), use `scripts/db-keep-only-user.sh`. Ele roda em dry-run por
padrao (mostra quantas linhas saem por tabela, sem gravar). Para apagar de verdade:
`FORCE=1 ./scripts/db-keep-only-user.sh --apply`, que antes faz o backup com `db-export.sh` (volta
com `db-import.sh`). `KEEP_EMAIL` troca o usuario mantido. Nao cancela assinatura em gateway de
pagamento: e so para o banco local.

## Variaveis de ambiente dos composes

Os `docker-compose.yml` de cada servico declaram `environment:` com interpolacao (`${VAR}`) e nao
usam `env_file:`. O compose resolve cada `${VAR}` a partir do **ambiente do shell** e, na falta
dele, do `.env` da pasta do proprio servico. Editar o `.env` nao altera um container ja criado:
recrie-o (`up -d --force-recreate`).

Obrigatorias (sem elas o container nao sobe):

| Variavel | Usada por | Observacao |
|---|---|---|
| `JWT_SECRET` | todos os servicos de usuario | min. 32 chars, **o mesmo valor** em todos |
| `ADMIN_JWT_SECRET` | admin-service | min. 32 chars, diferente do `JWT_SECRET` |
| `<SERVICO>_INTERNAL_JWT_PRIVATE_KEY` | cada servico | uma por servico, ex. `AUTH_SERVICE_INTERNAL_JWT_PRIVATE_KEY`; dentro do container vira `INTERNAL_JWT_PRIVATE_KEY` |
| `INTERNAL_JWT_PUBLIC_KEYS` | todos os 7 backends | mapa servico -> JWK publica, igual em todos |

Gere as chaves Ed25519 de todos os servicos de uma vez (achado I5 do pentest):

```bash
node scripts/generate-internal-keys.mjs
```

A saida traz as sete `<SERVICO>_INTERNAL_JWT_PRIVATE_KEY` e o `INTERNAL_JWT_PUBLIC_KEYS`. Nao
versione esses valores.

**Nomes diferentes no host e no container.** Com `npm run dev` o servico le `INTERNAL_JWT_PRIVATE_KEY`
(sem prefixo) do proprio `.env`. Ja o compose le a variavel **com prefixo** do servico. Para usar os
dois modos com a mesma chave, exporte as variaveis com prefixo no shell que roda o
`start-stack` (ou ponha ambas no `.env`). Valores JSON no `.env` devem ficar entre aspas simples.

Opcionais (default vazio): `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`,
`SMTP_*`, `PAYMENT_*` e `TWILIO_*`. Uma credencial vazia equivale a ausente; so e exigida a dos
provedores listados em `AI_PROVIDERS` (ex.: `gemini,lmstudio` exige `GEMINI_API_KEY` e `LMSTUDIO_BASE_URL`).

**IA local com LM Studio.** O fallback local do `ai-service` e o LM Studio, consumido pela API
compativel com OpenAI (`/v1/chat/completions`). No LM Studio: baixe o modelo (ex.: Qwen3 ou
Gemma 4), carregue-o e ligue o servidor (aba Developer -> Start Server, porta 1234, ou
`lms server start`). Copie o id do modelo de `lms ls` (ou `GET /v1/models`) para `LMSTUDIO_MODEL`.
Com `npm run dev` use `LMSTUDIO_BASE_URL=http://localhost:1234/v1`; com o servico em container o
compose ja usa `http://host.docker.internal:1234/v1`, e o LM Studio precisa de "Serve on Local
Network" ligado. `LMSTUDIO_API_KEY` so e necessaria se "Require authentication" estiver ativo.
Modelos locais sao mais lentos: se estourar `AI_PROVIDER_TIMEOUT_MS`, use um modelo menor.

Para trocar o modo de rate limit nos testes integrados, veja `E2E_NODE_ENV` e
`RATE_LIMIT_DISABLED` em [`e2e/README.md`](../e2e/README.md).

## Infra raiz

Subir infraestrutura compartilhada e gateway:

```bash
podman compose -f docker/docker-compose.yml up -d
```

Isso sobe:

- PostgreSQL compartilhado em `financas-postgres`
- Redis compartilhado em `financas-redis`
- Gateway Nginx em `http://localhost:9000`
- Mailpit (catcher de e-mail local) em `financas-mailpit` — SMTP em `localhost:1025`, UI web em
  `http://localhost:8025`. O `notification-service` envia todo e-mail transacional (boas-vindas, troca
  de plano, pagamento, orcamento estourado, meta atingida) para ca em vez de uma caixa real.

## Aplicacoes via compose local

Cada projeto agora sobe apenas a propria aplicacao.

```bash
podman compose -f auth-service/docker-compose.yml up -d
podman compose -f billing-service/docker-compose.yml up -d
podman compose -f core-finance-service/docker-compose.yml up -d
podman compose -f ai-service/docker-compose.yml up -d
podman compose -f notification-service/docker-compose.yml up -d
podman compose -f admin-service/docker-compose.yml up -d
podman compose -f finwise-hub/docker-compose.yml up -d
podman compose -f admin-hub/docker-compose.yml up -d
```

## Aplicacoes via npm run dev

Se preferir desenvolvimento no host:

```bash
cd auth-service && npm run dev
cd billing-service && npm run dev
cd core-finance-service && npm run dev
cd ai-service && npm run dev
cd admin-service && npm run dev
cd finwise-hub && npm run dev
```

Nesse modo, os `.env.example` mantem valores `localhost` como referencia base.

**Limitacao:** o gateway Nginx (`:9000`) faz proxy para nomes de container na rede `finwise_net`
(`auth-service:3001`, ...). Processos rodando no host nao sao alcancaveis por ele e qualquer rota
responde 502. Portanto o `finwise-hub` (que usa `VITE_API_URL=http://localhost:9000`) so funciona de
ponta a ponta com os servicos em container; `npm run dev` no host serve para desenvolver um servico
isolado, chamando-o direto na porta dele. O `admin-hub` usa `VITE_ADMIN_API_URL=http://localhost:4001`
e nao passa pelo gateway.

## Endpoints esperados

- `http://localhost:3001/health` - auth-service
- `http://localhost:3002/health` - core-finance-service
- `http://localhost:3003/health` - billing-service
- `http://localhost:3004/health` - ai-service
- `http://localhost:3006/health` - notification-service
- `http://localhost:4001/health` - admin-service
- `http://localhost:9000/health` - nginx gateway
- `http://localhost:8080` - finwise-hub
- `http://localhost:8081` - admin-hub
- `http://localhost:8025` - Mailpit (UI)

## Regras de roteamento atuais

- O frontend deve preferir `VITE_API_URL=http://localhost:9000`
- O gateway envia `/auth/*` e `/me/*` para `auth-service`
- Rotas migradas continuam indo para os microservicos definidos no `nginx.conf`
- Rota sem microservico dono recebe 404 JSON do proprio gateway (nao ha mais monolito de fallback)

## Parada rapida

Infra raiz:

```bash
podman compose -f docker/docker-compose.yml stop
```

Servicos individuais:

```bash
podman compose -f auth-service/docker-compose.yml stop
podman compose -f billing-service/docker-compose.yml stop
podman compose -f core-finance-service/docker-compose.yml stop
podman compose -f ai-service/docker-compose.yml stop
podman compose -f admin-service/docker-compose.yml stop
podman compose -f finwise-hub/docker-compose.yml stop
```

## Smoke test

`scripts/smoke-test.sh` atravessa o gateway como um cliente real e e usado pelo CD no deploy. Ele foi
escrito para o gateway de **producao**: API sob `/api` e frontends atras do Nginx (hosts `app.*` e
`admin.*`, ver `docker/nginx/nginx.prod.conf`). Contra o gateway de dev (`:9000`) ele falha de
proposito, porque la a API nao tem o prefixo `/api` e os frontends ficam em `:8080`/`:8081`.

No dev, as verificacoes equivalentes sao:

| O que | Chamada | Esperado |
|---|---|---|
| gateway | `GET :9000/health` | 200 |
| auth / core / ai roteados | `GET :9000/me/consents`, `/transactions`, `/investments`, `/ai-insights` | 200, 401 ou 403 |
| billing roteado | `GET :9000/plans` | 200, 401 ou 403 |
| `/internal` bloqueado | `GET :9000/internal/users` | 404 |
| rota sem dono | `GET :9000/rota-inexistente` | 404 |
| frontends | `GET :8080/`, `:8080/transactions`, `:8081/` | 200 |
| admin-service | `GET :4001/admin/dashboard/metrics` | 200, 401 ou 403 |
| health de cada backend | `GET :3001`..`:3006` e `:4001` em `/health` | 200 |

502 em qualquer rota do gateway significa upstream fora do ar ou fora da rede `finwise_net`.

## Testes de integracao dos backends (todos juntos)

Cada servico tem Postgres, Redis e WireMock em portas **proprias** no host (o
`podman-compose.integration.yml` e o `.env.integration` dele concordam), sem sobreposicao entre si
nem com o stack local (Postgres 5432, Redis 6379, servicos 3001-3006/4001, gateway 9000, hubs
8080/8081, Mailpit 1025/8025). O stack pode ficar de pe enquanto a integracao roda.

| Servico | Postgres | Redis | WireMock | Outras |
|---|---|---|---|---|
| auth-service | 5441 | 6441 | 8441 | servidores falsos de core, ai e notification em 9441, 9442 e 9443 |
| billing-service | 5442 | 6442 | 8442 | |
| core-finance-service | 5443 | 6443 | 8443 | |
| admin-service | 5444 | 6444 | 8444 | |
| ai-service | 5445 | 6445 | 8445 | |
| notification-service | 5446 | 6446 | 8446 | Mailpit SMTP 1026, API 8026 |

Fonte unica: o `.env.integration` do servico (URLs, `WIREMOCK_URL`). Teste ou helper nao tem porta
literal; leia da env. Ao mudar uma porta, mude juntos o compose, o `.env.integration` e a matriz do job
`integration` em `.github/workflows/ci.yml`.

```bash
node scripts/test-integration-all.mjs                     # os 6, 3 por vez (padrao)
node scripts/test-integration-all.mjs --jobs 6            # os 6 ao mesmo tempo
node scripts/test-integration-all.mjs --only auth,billing # so alguns (aceita sem o sufixo -service)
node scripts/test-integration-all.mjs --keep              # nao derruba a infra ao fim
node scripts/test-integration-all.mjs --only ai -- --testPathPatterns=chat   # argumentos do Jest
```

Por servico o script sobe o compose com projeto `integration-<servico>`, le o `.env.integration`
linha a linha (sem `source`), aplica `prisma migrate deploy` (`db push` no admin-service, que nao tem
migrations), roda `npm run test:integration:ci` com um `EXPORT_DIR` proprio e derruba a infra no fim
(`down -v`), mesmo com falha. O log de cada servico fica em `tmp/integration/<servico>.log` e o fim da
execucao imprime uma tabela com resultado, testes e duracao; o codigo de saida e diferente de zero se
qualquer servico falhar. `npm run test:integration` dentro de um servico roda so aquele (mesmo script).
Em maquina com pouca memoria, mantenha `--jobs 3`; com Docker (sessoes de nuvem) use
`INTEGRATION_COMPOSE='docker compose'`.

## Docker nas sessoes de agente

Nas sessoes de agente na nuvem (Claude Code web) o container tem **Docker** (Engine 29 + Compose v5,
`docker compose`), nao Podman. Os composes do repo funcionam sem mudanca com `docker compose -f`.
Validado em 2026-11-14 com os testes de integracao do `ai-service` (29/29).

**1. Subir o daemon** (nao inicia sozinho) com o mirror do Docker Hub. Sem o mirror, o pull anonimo
do Docker Hub responde `429 Too Many Requests`:

```bash
mkdir -p /etc/docker
echo '{ "registry-mirrors": ["https://mirror.gcr.io"] }' > /etc/docker/daemon.json
nohup dockerd > /tmp/dockerd.log 2>&1 &
until docker info >/dev/null 2>&1; do sleep 1; done
```

**2. Testes de integracao** (o runner chama `podman compose` por padrao; troque por Docker com
`INTEGRATION_COMPOSE`). Ele le o `.env.integration` linha a linha, como o CI faz: `source` remove as
aspas do JSON de `INTERNAL_JWT_*` e quebra os testes com erro em `JSON.parse`.

```bash
INTEGRATION_COMPOSE='docker compose' node scripts/test-integration-all.mjs --only <servico>
```

**3. Stack completa**: `scripts/start-stack.sh` usa `podman`. Rode os mesmos passos com
`docker compose` (infra em `docker/docker-compose.yml`, depois o `docker-compose.yml` de cada
servico).

**Limites do container**: processos dentro dos containers nao passam pelo proxy HTTPS da sessao
nem confiam no CA dele. `docker build` que baixa pacotes pode precisar de `--network host` e do CA
em `/root/.ccr/ca-bundle.crt`.

## Podman no Windows (WSL)

- **Maquina:** pode haver mais de uma (`podman machine list`). Use a que existe no WSL
  (`wsl -l -v`) e torne-a padrao com `podman system connection default <nome>`. A memoria de uma
  maquina WSL e gerida pelo WSL (`.wslconfig`), nao por `podman machine set --memory`.
- **Conexao rootful:** o `podman compose` cria os containers pela conexao `*-root`. O `podman ps`
  simples (rootless) nao os lista; use `podman --connection <maquina>-root ps`.
- **Porta publicada responde vazio/000 mesmo com o container saudavel:** pode sobrar uma regra DNAT
  antiga da porta apontando para o IP de um container que nao existe mais (o IP e reaproveitado por
  outro container). Confira dentro da VM:
  ```bash
  wsl -d <maquina> -u root -- iptables -t nat -S | grep <porta>
  ```
  Se houver duas regras `DNAT` para a mesma porta, remova a antiga (a primeira aponta para o IP
  errado) com `iptables -t nat -D <cadeia> <mesma regra>`. Recriar so o container nao resolve.
  O `scripts/start-stack.sh` ja faz essa limpeza ao final de cada subida (`clean_stale_dnat`, so no
  Windows/WSL) e tambem exporta as `<SERVICO>_INTERNAL_JWT_PRIVATE_KEY` e o `INTERNAL_JWT_PUBLIC_KEYS`
  a partir dos `.env` de cada servico (`export_internal_keys`), sem sobrescrever o que ja estiver no shell.
