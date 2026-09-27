# Fase 5 — Rate limit e NODE_ENV (achado 13) — Relatório

## Escopo executado

1. Desacoplar o bypass do rate limit de `NODE_ENV` nos serviços que checavam
   `NODE_ENV === 'integration-test'` diretamente no `allowList` do
   `@fastify/rate-limit`.
2. Trava de login por conta (Redis) em `auth-service` e `admin-service`.
3. Atualizar os composes/scripts de integração e E2E para o novo opt-in.

## Design

### Flag: `RATE_LIMIT_DISABLED`

- Nome: `RATE_LIMIT_DISABLED` (boolean via `booleanFromEnv` preprocess, mesma
  convenção já usada em `billing-service`/`notification-service` para
  `PAYMENTS_ENABLED`/`SMS_ENABLED`). Default `false`.
- Cada `src/config/env.ts` recusa o boot (`safeParse` falha, `throw new
  Error('Invalid environment variables.')`) se `RATE_LIMIT_DISABLED=true` e
  `NODE_ENV=production` simultaneamente (via `superRefine`).
- `src/app.ts`: `allowList: env.RATE_LIMIT_DISABLED ? () => true : undefined`
  substitui `env.NODE_ENV === 'integration-test' ? () => true : undefined`.
  `NODE_ENV` continua existindo e sendo usado para outras finalidades (scripts,
  `.env.integration`, mensagens de log) — só o bypass do rate limit deixou de
  depender dele.

**Serviços tocados (6, não 5):** `auth-service`, `billing-service`,
`core-finance-service`, `ai-service`, `notification-service` e
**`wealth-service`**. O plano original citava "5 serviços", mas o achado 14b
(commit `2f680e5`, já mergeado) replicou o mesmo padrão `NODE_ENV ===
'integration-test'` em `wealth-service/src/app.ts` ao dar rate limit por rota
a esse serviço — então ele carrega exatamente o mesmo residual e entrou no
mesmo tratamento. `admin-service` **não** entrou: seu `env.ts` nem aceita
`'integration-test'` no enum de `NODE_ENV` (só `development|test|production`)
e seu bypass usa `NODE_ENV === 'test'`, um mecanismo diferente, pré-existente,
fora do texto do achado 13. Não criei `RATE_LIMIT_DISABLED` nele.

### Compose/scripts — como o E2E e a integração optam

- `*/docker-compose.yml` (6 serviços): `NODE_ENV: ${E2E_NODE_ENV:-production}`
  (já existia, exceto em `wealth-service`, que tinha `NODE_ENV: production`
  fixo — corrigido) + nova linha `RATE_LIMIT_DISABLED:
  ${RATE_LIMIT_DISABLED:-false}`. Decisão: duas variáveis de ambiente do host
  distintas (`E2E_NODE_ENV` e `RATE_LIMIT_DISABLED`), não uma derivada da
  outra via interpolação `${VAR:+...}` do compose — mais explícito e robusto
  entre versões de `podman compose`/`docker-compose`.
- `*/.env.integration` (6 serviços): `RATE_LIMIT_DISABLED=true` adicionado.
  Consumido via `source .env.integration` pelos `.sh` (auth, billing,
  core-finance, ai, wealth) e via leitura direta do arquivo pelo
  `test-integration-podman.js` do notification-service.
- `*/scripts/test-integration-podman.cmd` (Windows; 5 serviços que têm esse
  arquivo: auth, billing, core-finance, ai, wealth): `set
  RATE_LIMIT_DISABLED=true` adicionado, porque esses `.cmd` duplicam as
  variáveis em vez de carregar `.env.integration`.
- `notification-service/scripts/test-integration-podman.sh`: também duplica
  variáveis (não dá `source` no `.env.integration`) — `export
  RATE_LIMIT_DISABLED=true` adicionado ali também.
- `e2e/README.md` e `e2e/src/global-setup.ts`: atualizados para exigir as duas
  variáveis juntas (`E2E_NODE_ENV=integration-test` +
  `RATE_LIMIT_DISABLED=true`) nos 6 serviços, e para wealth-service não ser
  mais descrito como "sem limites de requisição" (isso mudou no achado 14b).

