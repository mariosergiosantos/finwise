# CI/CD — como funciona e como operar

Este documento cobre o que o pipeline faz, o que precisa ser configurado uma
vez no GitHub e no host, e o que fazer quando algo dá errado.

## Visão geral

```
PR para main/release  →  CI (só os projetos que mudaram)
push release/X.Y.Z    →  CI → build das 9 imagens → deploy STAGING → smoke → Release (RC)
push main             →  CI → build das 9 imagens → aprovação manual → deploy PRODUÇÃO → smoke
                                                                        └→ rollback automático se o smoke reprovar
```

O eixo é a tag `sha-<short>`. Cada imagem é construída **uma única vez** e
promovida; nenhum estágio reconstrói a partir do código. Produção recebe
exatamente os bytes que passaram por staging.

## Os workflows

| Arquivo | Quando roda | O que faz |
|---|---|---|
| `ci.yml` | PR e push em `main`/`release/**` | Lint, typecheck, testes, integração, build, Trivy |
| `cd.yml` | push em `main`/`release/**`, ou manual | Build das imagens, deploy, release |
| `codeql.yml` | PR, push em `main`, semanal | Análise estática de segurança do código próprio |
| `security.yml` | diário, PR, push em `main` | Gitleaks, Trivy em tudo, actionlint, checagem de pinning |

### Por que o required check é `ci-gate` e não os jobs de teste

O CI só roda os projetos afetados. Num PR que toca apenas `finwise-hub`, o job
`ci-service` nem é criado — a matrix fica vazia e o resultado é `skipped`.

Se a branch protection exigisse `CI auth-service`, esse PR ficaria travado para
sempre esperando um check que nunca vai rodar. O `ci-gate` roda com
`if: always()`, lê o resultado de todos os jobs e trata `skipped` como
aprovação legítima. **Configure apenas `CI Gate` como required check.**

## Configuração inicial

### 1. GitHub — Environments

Em *Settings → Environments*, crie dois:

**`staging`** — sem proteção, deploy automático.

**`production`** — marque *Required reviewers* e adicione a si mesmo. É este
gate que segura o deploy até alguém aprovar.

### 2. GitHub — Secrets e Variables

Em cada environment (*Settings → Environments → \<nome\> → Secrets/Variables*):

| Nome | Tipo | Exemplo | Para quê |
|---|---|---|---|
| `DEPLOY_SSH_KEY` | secret | chave privada ED25519 | acesso SSH ao host |
| `DEPLOY_KNOWN_HOSTS` | variable | saída de `ssh-keyscan -H <host>` | fixa a identidade do host |
| `DEPLOY_HOST` | variable | `203.0.113.10` | endereço do VPS |
| `DEPLOY_USER` | variable | `deploy` | usuário do deploy |
| `DEPLOY_DIR` | variable | `/opt/financas` | diretório da stack no host |
| `GATEWAY_INTERNAL_URL` | variable | `http://127.0.0.1` | alvo do smoke test |
| `APP_URL` | variable | `https://app.exemplo.com` | link no histórico de deploys |

Gere a chave assim:

```bash
ssh-keygen -t ed25519 -C 'github-actions-deploy' -f deploy_key -N ''
ssh-copy-id -i deploy_key.pub deploy@<host>     # chave pública no host
cat deploy_key                                   # conteúdo → DEPLOY_SSH_KEY
ssh-keyscan -H <host>                            # saída    → DEPLOY_KNOWN_HOSTS
rm deploy_key deploy_key.pub                     # não deixe cópia na máquina
```

`DEPLOY_KNOWN_HOSTS` não é burocracia: sem ele, o runner aceitaria qualquer
servidor que respondesse naquele endereço, e um deploy poderia ser redirecionado
para uma máquina que não é a sua.

### 3. Host — preparação

```bash
sudo mkdir -p /opt/financas && sudo chown deploy:deploy /opt/financas
```

Crie `/opt/financas/.env` com os segredos de produção. **Este arquivo nunca
entra no repositório** — o CD só reescreve a linha `IMAGE_TAG`.

