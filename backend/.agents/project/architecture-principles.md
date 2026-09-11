# Principios de Arquitetura

Use como referencia concisa de arquitetura. Prefira o codigo-fonte quando este arquivo e a implementacao divergirem.

Decisoes principais:

- Runtime: Node.js com TypeScript no modo strict.
- Framework HTTP: Fastify.
- Validacao: Zod com `fastify-type-provider-zod`.
- Persistencia: PostgreSQL atraves do Prisma.
- Cache e estado volatil: Redis somente para cache, estado de sessao ou suporte a workflows em background.
- Estilo de arquitetura: monolito modular por dominio de negocio.
- Estilo de API: REST JSON com OpenAPI e Swagger gerado a partir dos schemas de rota.
- Observabilidade: logs estruturados Pino, correlation ID, metricas Prometheus em `/metrics`.
- Seguranca: autenticacao JWT, validacao estrita de input, headers Helmet, nenhum secret commitado.
- IA: Gemini como primario com fallback para Ollama atraves do `AIAdapter`.
- Containers: Docker para empacotamento de runtime; Docker Compose para dependencias locais.
- Gate de qualidade CI: build e testes devem permanecer alinhados com `package.json` e `jest.config.js`.

Fronteira de modulo:

- Rotas sao declaracoes de transporte.
- Controllers tratam preocupacoes HTTP.
- Services contem regras de negocio e coordenacao externa.
- Adapters e providers compartilhados ficam em `src/lib`.

Principios de engenharia para novo codigo:

- Clean Code e SOLID sao obrigatorios para novos desenvolvimentos de forma pragmatica.
- Controllers devem permanecer finos; nao concentre regra de negocio, acesso cruzado a dependencias e transformacoes extensas na camada HTTP.
- Services devem ter responsabilidade clara e um motivo principal para mudar.
- Dependencias, efeitos externos e regras de ownership devem ser explicitos no desenho do codigo.
- Prefira composicao e extracao pontual a hierarquias ou abstracoes especulativas.
- Use nomes claros, remova codigo morto e mantenha funcoes e blocos pequenos o suficiente para leitura rapida.

Regras operacionais:

- Nao usar clientes de provedores diretamente dos modulos.
- Nao usar `console.log/error/warn` no codigo da aplicacao; use logging estruturado.
- Mantenha secrets no ambiente ou gerenciador de secrets, nunca no controle de versao.

Regra de desvio:

- Se uma mudanca quebra intencionalmente esses principios, documente o motivo em uma nota estilo ADR ou RFC antes de implementar mudancas estruturais amplas.