### Trava de login por conta

- `auth-service/src/lib/login-lockout.ts` e `admin-service/src/lib/login-lockout.ts`
  (implementações paralelas, mesmo desenho, chaves com prefixos diferentes —
  `login_fail:`/`login_lock:` vs `admin_login_fail:`/`admin_login_lock:` —
  porque o Redis é a mesma instância compartilhada entre todos os serviços por
  design, e um e-mail de admin igual a um de usuário final colidiria sem o
  prefixo).
- Limiares (iguais nos dois serviços):
  - `LOGIN_LOCKOUT_THRESHOLD = 5` falhas disparam a trava.
  - `LOGIN_LOCKOUT_WINDOW_SECONDS = 900` (15 min) — janela em que as falhas se
    acumulam (TTL do contador, redefinido só na 1ª falha da janela).
  - `LOGIN_LOCKOUT_BASE_SECONDS = 60` (1 min) — duração da 1ª trava.
  - Progressão: a cada novo bloco de 5 falhas (5, 10, 15, ...) a duração
    dobra: `min(60 * 2^(tier-1), 1800)`, teto de 30 min
    (`LOGIN_LOCKOUT_MAX_SECONDS`).
- Contador por `email` normalizado (`trim().toLowerCase()`), **não** por IP —
  é essa a defesa contra credential stuffing distribuído que o achado 13 pedia
  (rate limit por IP já existe e continua).
- Checado no `AuthController.login`/`AdminAuthController.login` **antes** de
  tocar no banco/bcrypt: retorna `429` com header `Retry-After: <segundos>`.
- Fail-open: qualquer erro do Redis (registrar falha, consultar trava, limpar
  contador) é engolido e logado como warning — nunca bloqueia nem libera login
  por conta própria. Mesmo trade-off já adotado em `token-revocation.ts`
  (achado 7): disponibilidade antes de uma defesa em profundidade adicional.
- Reset do contador/trava em todo login bem-sucedido.

## TDD — RED antes de cada implementação

Para cada arquivo novo/campo novo escrevi o teste primeiro e capturei o RED:

- `auth-service/src/config/env.test.ts` — RED: `TS2339: Property
  'RATE_LIMIT_DISABLED' does not exist...` (3 asserts falhando por erro de
  compilação do teste).
- `auth-service/src/lib/login-lockout.test.ts` — RED: `TS2307: Cannot find
  module './login-lockout'`.
- `auth-service/src/modules/auth/auth.controller.test.ts` (3 testes novos) —
  RED: 3 failed / 7 passed (`registerLoginFailure`/`clearLoginFailures`/
  `reply.header` nunca chamados).
- `billing-service`, `core-finance-service`, `ai-service` `env.test.ts` — RED
  idêntico ao de auth (erro de compilação por propriedade inexistente).
- `notification-service/src/config/env.test.ts` (acrescentado ao arquivo
  existente) — RED igual.
- `wealth-service/src/config/env.test.ts` (acrescentado) — RED: 4 testes
  falhando (2 por `toBe(false)` recebendo `undefined`, 1 por não lançar onde
  devia, 1 por não bater `NODE_ENV`).
- `admin-service/src/lib/login-lockout.test.ts` — RED: `TS2307: Cannot find
  module './login-lockout'`.
- `admin-service/src/modules/admin-auth/admin-auth.controller.test.ts` (3
  testes novos) — RED: 3 failed / 4 passed.

Todos os REDs foram confirmados rodando `npx jest <arquivo>` antes de escrever
a implementação (reverti temporariamente `auth-service/src/config/env.ts` para
capturar o RED daquele arquivo específico, já que a edição e o teste tinham
sido feitos fora de ordem).

## Verificação por serviço

