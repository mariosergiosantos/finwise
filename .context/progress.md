# progress.md — Estado do Projeto (FinWise Hub Backend)

> Última atualização: 2026-04-14. Revisar manualmente conforme o projeto avançar.

---

## 🔧 Alterações recentes não comitadas

> Estas alterações foram identificadas no workspace e ainda não estão comitadas.

- Em progresso: correção de testes unitários de controladores e padronização de mocks compartidos.
- Novos mocks de teste criados:
  - `src/test/mocks/supabase.mock.ts`
  - `src/test/mocks/fastify.mock.ts`
  - `src/test/mocks/ai-adapter.mock.ts`
- Testes de controlador atualizados:
  - `src/modules/analytics/analytics.controller.test.ts`
  - `src/modules/auth/auth.controller.test.ts`
  - `src/modules/financings/financing.controller.test.ts`
  - `src/modules/investments/investment.controller.test.ts`
  - `src/modules/invoices/invoice.controller.test.ts`
  - `src/modules/transactions/transaction.controller.test.ts`
- Ajustes de implementação relacionados a IA e Supabase:
  - `src/lib/ai-adapter.ts`
  - `src/lib/ollama.ts`
  - `src/modules/analytics/analytics.service.ts`
  - `src/modules/invoices/invoice.parser.service.ts`
  - `src/modules/transactions/transactions.ai.service.ts`
- Arquivos de configuração adicionados ou modificados:
  - `.aiexclude`
  - `.env.test`
  - `.vscode/tasks.json`
  - `jest.config.js`
  - `jest.setup.ts`
  - `package-lock.json`
  - `package.json`
  - `tsconfig.json`
  - `tsconfig.test.json`

---

## ✅ Funcionalidades Implementadas

### Infraestrutura
- [x] Fastify configurado com CORS, JWT, Multipart
- [x] Validação de variáveis de ambiente via Zod (falha no boot se inválidas)
- [x] Sistema de logging estruturado (Pino) com logger global e contextualizado por serviço
- [x] Decorator `@Logged` para injeção automática de logger em classes de serviço
- [x] Middleware `requestLogger` (loga todas as requisições com method, url, status, tempo)
- [x] Middleware `logContext` (correlationId, userId por requisição)
- [x] `errorHandler` global (400 para validação, 500 para erros genéricos)
- [x] Health check endpoint (`GET /health`)
- [x] Build TypeScript configurado (`tsc → ./build`)
- [x] Dev runner com hot reload (`tsx watch`)

### Autenticação (`/auth`)
- [x] `POST /auth/register` — Cria usuário com senha hasheada (argon2)
- [x] `POST /auth/login` — Valida credenciais e retorna JWT
- [x] Middleware `verifyJWT` — Valida token via Supabase Auth, injeta `request.user`

### Transações (`/transactions`)
- [x] `GET /transactions` — Listagem paginada com filtros (`category_id`, `status`)
- [x] `POST /transactions/upload` — Upload de fatura (PDF/CSV) com pipeline híbrido:
  - [x] Parser determinístico por regex (InvoiceParserService) — suporte a Nubank, Inter, Itaú
  - [x] Fallback para IA (TransactionAIService) quando regex falha
  - [x] Categorização em lote via AI Adapter
  - [x] Persistência automática no banco
- [x] `GET /transactions/stats` — Estatísticas do mês (income, expenses, burn rate)

### Faturas (`/invoices`)
- [x] `POST /invoices/parse` — Parse sem persistência (preview para o usuário)
- [x] Suporte a PDF (pdf-parse) e CSV (multi-formato: `,`, `;`, `\t`)
- [x] Parsing de datas em múltiplos formatos (DD/MM/YYYY, DD/MM, YYYY-MM-DD)
- [x] Parsing de valores monetários BR e US

### Analytics / BI (`/analytics`)
- [x] `GET /analytics/financial-rule` — Regra 50-30-20 (Essenciais / Lifestyle / Financeiro)
- [x] `GET /analytics/subscriptions` — SaaS Hunter (detecta recorrências ~30 dias nos últimos 90 dias)
- [x] `GET /analytics/budget-variance` — Orçado vs. Realizado por categoria
- [x] `GET /analytics/ai-insights` — Lê insights persistidos
- [x] `POST /analytics/ai-insights/generate` — Gera novos insights via IA com base em todos os dados

