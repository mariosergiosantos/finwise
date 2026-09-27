# SDD ledger — plan: C:\Users\mario\.claude\plans\vamos-pensar-no-escopo-typed-clover.md

Correção dos achados do pentest 2026-09-26. Worktree `fix-pentest-2026-09-26`, base 5ef3b6d.
Relatório-fonte: `docs/security/pentest-2026-09-26/RELATORIO.md`. Fase 5 LGPD fora de escopo.

## Rulings
- Ruling P1: bug 12 tratado aqui (não na Fase 5), junto de goals/parentId, via helper `assertCategoryOwnedBy` (decisão do usuário).
- Ruling P2: abrangência Alto+Médio+Baixo; Baixo em lote final (decisão do usuário).
- Ruling P3: itens de staging/prod ganham trava no código onde dá + checklist (decisão do usuário).
- Ruling P4 (verificação ao vivo): permitida como no pentest — recriar containers de dev, contas de teste próprias, nada destrutivo, sem Stripe/Gemini reais.

## Scan de conflitos entre fases
- Fase 1 (core-finance: category-ownership, paginação) e Fase 3 (ai-service: cache) e Fase 4.4/4.5 (admin) e 4.6 (wealth) tocam serviços distintos → podem correr em paralelo.
- Fase 2 (iss allowlist) toca os 7 serviços incl. core-finance/ai/auth → NÃO rodar em paralelo com 1/3/4 nos mesmos arquivos de rota interna; sequenciar após 1 e 3, ou isolar por arquivo. Decisão: rodar Fase 2 sozinha (lote único) após as fases de serviço único.
- Fase 4.1 (revogação) toca verify-jwt de core/wealth/ai; Fase 2 também toca rotas internas desses serviços, mas arquivos diferentes (middleware vs verify-jwt) — ainda assim sequenciar para evitar conflito de merge.
- Fase 5 (RATE_LIMIT_DISABLED) toca env.ts/app.ts dos 5 serviços; sequenciar como lote único.
Decisão P5: executar em ondas — Onda A: Fase 1 (core-finance). Depois Fase 3 (ai), 4.4/4.5 (admin), 4.6 (wealth) podem paralelizar. Fase 2, Fase 4.1, Fase 5 e Fase 6 em série. Uma revisão por tarefa/lote.

## Instrução do usuário (2026-09-26): ao finalizar, fazer push (ele vai continuar remoto)
- Remote: `origin` = github.com/mariosergiosantos/finwise (acessível; credencial git OK; `gh` não logado). No início, origin/main = main local = 5ef3b6d.
- Sequência no fim: (1) uniformizar os trailers dos commits desta branch ANTES do push (msg-filter só nesta branch); (2) `git fetch origin` e checar se a origin/main andou (branches do Dependabot existem; o usuário pode ter mergeado algo) — se andou, rebase/merge e rodar as suítes de novo; (3) merge ff na main; (4) `git push origin main`; (5) remover o worktree e a branch local.

## PONTO DE RETOMADA (limite de uso atingido em 2026-09-26)
- Concluídas e revisadas: Fase 1, Fase 2, Fase 3 (incl. rodada 1), Fase 4B.
- Em andamento, deixada rodando: rodada 1 do 4A no finwise-hub (implementador a4ca0301431830a43). Ao retomar: `git log` para ver se entrou um commit `fix(finwise-hub)`; se sim, rodar a re-review escopada do 4A; se não, redespachar a rodada 1 conforme a Ruling P8.
- Falta: 4C (admin 4.4 e 4.5, wealth 4.6 e extensão da revogação ao billing), Fase 5 (RATE_LIMIT_DISABLED e trava de login por conta), Fase 6 (cabeçalhos de segurança na SPA, GATEWAY_TRUSTED_PROXIES, lote Baixo com os minors parked), revisão final da branch (opus), rodada de correção, reteste ao vivo, atualização do RELATORIO.md e da memória, uniformização dos trailers e push (ver a sequência acima).

