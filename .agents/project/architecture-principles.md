# Princípios de Arquitetura

Use como referência concisa de arquitetura. Prefira o código-fonte quando este arquivo e a implementação divergirem.

Decisões principais:

- Runtime: Node.js com TypeScript no modo strict.
- Framework HTTP: Fastify.
- Validação: Zod com `fastify-type-provider-zod`.
- Persistência: PostgreSQL através do Prisma.
- Cache/estado volátil: Redis somente para cache, estado de sessão ou suporte a workflows em background.
- Estilo de arquitetura: monólito modular por domínio de negócio.
- Estilo de API: REST JSON com OpenAPI/Swagger gerado a partir dos schemas de rota.
- Observabilidade: logs estruturados Pino, correlation ID, métricas Prometheus em `/metrics`.
- Segurança: autenticação JWT, validação estrita de input, headers Helmet, nenhum secret commitado.
- IA: Gemini como primário com fallback para Ollama através do `AIAdapter`.
- Containers: Docker para empacotamento de runtime; Docker Compose para dependências locais.
- Gate de qualidade CI: build e testes devem permanecer alinhados com `package.json` e `jest.config.js`.

Fronteira de módulo:

- Rotas são declarações de transporte.
- Controllers tratam preocupações HTTP.
- Services contêm regras de negócio e coordenação externa.
- Adapters/providers compartilhados ficam em `src/lib`.

Regras operacionais:

- Não usar clientes de provedores diretamente dos módulos.
- Não usar `console.log/error/warn` no código da aplicação; use logging estruturado.
- Mantenha secrets no ambiente ou gerenciador de secrets, nunca no controle de versão.

Regra de desvio:

- Se uma mudança quebra intencionalmente esses princípios, documente o motivo em uma nota estilo ADR/RFC antes de implementar mudanças estruturais amplas.
