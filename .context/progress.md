# progress.md — Estado do Projeto (FinWise Hub Backend)

> Última atualização: 2026-04-15. Revisar manualmente conforme o projeto avançar.

---

## 🔧 Alterações recentes não comitadas

> Estas alterações foram identificadas no workspace e ainda não estão comitadas.

- ✅ Refatoração final de validação de rotas com **Zod + Fastify Type Provider**.
- ✅ Suite de testes unitários de controladores completada e passando (79 testes).
- ✅ Padronização de mocks de teste (`supabase.mock`, `fastify.mock`, `ai-adapter.mock`).

---

## ✅ Funcionalidades Implementadas

### Infraestrutura
- [x] Fastify configurado com CORS, JWT, Multipart.
- [x] Validação de variáveis de ambiente via Zod (falha no boot se inválidas).
- [x] **Validação automática de rotas via Zod** (Proteção contra inputs inesperados).
- [x] Sistema de logging estruturado (Pino) com logger global e contextualizado por serviço.
- [x] Decorator `@Logged` para injeção automática de logger em classes de serviço.
- [x] Middleware `requestLogger` e `logContext`.
- [x] `errorHandler` global (400 para validação Zod, 500 para erros genéricos).
- [x] Health check endpoint (`GET /health`).
- [x] Build TypeScript configurado (`tsc → ./build`).
- [x] **Suite de Testes de Integração/Automatizados**: Implementada utilizando `app.inject()` para testar o ciclo completo das rotas.
- [x] **Expansão de Cobertura de Testes**: Cobertura majorada globalmente para **>85%** nas linhas de código (Faturas, Transações IA, Adaptadores).
- [x] **Pipeline de CI/CD (GitHub Actions)**: Configurado para rodar Unit + Integration tests automaticamente em cada commit.

### Autenticação (`/auth`)
- [x] `POST /auth/register` — Cria usuário com senha hasheada (Zod validated).
- [x] `POST /auth/login` — Valida credenciais e retorna JWT (Zod validated).
- [x] Middleware `verifyJWT` — Valida token via Supabase Auth, injeta `request.user`.

### Transações (`/transactions`)
- [x] `GET /transactions` — Listagem paginada com filtros (`category_id`, `status`).
- [x] `POST /transactions/upload` — Upload de fatura (PDF/CSV) com pipeline híbrido.
- [x] `GET /transactions/stats` — Estatísticas do mês (income, expenses, burn rate).

### Faturas (`/invoices`)
- [x] `POST /invoices/parse` — Parse sem persistência (preview para o usuário).
- [x] Suporte a PDF (pdf-parse) e CSV (multi-formato).

### Analytics / BI (`/analytics`)
- [x] `GET /analytics/financial-rule` — Regra 50-30-20 (Zod validated query).
- [x] `GET /analytics/subscriptions` — SaaS Hunter.
- [x] `GET /analytics/budget-variance` — Orçado vs. Realizado (Zod validated query).
- [x] `GET /analytics/ai-insights` — Lê insights persistidos.
- [x] `POST /analytics/ai-insights/generate` — Gera novos insights via IA.

### Investimentos (`/investments`)
- [x] CRUD completo (Zod validated).
- [x] `GET /investments/summary` — Totais e breakdown.

### Financiamentos (`/financings`)
- [x] CRUD completo (Zod validated).
- [x] `GET /financings/summary` — Total de dívida, parcelas restantes, breakdown por tipo.
- [x] `POST /financings/:id/pay` — Registra pagamento de parcela.

### Integrações de IA
- [x] `AIAdapter` com fallback chain: Gemini → Ollama.
- [x] `TransactionAIService` — Extração e categorização de transações via IA.
- [x] `AnalyticsService.generateAIInsights` — Geração de insights financeiros personalizados.

---

## 🔶 Melhorias Identificadas / Dívidas Técnicas

### Alta Prioridade
- [ ] **Retry e circuit breaker no AIAdapter**: Hoje falha imediatamente ao esgotar providers. Implementar lógica de retry com backoff.
- [ ] **Autenticação dual (inconsistência)**: `auth.controller.ts` usa JWT customizado, enquanto `verifyJWT` foca em tokens Supabase. Alinhar para consistência.

### Média Prioridade
- [x] **Rate limiting**: Proteção ativa contra abuso nas rotas públicas (`/auth/register`, `/auth/login`), nas rotas de geração de Insights de IA e no endpoint de processamento de extratos. Aplicando HTTP 429 nativamente.
- [ ] **Paginação nos filtros de analytics**: `getSaaSHunter` carrega todos os registros dos últimos 90 dias sem paginação — pode ser pesado.
- [ ] **Categorias hardcoded**: O mapeamento da regra 50-30-20 usa categorias fixas em português. Deveria ser dinâmico ou configurável.

### Baixa Prioridade
- [ ] **Documentação de API (OpenAPI/Swagger)**: Adicionar `@fastify/swagger` para gerar documentação automática.
- [ ] **Módulo `users` ausente**: Endpoints para perfil do usuário (GET/PUT /users/me).

---

## 🚀 Funcionalidades Futuras Planejadas

- [ ] **Módulo de Orçamento (Budgets)**: CRUD para definição de limites por categoria.
- [ ] **Módulo de Metas Financeiras**: Controle de objetivos de economia.
- [ ] **Notificações / Alertas**: Notificar quando orçamento for ultrapassado.
- [ ] **Exportação de dados** (PDF/CSV).
- [ ] **Dashboard consolidado endpoint**: Agregação de stats de transactions + investments + financings.