| Serviço | Unit (`jest`) | `test:coverage` | `typecheck` | `test:integration` |
|---|---|---|---|---|
| auth-service | 33 suites / 241 testes ✅ | 98.4 / 92.19 / 100 / 98.36 ✅ | ✅ | 7 suites / 46 testes ✅ |
| billing-service | 29 / 326 ✅ | 98.64 / 93.41 / 98.88 / 99.18 ✅ | ✅ | 8 / 75 ✅ |
| core-finance-service | 45 / 392 ✅ | 98.8 / 92.58 / 97.98 / 99.61 ✅ | ✅ | 10 / 97 ✅ |
| ai-service | 31 / 212 ✅ | 99.32 / 92.28 / 95 / 99.46 ✅ (branches ≥80% exigido) | ✅ | 5 / 29 ✅ |
| notification-service | 33 / 124 ✅ | 100 / 95.9 / 100 / 100 ✅ | ✅ | 2 / 6 ✅ (via `node scripts/test-integration-podman.js`, o script do `npm run test:integration`) |
| wealth-service | 23 / 153 ✅ | 97.72 / 83.88* / 97.19 / 97.69 ✅ | ✅ | 5 / 37 ✅ |
| admin-service | 21 / 151 ✅ | 97.52 / 90.2 / 94.82 / 97.67 ✅ | ✅ | 9 / 42 ✅ |

Ordem: statements / branches / functions / lines.
\* `wealth-service/jest.config.js` não define threshold de `branches`
globalmente (só `statements/functions/lines: 90`) — nenhuma correção feita
aqui, comportamento pré-existente do serviço.

`e2e`: dependências instaladas (`npm install`, faltavam); `npx tsc --noEmit`
✅ após a correção de `global-setup.ts`.

Integração rodada uma de cada vez, em Git Bash, via `bash
scripts/test-integration-podman.sh` (exceto notification-service, ver
desvio abaixo). `npm run lint` na raiz não foi solicitado nesta fase (não há
script de lint unificado na raiz do monorepo além dos scripts por serviço).

## Desvios

1. **`auth-service/src/app.test.ts` quebrou com a trava por conta.** O teste
   "conta o limite por cliente, não pelo IP do gateway" reusava o mesmo
   e-mail em 3 IPs diferentes para provar que o rate limit é por IP. Com a
   trava por conta, o e-mail ficava bloqueado independente do IP a partir da
   5ª falha, e o assert "outro IP não herda o bloqueio" passou a falhar
   (recebia 429 pela trava de conta, não pelo rate limit de IP). Corrigi
   mockando `./lib/login-lockout` nesse teste (que já tem cobertura dedicada
   em `login-lockout.test.ts` e no teste de integração real) — não alterei a
   lógica de produção. Documentado no corpo do commit
   `44a46d2`.
2. **Descoberta ao rodar `bash notification-service/scripts/test-integration-podman.sh`
   diretamente:** esse `.sh` duplica variáveis de ambiente em vez de dar
   `source .env.integration` (diferente dos outros 5 serviços) e não inclui
   `SMS_ENABLED`/`WHATSAPP_ENABLED`/`TWILIO_*` — 3 testes de
   `notifications-sms-whatsapp.test.ts` falham por falta desses providers.
   **Pré-existente, não causado por esta fase** (só adicionei
   `RATE_LIMIT_DISABLED=true` a esse arquivo). `npm run test:integration`
   (que o CI e este relatório usam) chama
   `scripts/test-integration-podman.js`, que lê `.env.integration`
   corretamente e passa 100% — confirmado. Registrando para uma limpeza
   futura do `.sh`, fora do escopo do achado 13.
3. **`wealth-service` recebeu 2 correções extras**, pedidas pelo coordenador
   após revisão, na mesma mudança:
   - `docker-compose.yml` tinha `NODE_ENV: production` fixo (sem opt-in de
     E2E nenhum) — alinhado ao padrão dos outros 5 serviços.
   - `scripts/test-integration-podman.cmd` (Windows) ainda fixava
     `NODE_ENV=test` inline, dessincronizado do `.env.integration` (que já
     usava `integration-test`) — alinhado para `integration-test`.

## Verificação ao vivo (retest do achado)

