# Decisões de Arquitetura

Mantenha este arquivo curto. Ele captura decisões duradouras que não são óbvias a partir do código-fonte.

Decisões aceitas:

- Estilo do backend: monólito modular. Extraia services apenas quando pressão de produto ou escala justificar.
- Transporte: REST JSON sobre Fastify, documentado através de OpenAPI/Swagger a partir de schemas de rota Zod.
- Validação: Zod nas fronteiras de rota e parse explícito em controllers/services quando chamados fora do ciclo de vida do Fastify.
- Persistência: PostgreSQL através do Prisma. Dados do usuário devem ser escopados por `userId`.
- Valores monetários: usar `Decimal` do Prisma na persistência e converter explicitamente nas fronteiras da API.
- Auth: access tokens JWT emitidos pelo backend e refresh tokens com hash.
- IA: rotear toda chamada de modelo pelo `AIAdapter`; Gemini é o primário e Ollama é o fallback.
- Observabilidade: logs estruturados Pino, correlation IDs, `/health` e `/metrics`.
- Trabalho de longa duração: uploads, parsing e fluxos caros de IA devem migrar para processamento assíncrono com fila.
- Contrato de importação categorizada: `/invoices/parse` retorna nomes e IDs de categoria/subcategoria; `/transactions/bulk` exige `categoryId` e `subCategoryId`; nomes ficam como apresentação/revisão, não como contrato de persistência.

Higiene de decisões:

- Prefira atualizar o agente relevante em `.claude/agents/` quando a decisão for procedural.
- Prefira atualizar o command em `.claude/commands/` quando a decisão criar um padrão de revisão repetível.
- Prefira atualizar `roadmap.md` quando a decisão criar dívida técnica pendente.
- Código-fonte é a verdade operacional quando a documentação está desatualizada.
