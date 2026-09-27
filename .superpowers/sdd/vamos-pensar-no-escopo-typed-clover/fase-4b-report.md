# Fase 4b — item 4.1: Revogação de token após soft-delete (achado 7)

Branch: `worktree-fix-pentest-2026-09-26`. Worktree: `.claude/worktrees/fix-pentest-2026-09-26`.

## Escopo

Plano `vamos-pensar-no-escopo-typed-clover.md`, seção "4.1 Revogação de token
após soft-delete (achado 7)". Achado 7 do pentest
(`docs/security/pentest-2026-09-26/A-auth-e-confianca.md`, item 3): o access
token de uma conta excluída via `DELETE /me` continuava aceito por
core-finance-service, wealth-service e ai-service até expirar (15 min),
porque esses três serviços só validam assinatura/expiração do JWT, sem
revalidar o estado da conta a cada requisição. Só o auth-service já estava
correto (consulta `deletedAt` no banco a cada request).

## Desenho da correção

1. **auth-service** (`src/lib/token-revocation.ts`, novo): `DELETE /me`
   (`privacy.service.ts#deleteMe`), já dentro da mesma operação que marca
   `deletedAt` e revoga os refresh tokens, agora também grava
   `revoked_user:{userId} = '1'` no Redis com `EX` igual a
   `ACCESS_TOKEN_TTL_SECONDS` (900s = 15 min).
   - `ACCESS_TOKEN_TTL_SECONDS` passou a ser a fonte única do TTL do access
     token: `src/app.ts` agora assina o JWT com essa constante em vez do
     literal `'15m'` que existia antes. Isso evita que a marca de revogação
     fique com um TTL diferente do token real se algum dia o TTL mudar.
   - Falha ao gravar no Redis (indisponibilidade) é logada e engolida — nunca
     propaga para o chamador. O soft-delete em si (banco) não pode falhar por
     causa de uma dependência secundária; na pior hipótese o comportamento
     regride para o que já era aceito como risco Alto porém limitado (token
     válido até expirar).

2. **core-finance-service, ai-service, wealth-service**
   (`src/lib/token-revocation.ts` em cada um, espelhando o de auth-service
   mas só com a leitura): `verifyJWT` passa a chamar `isUserRevoked(sub)`
   logo após `jwtVerify()` e antes de popular `request.user`; se a marca
   existir, responde `401` com a mesma mensagem genérica do token
   inválido/ausente (não diferencia "token inválido" de "conta excluída"
   para não vazar esse metadado).

## Onde cada serviço pega a conexão Redis (pergunta obrigatória do plano)

| Serviço | Redis antes desta fase | O que mudou |
|---|---|---|
| auth-service | Já tinha (`src/lib/redis.ts`, usado por `plan-cache.ts`). | Só passou a escrever a chave nova; nenhuma infra nova. |
| core-finance-service | Já tinha (`src/lib/redis.ts`, cache do billing-service.client). | Só passou a ler a chave nova. |
| ai-service | Já tinha (`src/lib/redis.ts`, cache de categorização/streams). | Só passou a ler a chave nova. |
| wealth-service | **Não tinha.** CLAUDE.md do serviço registrava isso como decisão consciente (nenhum uso até então). | Adicionado `ioredis` (`^5.10.1`, mesma versão dos outros 3), `src/lib/redis.ts` (mesmo padrão `lazyConnect + maxRetriesPerRequest: 3` dos demais), `REDIS_URL` obrigatório em `src/config/env.ts`. |

Para wealth-service especificamente, a conectividade em cada ambiente:

- **Produção** (`docker/docker-compose.prod.yml`): o serviço já herda
  `REDIS_URL: redis://redis:6379` do bloco `x-backend-env` (todo serviço
  "backend" herda essa env, wealth-service incluído) e já está na rede
  `backend` (`networks: [edge, backend]`), a mesma do container `redis`
  (`networks: [backend]`). Só faltava o serviço realmente usar essa env e
  ter `depends_on: redis: { condition: service_healthy }` para a ordem de
  subida — adicionado neste commit. Nenhuma mudança de rede foi necessária.
- **Deploy avulso do serviço** (`wealth-service/docker-compose.yml`, usado
  fora do compose de produção completo): adicionado
  `REDIS_URL: redis://financas-redis:6379`, mesmo padrão já usado por
  core-finance-service e ai-service nesse mesmo arquivo de compose.