```env
IMAGE_TAG=sha-placeholder
GHCR_OWNER=<owner>/financas

POSTGRES_USER=postgres
POSTGRES_PASSWORD=<senha forte>

JWT_SECRET=<mínimo 32 caracteres>
ADMIN_JWT_SECRET=<mínimo 32, DIFERENTE do JWT_SECRET>

# Achado I5 (pentest 2026-09-26): JWT interno service-to-service usa uma chave
# Ed25519 própria por serviço (não mais um INTERNAL_JWT_SECRET HMAC compartilhado).
# Gere todas de uma vez com `node scripts/generate-internal-keys.mjs` na raiz do
# repo e cole a saída aqui. A chave pública é a mesma nos 6 serviços (não é
# segredo); cada chave privada é exclusiva do serviço correspondente.
AUTH_SERVICE_INTERNAL_JWT_PRIVATE_KEY=<jwk-privada-ed25519-do-auth-service>
CORE_FINANCE_SERVICE_INTERNAL_JWT_PRIVATE_KEY=<jwk-privada-ed25519-do-core-finance-service>
BILLING_SERVICE_INTERNAL_JWT_PRIVATE_KEY=<jwk-privada-ed25519-do-billing-service>
ADMIN_SERVICE_INTERNAL_JWT_PRIVATE_KEY=<jwk-privada-ed25519-do-admin-service>
NOTIFICATION_SERVICE_INTERNAL_JWT_PRIVATE_KEY=<jwk-privada-ed25519-do-notification-service>
AI_SERVICE_INTERNAL_JWT_PRIVATE_KEY=<jwk-privada-ed25519-do-ai-service>
INTERNAL_JWT_PUBLIC_KEYS=<json-mapa-servico-para-jwk-publica-dos-6-emissores>

CORS_ORIGIN=https://app.exemplo.com
ADMIN_PORTAL_ORIGINS=https://admin.exemplo.com

# SEO do finwise-hub (seção 3.2). SITE_URL vira canonical, Open Graph e sitemap;
# sem ela vale o CORS_ORIGIN. SEO_INDEXABLE=true SOMENTE no host de produção:
# em staging deixe ausente, e tudo sai com X-Robots-Tag: noindex.
SITE_URL=https://app.exemplo.com
SEO_INDEXABLE=true

# Gateway: obrigatório, veja a seção 3.1. Sem uma das duas, o nginx recusa
# subir e o deploy falha no preflight do deploy-remote.sh.
# Se há um proxy/LB/CDN na frente do gateway, informe os CIDRs dele:
GATEWAY_TRUSTED_PROXIES=
# Se o gateway fica exposto direto (sem LB/CDN na frente), confirme com:
GATEWAY_NO_TRUSTED_PROXIES=true

SMTP_HOST=<host>
SMTP_PORT=587
SMTP_USER=<usuário>
SMTP_PASS=<senha>
SMTP_FROM=FinWise <no-reply@exemplo.com>
# Endereco publico do portal (botoes e links dos e-mails). Opcional: vazio = e-mails sem link.
APP_PUBLIC_URL=https://app.exemplo.com

PAYMENTS_ENABLED=false
# Sem pagamentos, plano pago fica indisponivel (403); o compose de prod fixa
# ALLOW_DEMO_PLAN_CHANGE=false. O trial de 7 dias segue valendo.
GEMINI_API_KEY=<opcional>
OPENROUTER_API_KEY=<opcional>
ANTHROPIC_API_KEY=<opcional>
```

`ADMIN_JWT_SECRET` precisa ser diferente do `JWT_SECRET`: é o que impede um
token de usuário final valer no portal administrativo.

**Upgrade em host existente:** se o `.env` já era usado antes desta seção
mudar, adicione `GATEWAY_TRUSTED_PROXIES` ou `GATEWAY_NO_TRUSTED_PROXIES=true`
a ele **antes do próximo deploy**. Sem isso, o `deploy-remote.sh` para no
preflight (não toca em nenhum container) e o CD marca o deploy como falho até
a variável ser adicionada.