Não recriei o stack local completo via Podman para os 6 serviços simultaneamente
(fora do escopo desta fase — feito por `test:integration` isolado por serviço,
que já exercita o mecanismo real de `RATE_LIMIT_DISABLED` contra Postgres/Redis
reais). O retest end-to-end contra o stack de dev completo (gateway `:9000`)
fica para a rodada de verificação final do plano inteiro, junto dos demais
achados das fases 1-4.

## Commits (ordem cronológica)

1. `f53a93d` fix(auth-service): decouple rate limit bypass from NODE_ENV
2. `44a46d2` fix(auth-service): add per-account login lockout via Redis
3. `7c57ed9` fix(billing-service): decouple rate limit bypass from NODE_ENV
4. `1d58032` fix(core-finance-service): decouple rate limit bypass from NODE_ENV
5. `53859d5` fix(ai-service): decouple rate limit bypass from NODE_ENV
6. `a185dac` fix(notification-service): decouple rate limit bypass from NODE_ENV
7. `7fd1ee1` fix(wealth-service): decouple rate limit bypass from NODE_ENV and fix E2E opt-in
8. `262a008` fix(admin-service): add per-account login lockout via Redis
9. `334d797` docs(e2e): document RATE_LIMIT_DISABLED opt-in and wealth-service E2E variables

## Rodada 1 (fix round, Ruling P11)

Base: HEAD após a Fase 6 (`38e2553`), retomando depois porque as duas fases
mexem em `admin-service`. Implementados os 4 itens exatamente como escritos
em `progress.md`.

### Item 1 — Lockout do admin só conta credencial inválida

`AdminAuthController.login` tinha um `catch` genérico: qualquer erro vindo de
`adminAuthService.login` (inclusive falhas de infra **depois** da senha já
validada — `adminPrisma.adminUser.update` de `lastLoginAt`, `redis.set` do
refresh token, `logAdminAction`) incrementava o contador da trava por conta.
`admin-auth.service.ts` agora exporta `InvalidAdminCredentialsError` (statusCode
401), lançada só nos dois caminhos de credencial inválida (admin
inexistente/inativo, senha errada) — o mesmo espírito do resultado
discriminado que `auth-service/auth.service.ts` já usava
(`{ invalidCredentials: true } | { accountDeleted: true } | {...}`). O
controller só chama `registerAdminLoginFailure` quando `error instanceof
InvalidAdminCredentialsError`; qualquer outro erro apenas propaga.
**TDD:** RED confirmado (`TS2305: Module has no exported member
'InvalidAdminCredentialsError'`) antes de criar a classe; teste novo "NAO
registra falha por conta quando o erro ocorre apos autenticar (infra)" cobre
o caso pedido.

### Item 2 — `RATE_LIMIT_DISABLED` também no admin-service

`admin-service` era o único dos 7 serviços fora do mecanismo criado na
primeira rodada (usava `NODE_ENV === 'test'` direto no `allowList`).
`src/config/env.ts` ganhou o mesmo campo `RATE_LIMIT_DISABLED` (default
`false`) com o mesmo `superRefine` que recusa `true` + `NODE_ENV=production`
— só que aqui, diferente dos outros 6, `env.ts` já usava
`console.error` + `process.exit(1)` em vez de `throw`, e o teste novo
(`env.test.ts`, arquivo que não existia) mocka `process.exit` para não
encerrar o worker do Jest. `app.ts` trocou `env.NODE_ENV === 'test'` por
`env.RATE_LIMIT_DISABLED`. `.env.integration` e
`scripts/test-integration-podman.cmd` passam a setar o flag para a suíte de
integração não quebrar (o `.sh` já dá `source .env.integration`).