- **Dev local** (`npm run dev` contra a infra de `docker/docker-compose.yml`):
  `REDIS_URL=redis://localhost:6379` em `.env.example`, mesmo valor que os
  outros três serviços já usam localmente.
- **Integração** (`podman-compose.integration.yml` + `.env.integration`):
  adicionado serviço `redis:7-alpine` na porta `6380` (mesma porta que
  core-finance-service e ai-service já usam nos seus próprios composes de
  integração — não há conflito porque os testes de integração rodam um
  serviço por vez, conforme instruído) e `REDIS_URL=redis://localhost:6380`.
- **Testes unitários** (Jest): `REDIS_URL=redis://localhost:6379` em
  `jest.setup.ts` (só para satisfazer o `env.ts`; o Redis real nunca é usado
  nos testes unitários, que mockam `./redis`).

## Comportamento quando o Redis está indisponível (pergunta obrigatória do plano) — decisão e justificativa

**Escolha: falha aberta (fail-open).** Se `redis.get` rejeitar (erro de
conexão, timeout, etc.), `isUserRevoked` captura o erro, loga um aviso
(silenciado em `NODE_ENV=test`, mesmo padrão já usado em `redis.ts` e
`billing-service.client.ts` da base) e retorna `false` — a requisição segue
normalmente, como se a checagem de revogação não existisse.

Motivos:

1. **Isto é uma camada extra, não o único controle de acesso.** A defesa
   primária contra uso indevido do token já é a expiração curta do JWT
   (15 min) mais a marca `revoked` dos refresh tokens (isso já funcionava
   antes desta fase). A checagem de revogação fecha a janela residual de até
   15 min descrita no achado 7 — ela é uma redução de um risco Alto já
   *limitado no tempo*, não um controle sem o qual o sistema fica aberto.
2. **Custo de falhar fechado é desproporcional.** Falhar fechado (401 sempre
   que o Redis está fora do ar) transformaria uma dependência secundária
   (cache) em uma dependência rígida do caminho de leitura/escrita financeira
   dos três serviços — inclusive wealth-service, que não tinha Redis até
   agora. Uma instabilidade do Redis (ex.: restart, rede, manutenção) faria
   *todo usuário legítimo* perder acesso a extratos, investimentos e
   insights, em vez de afetar só quem foi excluído nos últimos 15 minutos.
   Para um app de finanças pessoais isto é uma troca ruim: o pior caso de
   fail-open é idêntico ao que o pentest já classificou como Alto-porém-
   -limitado; o pior caso de fail-closed é uma indisponibilidade total
   induzida por uma peça de infraestrutura que, para wealth-service, nem
   existia antes desta correção.
3. **Consistência com o padrão já existente na base.** `redis.ts` em todos os
   serviços já loga e segue (`redis.on('error', ...)`) em vez de derrubar o
   processo; o `billing-service.client.ts` do core-finance-service já é uma
   dependência síncrona de Redis+HTTP no caminho de autorização de feature
   gate sem timeout dedicado além do `maxRetriesPerRequest: 3` do cliente
   ioredis — a checagem de revogação reaproveita exatamente esse mesmo
   cliente e a mesma politica de retry, não inventa um mecanismo novo.

Trade-off registrado explicitamente (para o checklist de reteste e para
quem revisar depois): com o Redis fora do ar, uma conta excluída
*durante* a janela de indisponibilidade mantém acesso de leitura/escrita
pelos até 15 minutos de vida do access token — exatamente o comportamento
pré-existente ao achado 7, não uma regressão nova.

## TDD — RED antes da implementação

RED do core-finance-service (primeiro serviço implementado; os demais
seguiram o mesmo padrão RED→GREEN, com saída de mesmo formato):

```
FAIL src/middlewares/verify-jwt.test.ts
  src/middlewares/verify-jwt.test.ts:6:31 - error TS2307: Cannot find module '../lib/token-revocation'
FAIL src/lib/token-revocation.test.ts
  src/lib/token-revocation.test.ts:6:47 - error TS2307: Cannot find module './token-revocation'
Test Suites: 2 failed, 2 total
```

Após implementar `src/lib/token-revocation.ts` e o hook em `verifyJWT`:

```
PASS src/middlewares/verify-jwt.test.ts
PASS src/lib/token-revocation.test.ts
Test Suites: 2 passed, 2 total
Tests: 7 passed, 7 total
```