Permissões: `chmod 600 /opt/financas/.env`.

### 3.1 Host — domínios e roteamento

O gateway (`docker/nginx/nginx.prod.conf`) escuta HTTP na porta 80 e escolhe o
site pelo `Host`. TLS termina antes dele (proxy do host, load balancer ou CDN).
Aponte os dois domínios para o host:

| Host | Path | Destino |
|---|---|---|
| `app.<domínio>` (e qualquer Host não reconhecido) | `/api/*` | API, com o `/api` removido. Mesma tabela de rotas do dev, em `docker/nginx/api-routes.conf` |
| | `/*` | `finwise-hub` |
| `admin.<domínio>` | `/admin/*` | `admin-service` |
| | `/*` | `admin-hub` |

Os frontends chamam a API na própria origem (`VITE_API_URL=/api` e
`VITE_ADMIN_API_URL=/`, definidos no `cd.yml`). É isso que permite promover
a mesma imagem de staging para produção. O `/api` separa as rotas do SPA
(`/transactions`, `/auth`...) dos prefixos da API, que têm os mesmos nomes.

Consequências práticas:

- **Webhook do gateway de pagamento:** cadastre `https://app.<domínio>/api/webhooks/...`.
- **Cookie de refresh:** o nginx reescreve `Path=/auth` para `Path=/api/auth`.
  Os serviços não sabem do prefixo.
- **`/internal/*`** nunca é roteado. Esse tráfego existe só entre serviços, na
  rede `backend` do compose.

#### IP do cliente e rate limit

Os limites por IP dos serviços (ex.: 5 logins a cada 10 min) dependem de o
serviço enxergar o cliente real. A cadeia é esta:

1. Os serviços confiam em um único salto (`trustProxy` no `app.ts`). O
   `req.ip` é o último elemento do `X-Forwarded-For`, que é o que o gateway
   anexou.
2. O gateway anexa o seu `$remote_addr`. Se o nginx recebe a conexão direto
   do navegador, isso já é o cliente, e nada mais precisa ser configurado.
3. Se há um proxy na frente (TLS no host, load balancer, CDN), o
   `$remote_addr` é o proxy. Nesse caso, informe no `.env` do host os CIDRs
   dele, para o nginx extrair o cliente do `X-Forwarded-For` (`docker/nginx/realip.conf`):

   ```env
   # Ex.: proxy TLS rodando no próprio host, alcançando o container pela bridge.
   GATEWAY_TRUSTED_PROXIES=172.16.0.0/12
   ```

   Sem isso, todos os clientes dividem o mesmo limite. Por exemplo: 3
   cadastros por hora no sistema inteiro.

   O gateway agora recusa subir se `GATEWAY_TRUSTED_PROXIES` estiver vazio e
   ninguém confirmou que isso é intencional (fail-safe em vez de fail-open,
   achado 15/3 do pentest 2026-09-26). Se o deploy expõe o nginx direto,
   sem LB/CDN na frente, defina no `.env` do host:

   ```env
   GATEWAY_NO_TRUSTED_PROXIES=true
   ```

### 3.2 Host — SEO e indexação

O `finwise-hub` entrega as páginas públicas (`/`, `/funcionalidades`,
`/funcionalidades/<slug>`, `/privacidade`, `/termos`, `/cookies`) como HTML
pronto, gerado no build por `scripts/prerender.mjs`. Buscadores e redes
sociais leem o conteúdo sem executar JavaScript. O nginx do container
(`finwise-hub/nginx.conf`) completa o resto:

| Situação | Resposta |
|---|---|
| Página pública | 200, HTML pré-renderizado |
| Rota do app (`/dashboard`, `/auth`...) | 200, shell do SPA com `noindex` |
| Qualquer outra URL | 404 de verdade (`404.html`), não "soft 404" |
| `/termos/`, `/termos.html`, `/index.html`, `/landing` | 301 para a URL canônica |
| `sitemap.xml`, `robots.txt` | gerados no build, com a URL do ambiente |

