# Fase 6 — Infra e gateway + lote final — Report

Base: `334d797`. Executado em sessão única (com uma retomada após corte por
limite de sessão), sem subagentes, conforme instrução.

## Commits (base 334d797, em ordem)

1. `7a36f40` fix(finwise-hub,admin-hub): add security headers to SPA nginx configs (achado 8)
2. `53b8ab8` fix(docker): fail gateway start in prod when trusted-proxy config is unacknowledged (achado 15/3)
3. `b80c801` chore(docker): pin base images to digests (achado 4)
4. `a5d8ae8` chore(docker): remove dead SERVICE_TOKEN and fix stale docs (achado 4)
5. `24147d3` fix(notification-service): correct EXPOSE/HEALTHCHECK port to 3006 (achado 5)
6. `93f2472` fix(ci): pin actionlint install to a fixed release with checksum (achado 6)
7. `cc5c8ee` fix(billing-service,wealth-service): refuse CORS_ORIGIN=* in production (achado 7)
8. `97d096e` fix(billing-service): narrow /internal/subscriptions/:id/family issuer allowlist (Fase 2 minor, lote final)
9. `32f5879` test(ai-service): add positive-path coverage for GET /internal/categorize/stats (Fase 2 minor, lote final)
10. `6b25c63` test(auth-service): assert access token lifetime is 900s (Fase 4B minor, lote final)
11. `38e2553` fix(admin-service): refuse the default admin seed password alone in production (achado 1 minor, lote final)

Working tree clean at HEAD.

## What was done