Desvio pequeno encontrado ao mexer aqui: a frase do `e2e/README.md` sobre o
admin-service ("só aceita `NODE_ENV=test`, que desliga Redis e rate limit por
um mecanismo separado, não coberto pelo `RATE_LIMIT_DISABLED`") ficou falsa
com essa mudança. Corrigida para descrever a realidade: o
`docker-compose.yml` do admin não aceita override de `NODE_ENV` (fixo em
`production`) e o rate limit de login fica ligado de propósito no container
de E2E — `e2e/src/lib/admin.ts` já contorna isso cacheando um único login por
execução, então nada no fluxo de E2E dependia do bypass antigo.

### Item 3 — Trade-off do lockout documentado

Acrescentado aos dois `login-lockout.ts` (auth e admin) e à seção do achado
13 em `docs/security/pentest-2026-09-26/RELATORIO.md`: uma trava por conta é,
por natureza, um vetor de negação de serviço. Aceito com as mitigações já
existentes — teto de 30 min (nunca bloqueio permanente), rate limit por IP
ainda ativo em paralelo, sem enumeração de conta (a mesma trava dispara tanto
para e-mail inexistente quanto para senha errada de conta real, porque
`registerLoginFailure`/`registerAdminLoginFailure` são chamados nos dois
casos). Mitigação futura registrada em backlog: e-mail ao dono da conta
quando a trava disparar, e CAPTCHA após N falhas. Mudança só de comentários e
documentação — nenhum teste novo, nenhum comportamento alterado.

### Item 4 — Comentário obsoleto no wealth-service

O comentário do campo `NODE_ENV` em `wealth-service/src/config/env.ts` ainda
dizia que `'integration-test'` "desativa o allowList do rate limit" — verdade
até o commit `7fd1ee1` da primeira rodada, que moveu esse bypass para
`RATE_LIMIT_DISABLED`. Reescrito para apontar para o comentário de
`RATE_LIMIT_DISABLED`. Comentário apenas, sem mudança de comportamento.

### Commits da Rodada 1

1. `362fef3` fix(admin-service): count login lockout failures only for invalid credentials (Ruling P11 item 1)
2. `729bed4` fix(admin-service): give admin the same RATE_LIMIT_DISABLED flag as the other 6 services (Ruling P11 item 2)
3. `ee9d36b` docs(auth-service,admin-service): document login-lockout DoS trade-off (Ruling P11 item 3)
4. `0a6b4ca` fix(wealth-service): correct obsolete NODE_ENV comment in env.ts (Ruling P11 item 4)

### Verificação da Rodada 1

| Serviço | Unit | `typecheck` | `test:coverage` | `test:integration` |
|---|---|---|---|---|
| admin-service | 22 suites / 158 testes ✅ | ✅ | 97.54/90.15/94.87/97.7 ✅ | 9 suites / 42 testes ✅ (2 rodadas, sem hang; ~4-12s cada) |
| auth-service | 1 suite / 11 testes ✅ (`login-lockout.test.ts`, mudança e comentario) | ✅ | não recoletada (mudanca so de comentario; suite completa ja confirmada verde na rodada anterior) | não re-rodada (sem mudanca de comportamento) |
| wealth-service | 1 suite / 9 testes ✅ (`env.test.ts`, mudanca de comentario) | ✅ | não recoletada (idem) | não re-rodada (idem) |

`admin-service` recebeu a verificação completa (é onde houve mudança de
comportamento real: items 1 e 2). `auth-service` e `wealth-service` só
mudaram comentários/documentação nesta rodada (items 3 e 4) — reduzi a
verificação a typecheck + a suíte unitária diretamente afetada pelo arquivo
tocado, em vez de repetir coverage/integração inteiros sem mudança de
comportamento para justificar.

### Sobre o hangup relatado no despacho anterior

O coordenador relatou 10 min sem output rodando a integração do admin-service.
Re-executei duas vezes nesta rodada (`bash scripts/test-integration-podman.sh`)
com timeout explícito: ambas terminaram em 4-12s, 9/9 suítes verdes, sem
containers órfãos e sem hang. Não identifiquei causa residual — a suspeita mais
provável é que o agente anterior tenha travado por limite de sessão/timeout do
harness no meio da chamada (não por TTL real do lockout: os testes de
integração do lockout usam contagem de tentativas, não `sleep`/espera de TTL).