Mesma sequência (RED com `TS2307`/`Cannot find module` → GREEN) para
ai-service, wealth-service e para o par
`token-revocation.test.ts` + `privacy.service.more.test.ts` de auth-service.
Testes de integração cobrem o fim-a-fim descrito no requisito: conta ativa
segue 200; conta com a marca `revoked_user:{userId}` no Redis recebe 401 em
core-finance-service, wealth-service e ai-service; DELETE /me em auth-service
grava a marca com TTL > 0 e ≤ 900s.

## Verificação por serviço

| Serviço | Unit | Typecheck | Coverage (thresholds) | Integração |
|---|---|---|---|---|
| core-finance-service | 388 passed | OK | 98.8/92.58/97.98/99.61 (≥90 todos) | 10 suites, 97 passed |
| ai-service | 208 passed | OK | 99.32/92.28/95/99.46 (branches ≥80 exigido) | 5 suites, 29 passed |
| wealth-service | 146 passed | OK | 98.01/83.89*/98.07/97.98 (threshold local só cobre stmts/funcs/lines, todos ≥90) | 5 suites, 37 passed |
| auth-service | 223 passed | OK | 98.92/93.05/100/98.89 (≥90 todos) | 6 suites, 43 passed |

\* wealth-service não define threshold de `branches` em `jest.config.js`
(só `statements`/`functions`/`lines`); o número é informativo, não é gate.

Todas as suítes de integração rodaram isoladas (Podman, uma de cada vez, via
Git Bash) e os containers de integração foram desmontados automaticamente
(`podman compose down -v` no `trap EXIT` de cada script) ao final de cada
rodada; `podman ps -a` antes/depois confirma que só os containers do stack de
dev permanecem — nenhum container de dev foi tocado.

## Arquivos alterados por commit

- `e314ff1 fix(core-finance-service): ...`
  - novo `src/lib/token-revocation.ts` + teste
  - `src/middlewares/verify-jwt.ts` (+teste) — chama `isUserRevoked`
  - novo `src/test/integration/token-revocation.test.ts`
- `7f03b7c fix(ai-service): ...` — mesma estrutura, usando `createServiceLogger`
  para o warn de fail-open (padrão já existente em `ai-service/src/lib/redis.ts`).
- `34856e7 fix(wealth-service): ...`
  - novo `src/lib/redis.ts`, `src/lib/token-revocation.ts` (+testes)
  - `src/config/env.ts` (`REDIS_URL` obrigatório), `jest.setup.ts`
  - `src/middlewares/verify-jwt.ts` (+teste)
  - `src/test/integration/helpers/runtime.ts` (connect/flushdb/disconnect do
    Redis, espelhando core-finance-service) + novo
    `src/test/integration/token-revocation.test.ts`
  - `.env.example`, `docker-compose.yml`, `podman-compose.integration.yml`,
    `.env.integration`
  - `docker/docker-compose.prod.yml` — `depends_on.redis` para wealth-service
  - `package.json`/`package-lock.json` — dependência `ioredis@^5.10.1`
- `619d6f1 fix(auth-service): ...`
  - novo `src/lib/token-revocation.ts` (+teste) — `revokeUser`,
    `ACCESS_TOKEN_TTL_SECONDS`
  - `src/modules/privacy/privacy.service.ts` (+teste) — chama `revokeUser` no
    `deleteMe`
  - `src/app.ts` — assina o JWT com `ACCESS_TOKEN_TTL_SECONDS` em vez do
    literal `'15m'`
  - `src/test/integration/privacy-lgpd.test.ts` — nova asserção de que
    `DELETE /me` grava a chave no Redis com TTL válido

## Desvios em relação ao plano

Nenhum desvio funcional. Uma decisão de design não estava explícita no plano
e foi tomada aqui (registrada acima, conforme pedido): usar
`ACCESS_TOKEN_TTL_SECONDS` como constante compartilhada entre a assinatura do
JWT (`app.ts`) e o TTL da marca de revogação, em vez de duplicar o valor
`900`/`'15m'` em dois lugares — decisão de manutenibilidade, sem mudança de
comportamento observável.

## Pendências para a verificação final da Fase 4 (fora deste item)

- Reteste ao vivo do achado 7 contra o stack local recriado (checklist do
  plano) ainda não foi executado nesta sessão — ficou restrito aos testes
  automatizados descritos acima.
- Atualização do `RELATORIO.md` do pentest marcando o achado 7 como corrigido
  fica para a rodada de consolidação final da Fase 4 (o plano trata isso na
  seção "Verificação", não item por item).