### Investimentos (`/investments`)
- [x] CRUD completo (list, getById, create, update, delete)
- [x] `GET /investments/summary` — Totais, rentabilidade e breakdown por tipo de investimento
- [x] Paginação e filtros (`type`, `status`)

### Financiamentos (`/financings`)
- [x] CRUD completo (list, getById, create, update, delete)
- [x] `GET /financings/summary` — Total de dívida, parcelas restantes, breakdown por tipo
- [x] `POST /financings/:id/pay` — Registra pagamento de parcela (atualiza `installments_paid`, `outstanding_amount`, muda status para `paid_off` quando quitado)
- [x] Paginação e filtros (`type`, `status`)

### Integrações de IA
- [x] `AIAdapter` com fallback chain: Gemini → Ollama
- [x] `TransactionAIService` — Extração e categorização de transações via IA
- [x] `AnalyticsService.generateAIInsights` — Geração de insights financeiros personalizados

---

## 🔶 Melhorias Identificadas / Dívidas Técnicas

### Alta Prioridade
- [ ] **Validação de schemas nas rotas**: Controllers usam `request.body as any` — adicionar JSON Schema do Fastify ou `zod-to-json-schema` para validação automática no request lifecycle.
- [ ] **Retry e circuit breaker no AIAdapter**: Hoje falha imediatamente ao esgotar providers. Implementar lógica de retry com backoff.
- [ ] **Autenticação dual (inconsistência)**: `auth.controller.ts` usa `reply.jwtSign` (token Fastify) mas `verifyJWT` usa `supabase.auth.getUser`. Isso implica que o fluxo de registro/login local pode não funcionar com `verifyJWT`. Alinhar para que o login retorne o token do Supabase Auth.

### Média Prioridade
- [ ] **Testes automatizados**: Não há nenhuma suite de testes (unit, integration). Adicionar Vitest ou Jest.
- [ ] **Sanitização de inputs nos controllers**: Sem proteção explícita contra valores inesperados em campos `body.*` (ex: SQL injection via Supabase client params — mitigado pelo ORM, mas bom ter Zod).
- [ ] **Rate limiting**: Sem proteção contra abuso nas rotas públicas (`/auth/register`, `/auth/login`) e nas rotas de IA.
- [ ] **Paginação nos filtros de analytics**: `getSaaSHunter` carrega todos os registros dos últimos 90 dias sem paginação — pode ser pesado para usuários com muitas transações.
- [ ] **Categorias hardcoded**: O mapeamento da regra 50-30-20 usa categorias fixas em português. Deveria ser configurável por usuário ou baseado nas categorias da tabela `categories`.

### Baixa Prioridade
- [ ] **Documentação de API (OpenAPI/Swagger)**: Adicionar `@fastify/swagger` para gerar documentação automática.
- [ ] **`tsconfig.json` sem `experimentalDecorators`**: O decorator `@Logged` usa a implementação manual (não usa `reflect-metadata`), mas vale validar compatibilidade com TypeScript 6.
- [ ] **`crypto.ts` lê `ENCRYPTION_KEY` fora do `env.ts`**: Acessa `process.env.ENCRYPTION_KEY` diretamente com fallback hardcoded `'01234567890123456789012345678901'`. Deveria importar `env.ENCRYPTION_KEY`.
- [ ] **Módulo `users` ausente**: Não há endpoints para perfil do usuário (GET/PUT /users/me). Apenas registro/login estão implementados.
- [ ] **`test-pdf.js` na raiz**: Arquivo de teste manual esquecido na raiz do projeto. Mover para `/tmp` ou remover.

---

## 🚀 Funcionalidades Futuras Planejadas

- [ ] **Módulo de Orçamento (Budgets)**: CRUD para definição de limites por categoria (tabela `budgets` já existe no banco, usada pelo budget-variance).
- [ ] **Módulo de Metas Financeiras**: Controle de objetivos de economia a longo prazo.
- [ ] **Notificações / Alertas**: Notificar quando orçamento for ultrapassado ou assinatura for detectada.
- [ ] **Exportação de dados**: Relatórios em PDF/CSV para download.
- [ ] **Multi-moeda**: Suporte a mais moedas além do BRL (campo `currency` já existe em `users`).
- [ ] **Webhooks Supabase**: Processar eventos do banco de forma assíncrona (ex: categorizar automaticamente novas transações inseridas manualmente).
- [ ] **Dashboard consolidado endpoint**: Endpoint único que agrega stats de transactions + investments + financings para reduzir chamadas do frontend.
