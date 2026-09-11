# Decisoes de Arquitetura

Mantenha este arquivo curto. Ele captura decisoes duradouras que nao sao obvias a partir do codigo-fonte.

Decisoes aceitas:

- Estilo do backend: monolito modular. Extraia services apenas quando pressao de produto ou escala justificar.
- Transporte: REST JSON sobre Fastify, documentado atraves de OpenAPI e Swagger a partir de schemas de rota Zod.
- Validacao: Zod nas fronteiras de rota e parse explicito em controllers e services quando chamados fora do ciclo de vida do Fastify.
- Persistencia: PostgreSQL atraves do Prisma. Dados do usuario devem ser escopados por `userId`.
- Valores monetarios: usar `Decimal` do Prisma na persistencia e converter explicitamente nas fronteiras da API.
- Auth: access tokens JWT emitidos pelo backend e refresh tokens com hash.
- IA: rotear toda chamada de modelo pelo `AIAdapter`; Gemini e o primario e Ollama e o fallback.
- Observabilidade: logs estruturados Pino, correlation IDs, `/health` e `/metrics`.
- Trabalho de longa duracao: uploads, parsing e fluxos caros de IA devem migrar para processamento assincrono com fila.
- Contrato de importacao categorizada: `/invoices/parse` retorna nomes e IDs de categoria e subcategoria; `/transactions/bulk` exige `categoryId` e `subCategoryId`; nomes ficam como apresentacao e revisao, nao como contrato de persistencia.
- Governanca de agentes: `AGENTS.md` e `CLAUDE.md` sao entrypoints finos; a camada procedural canonica fica em `.claude/` e a memoria duravel fica em `.agents/project/`.
- Padrao de codigo: novos desenvolvimentos devem seguir Clean Code e SOLID de forma pragmatica, com controllers finos, services coesos, dependencias explicitas e sem abstracoes especulativas.

Higiene de decisoes:

- Prefira atualizar a skill relevante em `.claude/skills/` quando a decisao for procedural.
- Prefira atualizar o command em `.claude/commands/` quando a decisao criar um padrao de revisao repetivel.
- Prefira atualizar `roadmap.md` quando a decisao criar divida tecnica pendente.
- Codigo-fonte e a verdade operacional quando a documentacao estiver desatualizada.
