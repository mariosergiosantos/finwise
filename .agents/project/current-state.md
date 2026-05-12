# Estado Atual

Este arquivo resume o estado do projeto para agentes. Verifique contra o código-fonte antes de confiar nos detalhes.

Áreas implementadas:

- App Fastify com CORS, Helmet, JWT, Multipart, Swagger, rate limit, métricas e health check.
- Validação de rotas Zod com `fastify-type-provider-zod`.
- Módulos backed por Prisma para auth, transações, notas fiscais, analytics, investimentos, financiamentos, orçamentos, categorias e arquivos importados.
- AIAdapter com Gemini e fallback para Ollama.
- Fluxos de categorização de transações e parsing de notas fiscais.
- Importação de faturas entrega categoria e subcategoria com nomes e IDs validados; persistência em bulk exige `categoryId` e `subCategoryId`.
- Orçamentos escopados por período, indexados por usuário, categoria, mês e ano.
- Testes unitários Jest e testes de integração com `app.inject()`.
- Meta operacional de 90% de cobertura registrada para fechamento de novas funcionalidades com validação via `npm run test:coverage`.
- Dockerfile e Docker Compose para PostgreSQL e Redis locais.
- Workflow de testes no GitHub Actions.
- OpenAPI/Swagger em `/docs`, métricas Prometheus em `/metrics` e health check em `/health`.
- Rate limiting por rota em caminhos sensíveis: públicos, de upload e de custo de IA.

Áreas de melhoria conhecidas:

- Adicionar comportamento de retry/backoff ou circuit breaker em torno dos provedores de IA.
- Considerar processamento assíncrono para uploads e trabalho caro de IA.
- Preferir agregação no lado do banco para relatórios de analytics de alto volume.
- Reduzir lógica financeira hardcoded de categorias onde existem categorias configuráveis pelo usuário.