## Retomada 2026-09-27
- Rodada 1 do 4A: DONE (b70dbf7, finwise-hub) — 467 testes, cobertura 77.4/80.12 (sem queda). Re-review escopada dispatched.
- Fase 4A: complete (a788d7b, f85dff8, b70dbf7; re-review Clean).
- Lote 4C: implementer DONE (a23e961 cookie admin, 3d5780d seed, 2f680e5 rate limit wealth, 583a277 revogação billing). billing 322/75, wealth 149/37, admin 133/39. Desvio: `.env.integration` do wealth trocou `NODE_ENV=test` por `integration-test`. Review dispatched (sonnet).
- Ruling P9: admin-service está abaixo do próprio limite de 90% (branches 88.04, funcs 89.9) em arquivos não tocados. O CI roda `test:coverage` para os projetos afetados e o push vai tocar o admin, então fechar a lacuna com testes agora. Implementador do 4C retomado (só testes). Custo se errado: nenhum além do tempo.
- Cobertura admin: DONE (8fb2cdb, só testes) — 97.56/91.3/94.49/97.73, `test:coverage` exit 0.
- 4C review: Needs fixes (1 Important). O `docker-compose.yml` do wealth tem `NODE_ENV: production` fixo, sem opt-in de E2E, e o e2e/README diz que o wealth "não tem limites". A, B e D foram verificados como corretos.
- Ruling P10: o Important e o minor do `.cmd` do wealth foram repassados ao implementador da Fase 5 (SendMessage), porque são o mesmo mecanismo de opt-in do rate limit que ela reescreve. Assim se evita edição concorrente. O 4C fecha quando a Fase 5 fechar esses dois pontos.
- Minors do 4C parked para o lote final:
  (a) o guard do seed só bloqueia quando e-mail E senha são os padrões; apertar para bloquear senha padrão sozinha em produção;
  (b) nível de log do wealth em integration-test — cosmético.
- Fase 5: DONE (9 commits, f53a93d..334d797, incl. docs(e2e)). Todos verdes. O admin ficou fora do flag novo, porque usa o bypass separado `NODE_ENV==='test'`. Review dispatched (sonnet), com foco na segurança do flag em prod, no lockout e no admin.
- Fase 5 review: Needs fixes (3 Important, 3 Minor).
- Ruling P11 — rodada 1 da Fase 5, retomando o implementador DEPOIS da Fase 6, porque as duas mexem no admin-service:
  (1) Lockout do admin: registrar falha só nos caminhos de credencial inválida (usuário inexistente, inativo, senha errada), como o auth faz com o resultado discriminado. Erros de infra depois da autenticação não contam. Teste: erro no Redis/DB depois da senha certa não incrementa o contador.
  (2) Admin recebe o mesmo `RATE_LIMIT_DISABLED` com `superRefine` que recusa o boot em production. O `allowList` do admin deixa de usar `NODE_ENV==='test'`. Os testes e as integrações do admin setam o flag.
  (3) DoS de lockout: aceito como trade-off e documentado — trava limitada a 30 min, limite por IP ainda ativo, sem enumeração de conta. Registrar no doc comment dos dois `login-lockout.ts`, no fase-5-report e no RELATORIO final. Mitigação futura em backlog: e-mail ao dono na trava e CAPTCHA.
  (4) Corrigir o comentário obsoleto do `NODE_ENV` em `wealth-service/src/config/env.ts`.
  Minor parked: duplicação entre os dois `login-lockout.ts` (dívida aceitável).
- Fase 6: DONE (11 commits, 7a36f40..38e2553): headers SPA, gateway trusted-proxy fail-safe, digests, SERVICE_TOKEN removido e docs corrigidos, porta 3006 do notification, pin do actionlint com checksum, CORS `*` recusado em prod (billing/wealth), /family estreitado, teste /categorize/stats, teste de TTL 900s, guard do seed apertado. Não pinados por digest: os composes de integração (CI) — backlog. Review dispatched (sonnet), foco em não quebrar prod/deploy.
- Fase 5 rodada 1: dispatched (implementador retomado, Ruling P11), em paralelo à review da Fase 6.
- Fase 5 rodada 1: DONE. Commits:
  - 362fef3 lockout do admin só em credencial inválida
  - 729bed4 admin com RATE_LIMIT_DISABLED
  - ee9d36b docs do trade-off
  - 0a6b4ca comentário do wealth
  Re-review escopada dispatched. Nota: o admin-service/docker-compose.yml segue sem opt-in de E2E (NODE_ENV fixo). O e2e já contorna isso com cache de token → backlog.