A imagem é a mesma em staging e produção, então o domínio não está no bundle:
os arquivos saem com o marcador `__SITE_URL__`, que o nginx troca pela
variável `SITE_URL` em cada resposta. `SEO_INDEXABLE` decide se as páginas
públicas podem ser indexadas. **Só o `.env` de produção define `true`**; em
qualquer outro valor (ou ausente) toda resposta HTML leva
`X-Robots-Tag: noindex, nofollow`, o que mantém staging fora do Google. O
`admin-hub` responde sempre com `noindex`.

Depois do primeiro deploy de produção com `SEO_INDEXABLE=true`:

1. Confira: `curl -sI https://app.<domínio>/` não deve ter `X-Robots-Tag`, e
   `curl -s https://app.<domínio>/sitemap.xml` deve listar URLs com o domínio real.
2. **Google Search Console:** adicione a propriedade de domínio (verificação por
   registro DNS TXT) e envie `https://app.<domínio>/sitemap.xml`.
3. **Bing Webmaster Tools:** importe o site do Search Console (ou verifique por
   DNS) e envie o mesmo sitemap. O Bing também alimenta DuckDuckGo e Yahoo.
4. Valide a home no [Teste de pesquisa aprimorada (Rich Results)](https://search.google.com/test/rich-results)
   e no [PageSpeed Insights](https://pagespeed.web.dev/).

Para adicionar uma página pública, veja `finwise-hub/.agents/skills/page-development/references/public-pages.md`.

### 4. Branch protection em `main`

```bash
gh api -X PUT repos/<owner>/financas/branches/main/protection \
  --input - <<'JSON'
{
  "required_status_checks": { "strict": true, "contexts": ["CI Gate"] },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 1 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_linear_history": true
}
JSON
```

## Operação

### Publicar uma release

```bash
git checkout -b release/1.2.0
git push -u origin release/1.2.0
```

Isso dispara CI → build → deploy em staging → smoke → GitHub Release como
pré-lançamento. Validado em staging, faça merge em `main`: o CD reconstrói as
imagens com a mesma revisão e, após aprovação manual, publica em produção.

### Promover uma imagem já existente

*Actions → CD → Run workflow*, informando `image_tag` (ex.: `sha-a1b2c3d`) e o
ambiente. Nada é reconstruído — a tag existente é promovida.

### Reverter para uma versão anterior

O rollback automático já cobre falha durante o deploy. Para voltar depois que o
deploy terminou bem:

*Actions → CD → Run workflow* com a `image_tag` anterior e `environment:
production`. Ou, direto no host:

```bash
cd /opt/financas
sed -i 's/^IMAGE_TAG=.*/IMAGE_TAG=sha-anterior/' .env
docker compose -f docker/docker-compose.prod.yml up -d --wait
```

### Migrations: por que precisam ser aditivas

**O rollback reverte a imagem, nunca o banco.**

Se a versão 2 roda `DROP COLUMN email_antigo` e precisa ser revertida, a versão
1 volta a rodar procurando uma coluna que não existe mais — e aí não há
rollback possível, só restauração de backup com perda de dados.

Por isso toda migration segue *expand/contract*:

1. **Expand** — adicione o novo (coluna nova, nullable ou com default). O código
   passa a escrever nos dois lugares e ler do novo com fallback para o antigo.
   As versões anterior e nova convivem no mesmo banco.
2. **Contract** — só numa release **posterior**, quando não houver mais chance
   de voltar para a versão antiga, remova o que sobrou.

Migrations seguras: `ADD COLUMN` nullable ou com default, `CREATE TABLE`,
`CREATE INDEX CONCURRENTLY`, adicionar valor a enum.

Migrations que quebram o rollback: `DROP COLUMN`, `DROP TABLE`, `RENAME`,
`ALTER COLUMN ... NOT NULL` sem default, estreitar tipo.

## Diagnóstico

### O CI falhou no Trivy

Uma CVE crítica ou alta apareceu numa dependência. Atualize o pacote:

```bash
cd <serviço> && npm audit fix
```

Se não houver correção publicada, o `ignore-unfixed: true` já teria filtrado —
então existe versão corrigida disponível. Detalhes no Security tab.

### O CI falhou em "SEO das páginas públicas"

O `npm run seo:check` lista cada problema por arquivo. Os comuns: título com
mais de 60 caracteres ou description fora de 120–160 em
`src/seo/public-pages.ts` / `src/content/feature-pages.ts`; página com dois
`<h1>`; página pública nova sem entrada no registro (e por isso fora do
sitemap). Rode `npm run build && npm run seo:check` localmente para reproduzir.

### O teste de integração passa local e falha no CI

Compare o `.env.integration` do serviço com o que o job carregou (aparece no log
do passo *Carregar variáveis de integração*). Como ambos leem o mesmo arquivo,
divergência aí normalmente significa porta do `.env.integration` diferente da matriz do job
`integration` (`pg_port`, `redis_port`, `wiremock_port`) ou do `podman-compose.integration.yml`:
os três precisam concordar. Cada serviço usa portas próprias (Postgres 5441-5446, Redis 6441-6446,
WireMock 8441-8446; tabela em `docs/stack-runtime.md`), o que também permite rodar os 6 juntos na
máquina com `node scripts/test-integration-all.mjs`. Se não for isso, o `docker run` daquele serviço não subiu — o passo *Logs dos
containers* imprime a saída de cada um em caso de falha.

### O `npm ci` falha com "lock file ... does not satisfy"

O `package-lock.json` ficou fora de sincronia com o `package.json`. Acontece depois de mesclar
PRs do Dependabot que mexem na mesma dependência (ex.: um PR sobe `typescript` para 7 e outro
fixa `^6`): o merge resolve os dois arquivos sem conflito de texto, mas o resultado não fecha.
Regenere o lock e valide com uma instalação limpa:

```bash
cd <serviço> && npm install --package-lock-only && npm ci
```

Reproduza o CI localmente com `npm ci` (não `npm install`): um `node_modules` antigo esconde o
problema e os testes passam "por sorte" com versões que o CI nunca instalaria.

### O Jest falha com "A dynamic import callback was invoked without --experimental-vm-modules"

Aparece em `auth-service` e `admin-service`. O `@fastify/cookie` ≥ 11.1 carrega `cookie` com
`import()` dinâmico, que o Jest em CommonJS só aceita com a flag do Node. Por isso os scripts
`test`, `test:coverage`, `test:watch` e `test:integration:ci` desses dois serviços chamam
`node --experimental-vm-modules node_modules/jest/bin/jest.js`. Se rodar o Jest direto
(`npx jest`), inclua a flag ou use os scripts do `package.json`. O aviso `ExperimentalWarning: VM
Modules` na saída é esperado.

### O deploy falhou e o rollback também

Cenário raro: a versão anterior já não subia (imagem removida do registry,
migration incompatível aplicada antes). No host:

```bash
cd /opt/financas
docker compose -f docker/docker-compose.prod.yml ps
docker compose -f docker/docker-compose.prod.yml logs --tail 100 <serviço>
```

O `.env.previous` guarda a configuração anterior exata. Se uma migration já
correu, restaure o backup do banco antes de voltar a imagem.

### O deploy trava esperando aprovação

Comportamento esperado em produção: o environment tem *Required reviewers*.
Aprove em *Actions → a execução → Review deployments*.

## Dívidas conhecidas

| Item | Situação |
|---|---|
| Cobertura do `finwise-hub` | Piso em 74/76%, meta 90%. Suba o threshold junto com a cobertura — nunca desça. |
| 241 avisos de lint nos backends | `no-explicit-any` e `no-console`, não bloqueantes. Visíveis de propósito. |
| Validação em `/categorize` (ai-service) | `categorizeSyncRequestSchema` não está ligado à rota; o corpo chega sem validação em runtime. Ligar muda comportamento e merece decisão própria. |
| Frontends em ESLint v9 | Os backends usam v10. Unificar quando os plugins de React suportarem. |