**SPA security headers** — `finwise-hub/nginx.conf` and `admin-hub/nginx.conf`
now send CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy`, and HSTS. CSP derived from what each build actually loads
(self-hosted script/style, Google Fonts stylesheet, `data:`/`blob:` for
finwise-hub's avatar and upload preview, same-origin `/api`/`/admin` in prod).

**GATEWAY_TRUSTED_PROXIES** — the prod gateway container now refuses to start
if the list is empty and `GATEWAY_NO_TRUSTED_PROXIES=true` wasn't set,
turning "no LB in front" into an explicit choice instead of a silent default.
Documented in `docs/ci-cd.md`.

**Digest pinning** — all 9 backend + 2 frontend Dockerfiles, plus
postgres/redis/nginx in `docker/docker-compose.yml` and
`docker-compose.prod.yml`, pinned to the current digest of the tag in use
(tag kept as a comment). Resolved via the Docker Hub registry API and
cross-checked with `podman images --digests`.

**Dead SERVICE_TOKEN** — removed from `docker-compose.prod.yml` (was
deploy-blocking via `:?` but unread by any service). Also fixed the root and
3 per-service `AGENTS.md`, plus ~19 `.claude/{agents,commands,skills}` files
that still described it as the live mechanism instead of the internal JWT
(`INTERNAL_JWT_SECRET`) — left historical docs (pentest report, dated plans)
untouched.

**notification-service Dockerfile** — `EXPOSE`/`HEALTHCHECK` corrected from
3003 to 3006.

**actionlint** — replaced `curl | bash` from actionlint's `main` branch with
a pinned release (v1.7.12) verified against its published sha256 before
extracting, mirroring the Gitleaks step.

**CORS allowlist (billing/wealth)** — `@fastify/cors` treats `"*"` inside an
origin array as a global wildcard by design, so the guardrail is at boot:
`env.ts` in both services now refuses to start when `NODE_ENV=production`
and `CORS_ORIGIN` is/includes `*`, forcing an explicit allowlist (same
fail-safe-at-boot pattern as `RATE_LIMIT_DISABLED`/`GATEWAY_TRUSTED_PROXIES`).
`/webhooks/payments` is unaffected (server-to-server, no `Origin` header).

**Lote final (parked minors from Fases 2/4B/1):**
- billing `/internal/subscriptions/:id/family` now has its own narrower
  allowlist (`core-finance-service`, `wealth-service`) instead of sharing
  `/features`'s (which included `ai-service`, which never calls `/family`).
- `ai-service` `/internal/categorize/stats` gained a 200 positive test
  (previously only 401/403 were covered).
- `auth-service` gained a regression test asserting the signed access token's
  `exp - iat` is exactly 900s.
- `admin-service`'s seed guard now refuses the default password alone in
  production, not just the exact default email+password pair.

## Verification

- SPA headers: `nginx -t` in a throwaway `nginx:1.27-alpine` container for
  both configs; built and served the finwise-hub image on `:18080`, confirmed
  all six headers via `curl -sI` and that every asset the page loads is
  same-origin.
- Gateway trusted-proxy guard: exercised all three shell paths (empty+no ack
  → exit 1, empty+ack → starts, real CIDRs → starts) in a throwaway
  `alpine:3` container; validated both compose files' YAML with `python -c
  yaml.safe_load`.
- Digest pins: built `finwise-hub` (multi-stage node+nginx-unprivileged) and
  `auth-service` (node build+release) with podman; both resolve and build.
  Also rebuilt `notification-service` after the port fix.
- actionlint: ran the pinned-download-plus-checksum script end to end in a
  throwaway `ubuntu:24.04` container against the real `.github/workflows/`;
  checksum passed, actionlint ran clean.
- Per touched service: `npx tsc --noEmit` clean and `npm run test:coverage`
  green — billing-service 332/29 suites (98.64/93.41/98.88/99.18), wealth-service
  156/23 suites (97.73/84.3/97.22/97.7, pre-existing branch gap untouched),
  ai-service 213/31 suites, auth-service 242/33 suites, admin-service 153/21
  suites.
- No dev-stack containers were recreated; only throwaway `podman run --rm`
  containers were used, all removed after use.

## Concerns / not done

- **Per-service integration composes** (`*/podman-compose.integration.yml`)
  still use `postgres:16-alpine`/`redis:7-alpine` by tag, not digest. The
  pentest's achado 4 evidence enumerated the 9 service + 2 frontend
  Dockerfiles and the shared `docker/docker-compose*.yml` only; these CI-only
  test harnesses (also using `wiremock/wiremock` and `axllent/mailpit`)
  weren't in that enumeration. Left unpinned to stay within the achado's
  scope and avoid re-running every service's integration suite against a
  digest I couldn't verify wasn't already cached differently in CI. Flagging
  for a follow-up if the team wants full parity.
- Cosmetic logging items from the parked list (wealth-service log level in
  `integration-test`, `console.warn` vs. structured logger in Fase 4B) were
  skipped per the task's explicit instruction.
- Did not touch `docs/security/pentest-2026-09-26/RELATORIO.md` (marking
  achados as fixed) or project memory — out of scope for this report per the
  task; flagging in case the coordinator wants that done as a follow-up.

Report path: `C:\Users\mario\projetos\financas\.claude\worktrees\fix-pentest-2026-09-26\.superpowers\sdd\vamos-pensar-no-escopo-typed-clover\fase-6-report.md`

## Rodada 1 (correção pós-review)

Base: `0a6b4ca` (Fases 5/Ruling P11 já haviam sido mergeadas na branch nesse
meio-tempo por outro trabalho; não foram tocadas/desfeitas aqui).

Commits: `a15b656`, `8264df9`, `a915910`.

1. **Crítico — herança de `add_header` no nginx.** Confirmado: `location =
   /index.html` (admin-hub) e a location de assets estáticos (ambos os apps)
   declaravam seu próprio `add_header` (Cache-Control), o que faz o nginx
   deixar de herdar qualquer `add_header` do bloco `server` — exatamente o
   alvo do fallback de SPA via `try_files`. Corrigido movendo os cabeçalhos
   de segurança para um snippet compartilhado (`security-headers.conf`,
   novo arquivo em cada app, copiado pela imagem) e incluído explicitamente
   (`include`) em **toda** location de ambos os `nginx.conf`, não só no
   nível do server. Verificado com `nginx -t` (containers `nginx:1.27-alpine`
   throwaway) e depois construindo e servindo as duas imagens em portas
   avulsas (18081 finwise-hub, 18082 admin-hub): `curl -sI` confirmou os 5
   cabeçalhos em `/`, numa rota profunda (`/transactions`, `/plans`), em
   `/index.html` direto e num asset com hash — a combinação exata que
   estava quebrada. `docker` build de ambas as imagens ok.
2. **Importante — formato de digest para o Dependabot.** A tag voltou para a
   própria linha `FROM`/`image:` (`node:22-alpine@sha256:...`,
   `nginxinc/nginx-unprivileged:alpine@sha256:...`,
   `postgres:16-alpine@sha256:...` etc.), removendo os comentários
   `# tag` isolados, nos 9 Dockerfiles de backend, nos 2 de frontend e nos
   composes (`docker-compose.yml`, `docker-compose.prod.yml`). Nenhum
   digest mudou, só o formato da referência. Validado: YAML dos dois
   composes; rebuild de `auth-service`, `notification-service`,
   `finwise-hub` e `admin-hub` com podman.
3. **Importante — docs de `SERVICE_TOKEN` desatualizadas.** Os 6 arquivos
   apontados pelo revisor (`security-review.md` de billing/wealth/
   notification/ai/auth + `wealth-service/.claude/agents/ops-reviewer.md`)
   foram corrigidos para descrever o JWT interno
   (`INTERNAL_JWT_SECRET`, claims `iss`/`aud`/`exp`, `verifyServiceToken`/
   `requireInternalIssuer`), no mesmo padrão já usado em
   `core-finance-service`. Regrep de `SERVICE_TOKEN` no repo inteiro depois
   da correção: só sobram os comentários de migração em `*/src/lib/
   internal-jwt.ts` (histórico correto) e documentos datados (relatório do
   pentest, planos em `docs/superpowers/`, `RELATORIO_ARQUITETURA_SISTEMA.md`)
   — nenhum arquivo `.claude`, `AGENTS.md` ou `CLAUDE.md` restante.

Nenhuma mudança das Fases 5/Ruling P11 (362fef3..0a6b4ca) foi tocada ou
desfeita.