- Fase 6: complete (7a36f40..38e2553 + a15b656, 8264df9, a915910; re-review Clean).
- Revisão final: "With fixes" — 3 Critical, 5 Important, 7 Minor (final-review.md).
- Ruling P12 (escopo da rodada única de correção):
  - Corrigir agora:
    - C1: preflight em deploy-remote.sh + template do docs/ci-cd.md com nota de upgrade; junto, M2 (comparar com "true");
    - C2: incluir auth-service em SUBSCRIPTION_READERS (não em FAMILY_READERS) + teste 200 + regrep de TODOS os audiences contra as allowlists;
    - C3: redis_port 6380 do wealth no ci.yml;
    - I1: default de dev CORS_ORIGIN=http://localhost:8080 em billing/wealth;
    - I2: connect-src da CSP configurável por env no start do container, default 'self', com o compose de dev passando a origem da API;
    - I3: relaxar o schema de /internal/categorize, mantendo o userId UUID e a forma, sem max(200), sem min(1) em description e categories, com teste de contrato >200 itens;
    - I4: guard do seed depois do findUnique (idempotente) + README e .env.example do e2e com senha forte;
    - M1: REDIS_URL no .cmd do wealth;
    - M3: default ADMIN_REFRESH_TOKEN_TTL_DAYS=7;
    - M5: INCR+EXPIRE atômicos nos dois login-lockout.
  - I5 fica com o controlador: no RELATORIO, 2/3/4 como "parcial" e backlog de chaves por serviço (assimétricas).
  - Backlog: M4 (auditoria de linhas legadas com categoria alheia — exige query no banco real), M6 (DATABASE_URL placeholder), M7 (imagens de CI por tag).
  - Custo se errado: a rodada fica maior que o normal, mas cada item é pequeno.
- TODAS AS FASES COMPLETAS. Revisão final da branch (opus, 5ef3b6d..a915910, 48 commits) dispatched → final-review.md.
- Fase 5: complete (f53a93d..334d797 + 362fef3..0a6b4ca; re-review Clean). O 4C também fecha aqui: o opt-in de E2E do wealth foi resolvido pela Fase 5.
- Fase 6 review: Needs fixes.
  - Critical: `location = /index.html` do admin-hub com `add_header` próprio derruba os headers de segurança em todas as rotas profundas.
  - Important: formato de digest quebra o Dependabot (a tag tem que ficar na linha do FROM).
  - Important: 5 security-review.md + 1 ops-reviewer ainda citam SERVICE_TOKEN.
  - Minor: bloco de assets do finwise-hub com o mesmo padrão.
  Rodada 1 da Fase 6 dispatched (implementador retomado).
- Fase 6: o agente morreu por limite de sessão da API. Já tinha entrado: 7a36f40 (cabeçalhos das SPAs), 53b8ab8 (trava de proxy confiável no gateway), b80c801 (digests). A remoção do SERVICE_TOKEN ficou pela metade, com 24 arquivos não commitados (compose prod, docs, AGENTS, .claude). Agente retomado via SendMessage.
- Fase 6 (infra + lote final com os minors parked): dispatched (base 334d797, sonnet), report fase-6-report.md.
- Fase 5: o agente travou na integração do admin (watchdog de 600s). Já tinha 8 commits: f53a93d auth-flag, 44a46d2 auth-lockout, 7c57ed9 billing, 1d58032 core, 53859d5 ai, a185dac notification, 7fd1ee1 wealth (+ opt-in E2E), 262a008 admin-lockout. Árvore limpa, sem containers de integração órfãos. Agente retomado via SendMessage para terminar: integração do admin, flag do admin, e2e/README e report.
- Fase 5: primeiro despacho interrompido pelo controlador (prompt truncado, sem commits); redespachado (base 8fb2cdb, sonnet) apontando para a seção do plano; report fase-5-report.md. Roda em paralelo à review do 4C (read-only).
- Lote 4C (admin 4.4 + 4.5, wealth 4.6, revogação no billing): dispatched (base b70dbf7, sonnet), report fase-4c-report.md.

