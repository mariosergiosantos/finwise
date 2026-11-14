# Catálogo de Jornadas de Integração — ai-service

Meta: ≥60% das jornadas automatizadas. Status: ✅ automatizada · ⏳ pendente.

Runtime: Podman (Postgres 5433 / Redis 6380 / WireMock 8088) via `npm run test:integration`.
Vizinhos stubados por WireMock: billing (feature gate), auth (consentimento), core-finance (contexto de analytics).
Provedor de IA (LM Studio, API compatível com OpenAI: `POST /v1/chat/completions`) stubado no WireMock com respostas determinísticas por tipo de prompt (insights / categorização em lote / extração).

| # | Jornada | Status | Arquivo |
|---|---|---|---|
| 1 | `GET /health` responde ok | ✅ | financial-insights.test.ts |
| 2 | Categorização service-to-service (IA stubada) → resultados | ✅ | categorization.test.ts |
| 3 | Categorização popula o cache (TransactionCache) | ✅ | categorization.test.ts |
| 4 | Categorização sem service token → 401 | ✅ | categorization.test.ts |
| 5 | Extração de transações de texto (IA stubada) | ✅ | categorization.test.ts |
| 6 | Insights internos: gerar → persistir → listar (service token) | ✅ | financial-insights.test.ts |
| 7 | Insights internos sem service token → 401 | ✅ | financial-insights.test.ts |
| 8 | Insights públicos: gerar via JWT (contexto do core-finance stubado) | ✅ | financial-insights.test.ts |
| 9 | Insights públicos: listar via JWT | ✅ | financial-insights.test.ts |
| 10 | Listagem pública sem JWT → 401 | ✅ | financial-insights.test.ts |
| 11 | Feature gate negado (402 sem ai_categorization no plano) | ⏳ | — |
| 12 | Consumo de Redis Streams (workers async) | ✅ | redis-streams-workers.test.ts |

**Automatizadas: 11/12 = 92%** (meta ≥60% atingida).

Resultado verificado: **3 suítes / 11 testes PASS** (a jornada #1 e #3 estão agrupadas com outras nos arquivos), exit 0; unit 109/109.

Jornada #12: os workers (`categorization.worker.ts`/`insights.worker.ts`) ganharam um mecanismo
de parada (`stopping` flag + `stopCategorizationWorker`/`stopInsightsWorker`) para permitir
iniciá-los e pará-los dentro de um teste sem vazar entre suítes. O teste
`redis-streams-workers.test.ts` sobe o worker de categorização dentro do `it`, publica uma
mensagem em `ai.categorization_requests` via um client Redis de teste dedicado, faz polling em
`ai.categorization_results` até a entrada correspondente aparecer, e cobre também o caso de
mensagem malformada (ack'd e ignorada, sem publicar resultado).

## Pendências (fora da meta)
- #11 exige um stub de billing por-usuário retornando plano sem `ai_categorization` (a config atual libera para todos). Coberto por testes unitários do gate.
