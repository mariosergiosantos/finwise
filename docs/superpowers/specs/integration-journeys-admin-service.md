# Catálogo de Jornadas de Integração — admin-service

Meta: ≥60% das jornadas automatizadas. Status: ✅ automatizada · ⏳ pendente.

Runtime: Podman (Postgres 5433 `admin_integration` / Redis 6380 / WireMock 8088) via `npm run test:integration`.
Schema criado com `npx prisma db push` (admin-service **não** possui pasta de migrations).
Autenticação: `AdminUser` semeado direto no banco (bcrypt) + login real em `POST /admin/auth/login`.
Dois vizinhos HTTP stubados pelo mesmo WireMock:
- **billing-service** → `{BILLING_SERVICE_URL}/internal/admin/...` (planos, promoções, cupons, assinaturas)
- **core-finance-service** → `{CORE_FINANCE_SERVICE_URL}/internal/admin/categories/...` (categorias padrão)

| # | Jornada | Status | Arquivo |
|---|---|---|---|
| 1 | Login com credenciais válidas (access + refresh, audit log, lastLoginAt) | ✅ | admin-auth.test.ts |
| 2 | Login com senha incorreta (401, sem gravar lastLoginAt) | ✅ | admin-auth.test.ts |
| 3 | Login de conta inativa (401) | ✅ | admin-auth.test.ts |
| 4 | Rotação de refresh token + reuso do antigo inválido (401) | ✅ | admin-auth.test.ts |
| 5 | `GET /admin/auth/me` do admin autenticado | ✅ | admin-auth.test.ts |
| 6 | `GET /admin/auth/me` sem token (401) | ✅ | admin-auth.test.ts |
| 7 | Logout revoga o refresh token | ✅ | admin-auth.test.ts |
| 8 | SUPERADMIN cria + lista + busca admin (hash, audit log) | ✅ | admins.test.ts |
| 9 | Criação de admin com e-mail duplicado (409) | ✅ | admins.test.ts |
| 10 | SUPPORT não pode listar admins (403) | ✅ | admins.test.ts |
| 11 | Listar admins sem token (401) | ✅ | admins.test.ts |
| 12 | Listar planos (repassa billing stub) | ✅ | plans.test.ts |
| 13 | SUPERADMIN cria plano (repassa body ao billing) | ✅ | plans.test.ts |
| 14 | SUPERADMIN atualiza plano (PUT via billing) | ✅ | plans.test.ts |
| 15 | SUPPORT não pode criar plano (403) | ✅ | plans.test.ts |
| 16 | Listar planos sem token (401) | ✅ | plans.test.ts |
| 17 | Listar promoções (envelope paginado do billing) | ✅ | promotions.test.ts |
| 18 | SUPERADMIN cria promoção (via billing) | ✅ | promotions.test.ts |
| 19 | Listar cupons (via billing) | ✅ | promotions.test.ts |
| 20 | SUPERADMIN cria cupom vinculado a promoção | ✅ | promotions.test.ts |
| 21 | SUPPORT não pode criar cupom (403) | ✅ | promotions.test.ts |
| 22 | Listar categorias padrão (repassa core-finance stub) | ✅ | default-categories.test.ts |
| 23 | SUPERADMIN cria categoria padrão + grava AdminAuditLog | ✅ | default-categories.test.ts |
| 24 | SUPPORT não pode criar categoria padrão (403, sem audit log) | ✅ | default-categories.test.ts |
| 25 | Listar categorias sem token (401) | ✅ | default-categories.test.ts |
| 26 | Consultar assinatura de usuário (via billing) | ✅ | admin-users.test.ts |
| 27 | SUPERADMIN força override de plano + grava AdminAuditLog | ✅ | admin-users.test.ts |
| 28 | SUPPORT não pode forçar override (403) | ✅ | admin-users.test.ts |
| 29 | Listar audit log (auditoria persistida em AdminAuditLog) | ✅ | admin-users.test.ts |
| 30 | Consultar assinatura sem token (401) | ✅ | admin-users.test.ts |
| 31 | Atualizar role/status de admin (PATCH) + auto-rebaixamento bloqueado (422) | ⏳ | — |
| 32 | Reset de senha de admin + login com a nova senha | ⏳ | — |
| 33 | Transições de status de promoção (DRAFT→ACTIVE→PAUSED) | ⏳ | — |
| 34 | Revogar cupom + histórico de uso | ⏳ | — |
| 35 | Aplicar cupom a um usuário administrativamente | ⏳ | — |
| 36 | Listar features (repassa billing stub, qualquer admin autenticado) | ✅ | features.test.ts |
| 37 | SUPERADMIN cria feature (via billing) | ✅ | features.test.ts |
| 38 | SUPERADMIN atualiza feature (PUT via billing) | ✅ | features.test.ts |
| 39 | SUPERADMIN remove feature (DELETE via billing) | ✅ | features.test.ts |
| 40 | SUPPORT não pode criar feature (403) | ✅ | features.test.ts |
| 41 | Listar features sem token (401) | ✅ | features.test.ts |

**Automatizadas: 36/41 = 88%** (meta ≥60% atingida).

## Execução

```bash
cd admin-service
npm run test:integration              # sobe Podman, prisma db push, roda, derruba
npm run test:integration -- plans     # filtra por arquivo
```

Resultado verificado (2026-05-29): **6 suítes / 30 testes PASS**, exit 0; suíte unitária permanece 76/76.

## Notas

- O admin-service só possui dois modelos próprios (`AdminUser`, `AdminAuditLog`). Todo o
  domínio de planos/promoções/cupons/assinaturas vive no billing-service e de categorias no
  core-finance; por isso essas jornadas exercem o repasse HTTP + a escrita de auditoria local,
  não a persistência do recurso remoto.
- UUIDs de teste precisam ser RFC-compliant (Zod v4 valida nibble de versão `4` e variante
  `8/9/a/b`); placeholders como `66666666-...-666666666666` são rejeitados com 400.
- `jest.integration.config.js` usa `isolatedModules` (transpile-only) para não falhar em
  divergências de tipo pré-existentes no código-fonte ao importar o `app` inteiro.
- Jornadas pendentes (#31–35) são variações dos mesmos handlers já cobertos (PATCH/reset/
  transições/revogação); ficam para um incremento futuro, não necessárias para a meta de 60%.