## Status
Fase 1 (1.1 categoria + 1.2 paginação): dispatched (base 5ef3b6d, sonnet), report fase-1-report.md.
Fase 1: implementer DONE (7f36c77, 98fad2a) apesar da sessão ter caído — 379 unit, cobertura 98.86/92.7/97.96/99.69, integração 95/95. Desvio: também validou `category.update` (parentId). Review dispatched (sonnet).
- Nota: trailer dos commits saiu "Claude Sonnet 5"; uniformizar para o trailer da sessão no fim da branch (msg-filter só nesta branch, não compartilhada).
Fase 1: complete (7f36c77, 98fad2a; review Approved). Minor parked: sem teste simétrico de "update sem parentId não consulta"; `internal-admin-categories` (admin, sistema) sem checagem de parentId — fora do escopo (rota interna admin).
Fase 3: implementer DONE (2a9932e) — 177 unit, cobertura 99.47/92.36/94.82/99.62, integração 27 (novo ai-cache-isolation). Migration 20260926190000 escrita à mão. Review dispatched (opus, foco na migration/rollback).
Fase 3 review: Needs fixes (0 Critical, 1 Important, 4 Minor).
- Ruling P6: aceitar o modo degradado no rollback — a imagem antiga, depois da migration, falha em silêncio ao gravar no cache (ON CONFLICT sem índice único; erro engolido pelo `.catch`) e volta a ler de forma global. Manter o índice antigo quebraria a imagem nova, e o hash salgado não resolve o CompanyIntelligence. Custo se estiver errado: num rollback, mais chamadas ao Gemini e o vazamento original de volta até um novo deploy.
- Rodada 1 da Fase 3 (retomar o mesmo implementador DEPOIS da Fase 2, que também mexe no ai-service):
  (a) corrigir o comentário do migration.sql e o report para descrever o modo degradado (a migration ainda não foi aplicada em banco compartilhado, então editar é seguro);
  (b) corrigir a afirmação de que o `cleanup()` roda e registrar como pendência uma migration de contract futura (DELETE WHERE user_id IS NULL + SET NOT NULL);
  (c) ligar o `categorizeSyncRequestSchema.safeParse` no `categorizeSyncHandler` (userId UUID, 400);
  (d) trocar o marcador do teste de integração 2 por um que só exista no prompt individual.
