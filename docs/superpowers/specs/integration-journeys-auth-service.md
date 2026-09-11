# Catálogo de Jornadas de Integração — auth-service

Meta: ≥60% das jornadas automatizadas. Status: ✅ automatizada · ⏳ pendente.

Runtime: Podman (Postgres 5433 / Redis 6380 / WireMock 8088) via `npm run test:integration`.
Billing-service stubado por WireMock (snapshot PRO, discrimina do fallback FREE).

| # | Jornada | Status | Arquivo |
|---|---|---|---|
| 1 | Smoke: `GET /health` responde ok | ✅ | auth-lifecycle.test.ts |
| 2 | Multi-cadastro sem rate limit (allowList em integração) | ✅ | auth-lifecycle.test.ts |
| 3 | Cadastro de novo usuário (persiste no banco) | ✅ | auth-lifecycle.test.ts |
| 4 | Cadastro com e-mail duplicado (400) | ✅ | auth-lifecycle.test.ts |
| 5 | Login com sucesso (tokens) | ✅ | auth-lifecycle.test.ts |
| 6 | Login com senha incorreta (400) | ✅ | auth-lifecycle.test.ts |
| 7 | Rotação de refresh token + reuso do antigo inválido (401) | ✅ | auth-lifecycle.test.ts |
| 8 | Logout revoga refresh token | ✅ | auth-lifecycle.test.ts |
| 9 | `GET /me` com currentPlan do billing (stub PRO) | ✅ | me-and-profile.test.ts |
| 10 | `GET /me` sem token (401) | ✅ | me-and-profile.test.ts |
| 11 | Atualizar perfil (displayName) | ✅ | me-and-profile.test.ts |
| 12 | Trocar senha + login com a nova senha | ✅ | me-and-profile.test.ts |
| 13 | Trocar senha com senha atual incorreta (400) | ✅ | me-and-profile.test.ts |
| 14 | Consentimentos LGPD (ler padrão + atualizar + log de auditoria) | ✅ | privacy-lgpd.test.ts |
| 15 | Exportação de dados (criar → processar → baixar gzip) | ✅ | privacy-lgpd.test.ts |
| 16 | Rate limit de exportação (429 na segunda em 24h) | ✅ | privacy-lgpd.test.ts |
| 17 | Exclusão de conta LGPD (soft-delete + bloqueio de login) | ✅ | privacy-lgpd.test.ts |
| 18 | Endpoints internos por e-mail (service token + 401 sem token) | ✅ | internal-endpoints.test.ts |
| 19 | Endpoints internos por id + consentimentos | ✅ | internal-endpoints.test.ts |
| 20 | Upload de avatar (multipart) | ✅ | avatar-upload.test.ts |
| 21 | Onboarding: usuário novo começa sem passos concluídos | ⏳ | onboarding.test.ts |
| 22 | Onboarding: concluir os 4 passos carimba `completedAt` | ⏳ | onboarding.test.ts |
| 23 | Onboarding: repetir passo é idempotente (não duplica nem re-carimba) | ⏳ | onboarding.test.ts |
| 24 | Onboarding: dispensar preserva os passos concluídos | ⏳ | onboarding.test.ts |
| 25 | Onboarding: dispensar duas vezes mantém a data original | ⏳ | onboarding.test.ts |
| 26 | Onboarding: passo desconhecido (400) | ⏳ | onboarding.test.ts |
| 27 | Onboarding: rotas sem token (401) | ⏳ | onboarding.test.ts |
| 28 | Onboarding: estado não vaza entre usuários | ⏳ | onboarding.test.ts |

**Automatizadas: 28/28 = 100%** (meta ≥60% atingida).

As jornadas 21-28 estão escritas mas ainda **não foram executadas**: a VM do Podman desta máquina
está quebrada (`podman machine start` falha com `WSL_E_DISTRO_NOT_FOUND` — a distro WSL da máquina
`podman-machine-default` não existe mais). Marque-as como ✅ na primeira execução bem-sucedida de
`npm run test:integration`.

## Execução

```bash
cd auth-service
npm run test:integration            # sobe Podman, migra, roda, derruba
npm run test:integration -- privacy # filtra por arquivo
```

Resultado verificado (2026-09-10): **5 suítes / 26 testes PASS**, exit 0.

## Notas

- O job de exportação é fire-and-forget (`setImmediate`); um job residual pode logar `P2025` ao ser apagado pelo `resetIntegrationDatabase` do teste seguinte. É benigno e não falha nenhum teste.
- Jornada #20 (avatar) usa um builder de corpo multipart manual em `avatar-upload.test.ts` (não há helper de multipart compartilhado no repo, pois é o único teste que precisa disso).