Fase 2: implementer DONE (0221e65 auth, bf5561f billing, 137edc4 core-finance, 337274b ai, d2b09b6 notification). Todos verdes: auth 197/34, billing 319/73, core 384/95, ai 200/27, notification 120/6. 3 rotas sem chamador ficaram restritas ao dono mais provável. Review dispatched (sonnet), com foco em não quebrar tráfego legítimo.
Fase 2: complete (review Approved; allowlists = chamadores reais, sem quebra). Minors parked p/ lote final: (1) billing `/internal/subscriptions/:id/family` aceita ai-service sem necessidade (só core-finance+wealth chamam) — apertar; (2) falta teste positivo 200 de `/categorize/stats`.
Fase 3 rodada 1: DONE (a4d8ba0) — 204 unit, cobertura 99.47/92.52/94.91/99.63, integração 27. Re-review escopada dispatched (sonnet).
- Ruling P7: Fase 4 em 3 lotes sequenciais — 4A auth (4.2 senha + 4.3 avatar); 4B revogação pós soft-delete (4.1: auth + core/ai/wealth); 4C admin (4.4 + 4.5) + wealth (4.6). Motivo: implementadores não rodam em paralelo no mesmo worktree.
Fase 3: complete (2a9932e + a4d8ba0; re-review Clean). Pendência registrada: migration de contract futura (DELETE user_id NULL + SET NOT NULL) no ai-service. Nota: core-finance chama categorize com lista vazia quando a extração falha → agora 400, mas o fallback do cliente devolve [] — sem mudança de comportamento.
Fase 4A: dispatched (base a4d8ba0, sonnet), report fase-4a-report.md.
Fase 4A: implementer DONE (a788d7b senha, f85dff8 avatar) — auth 220 unit, 99.55/94.11, integração 42. O finwise-hub não valida senha no cliente e ficou sem mudança. Review dispatched (sonnet), com foco em saber se o usuário vê a mensagem de erro do backend.
Fase 4A review: Needs fixes (1 Important de UX): uma senha fraca no cadastro mostra só o toast "Validation Error". O motivo está em `errors[].message`, mas o `finwise-hub/src/lib/api.ts` só lê `data.message`.
- Ruling P8: rodada 1 do 4A no finwise-hub, depois do 4B (implementador retomado):
  (1) quando `data.message === 'Validation Error'` e existir `data.errors[0].message`, o `ApiError` usa essa mensagem;
  (2) dica de regra de senha no formulário de cadastro (`Auth.tsx`): "mínimo 8 caracteres, com letra e número".
  Testes Vitest; a cobertura do finwise-hub não pode cair. O item 2 do review (o report não registrou admin-service) já foi verificado pelo revisor: admin-service tem min(8) próprio e não usa o register.
Fase 4B: implementer DONE (e314ff1 core, 7f03b7c ai, 34856e7 wealth, 619d6f1 auth). Chave `revoked_user:{userId}` com TTL = ACCESS_TOKEN_TTL_SECONDS (900 s, agora fonte única também para o `expiresIn` do JWT). O wealth ganhou Redis. Se o Redis falhar, a checagem é pulada (fail-open). Todos os serviços verdes. Review dispatched (sonnet).
Fase 4B: complete (review Approved). Minors parked:
  (1) teste de que `exp - iat` = 900 no auth (regressão de unidade do `expiresIn`) — entra no lote final;
  (2) graceful shutdown do Redis em wealth, core e auth — backlog, lacuna pré-existente;
  (3) logs de `console.warn` vs logger estruturado — cosmético;
  (4) CONFIRMADO: o billing-service valida o JWT do usuário via `app.authenticate` (billing.routes.ts e payments.routes.ts). A revogação da 4.1 precisa ser estendida ao billing: adicionar o check `revoked_user:{sub}` no `authenticate` do `billing-service/src/app.ts`. Encaixar no lote 4C. (Nota original: o billing-service serve rotas com JWT de usuário (/subscriptions/me etc.) e ficou fora da 4.1 — ver se o token revogado ainda passa lá.
Fase 4A rodada 1 (finwise-hub UX): dispatched, retomando o implementador do 4A. Roda em paralelo à review do 4B (arquivos distintos).
Fase 4B: primeiro despacho interrompido pelo controlador (prompt truncado, sem commits); redespachado (base f85dff8, sonnet) apontando para a seção 4.1 do plano. O implementador decide a conexão Redis do wealth e o comportamento se o Redis cair, e registra as duas escolhas no report.
Fase 3 rodada 1: dispatched (a mesma implementadora foi retomada; base d2b09b6).
Fase 2 (allowlist de iss): dispatched (base 2a9932e, sonnet), report fase-2-report.md — implementador deriva a allowlist dos chamadores reais.
Fase 3 (cache IA por userId): dispatched (base 98fad2a, sonnet), report fase-3-report.md — em paralelo à revisão da Fase 1 (serviços distintos).
- Retomada 2026-09-27 (sessão 3): final-review.md não existia (revisor anterior não terminou). Revisão final redespachada (opus, pacote review-5ef3b6d..a915910.diff) → final-review.md.
- Revisão final despachada (opus, agente a69584451db0edc4c).
- git fetch 2026-09-27: origin/main == 5ef3b6d (não andou; só branches novas do Dependabot).
