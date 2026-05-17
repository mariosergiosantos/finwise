# CLAUDE.md

Orientações para o Claude Code ao trabalhar neste repositório de backend.

## Visão Geral do Projeto

API REST Fastify 5 com TypeScript, PostgreSQL via Prisma, validação Zod, testes Jest e funcionalidades de IA através do Gemini com fallback para Ollama.

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros, registro de rotas.
- `src/server.ts` - Bootstrap HTTP.
- `src/modules/` - Módulos de domínio.
- `src/lib/` - Infraestrutura compartilhada: Prisma, AI adapter, logger, crypto, schemas, cache, file parser.
- `src/config/env.ts` - Validação de variáveis de ambiente na inicialização.
- `prisma/schema.prisma` - Schema do banco de dados.
- `src/test/mocks/` - Mocks Jest compartilhados.
- `src/modules/privacy/` - Módulo LGPD: consentimentos, exportação de dados e exclusão de conta (art. 18).

## Comandos

```bash
npm run dev              # Inicia o servidor de desenvolvimento com tsx watch
npm run build            # Compila TypeScript para ./build
npm start                # Executa o build de produção

npm test                 # Executa testes unitários dos módulos
npm run test:integration # Executa testes de integração
npm run test:all         # Executa todos os testes
npm run test:watch       # Modo watch
npm run test:coverage    # Relatório de cobertura; use ao fechar nova funcionalidade

npx prisma migrate dev   # Aplica migrações de desenvolvimento
npx prisma generate      # Regenera o cliente Prisma após mudanças no schema
npx prisma studio        # Abre o Prisma Studio
```

Os thresholds de cobertura estão definidos em `jest.config.js`. Não os duplique aqui.

## Sub-agentes Especialistas

Os agentes em `.claude/agents/` são descobertos e acionados automaticamente pelo Claude Code conforme o contexto da tarefa:

| Agente | Quando acionar |
|---|---|
| `backend-implementer` | Criar ou modificar rotas, controllers, schemas, services em `src/modules` ou `src/lib` |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest e integração, cobertura |
| `security-reviewer` | Mudanças em auth, JWT, uploads, rate limits, logs, variáveis de ambiente, LGPD/privacidade |
| `data-prisma-reviewer` | Schema Prisma, migrações, queries, relações, índices |
| `ai-workflow-reviewer` | Prompts de IA, AIAdapter, parsing de JSON, categorização, insights |
| `import-workflow-reviewer` | Upload, parsing de NF, CSV/PDF, importação de transações |
| `finance-domain-reviewer` | Cálculos financeiros, analytics, orçamentos, investimentos |
| `ops-reviewer` | CI/CD, Docker, health checks, métricas, dependências |
| `architecture-governance-reviewer` | CLAUDE.md, ADR/RFC, roadmap, estrutura `.claude/agents` |

## Slash Commands

| Comando | Quando usar |
|---|---|
| `/pre-commit` | Antes de finalizar ou commitar mudanças |
| `/api-endpoint-review` | Ao adicionar ou alterar um endpoint |
| `/ai-feature-review` | Ao adicionar ou alterar um fluxo de IA |
| `/file-import-review` | Ao alterar upload, parser ou importação de transações |
| `/finance-domain-review` | Ao alterar analytics, orçamentos ou lógica monetária |
| `/operational-change-review` | Ao alterar CI, Docker, scripts ou dependências |
| `/context-governance-review` | Ao alterar agentes, commands ou CLAUDE.md |

## Regras de Arquitetura

Os módulos ficam em `src/modules/<domain>/` e geralmente seguem:

```text
<domain>.routes.ts
<domain>.controller.ts
<domain>.schema.ts
<domain>.service.ts
<domain>.controller.test.ts
<domain>.service.test.ts
```

Convenções locais:

- Rotas declaram hooks Fastify, schemas Zod, metadados OpenAPI e handlers de controller.
- Controllers tratam preocupações HTTP: parse do input, obtém `request.user.sub`, chama service ou Prisma, envia resposta.
- Services contêm lógica de negócio reutilizável ou complexa e devem usar `@Logged` quando relevante.
- Schemas compartilhados pertencem a `src/lib/schemas.ts`.
- Todo acesso ao Prisma usa o singleton de `src/lib/prisma.ts`.
- Dados do usuário devem ser escopados por `userId` em leituras, atualizações e exclusões.
- Usuários têm `deletedAt`; toda leitura de usuário autenticado deve checar se `deletedAt` é nulo antes de responder.
- Rotas protegidas usam `verifyJWT`.
- Acesso ao provedor de IA deve passar por `aiAdapter.generate`; nunca chame clientes de provedores diretamente dos módulos.
- Trate JSON de IA como não confiável. Extraia defensivamente e valide antes de usar.

## Regras de Testes

- Testes unitários usam Jest e mocks compartilhados de `src/test/mocks/`.
- Testes de integração usam `app.inject()` do Fastify para ciclo de vida de rotas, hooks de auth, schemas, rate limits, uploads e comportamento global de erros.
- Mock de IA externa através de `aiAdapter.generate`.
- Nova funcionalidade só é considerada concluída quando a suíte relevante passa e `npm run test:coverage` confirma a meta operacional de 90% para a entrega.
- Adicione testes para caminhos de negação ao alterar auth, ownership, validação, uploads ou rate limits.
- Execute o teste de menor escopo útil primeiro, depois `npm run build` quando contratos TypeScript mudarem.

## Regras de Segurança

- Não registre em log senhas, JWTs, refresh tokens, chaves de criptografia, arquivos enviados brutos, prompts de IA brutos ou identificadores sensíveis de contas.
- Valide input de requisições com Zod na fronteira da rota.
- Valide variáveis de ambiente em `src/config/env.ts` e mantenha `.env.example` alinhado.
- `EXPORT_DIR` deve ser definido em produção; o default `os.tmpdir()` não persiste entre reinicializações.
- Rotas públicas, de upload, de auth e de custo de IA precisam de controles explícitos contra abuso.
- Retorne erros concisos para o cliente; mantenha diagnósticos detalhados nos logs fora de produção.

## Política de Contexto

A memória primária do projeto fica em `.agents/project/`.

Orientações procedurais e workflows pertencem aos agentes em `.claude/agents/`. Slash commands de revisão repetível ficam em `.claude/commands/`. Referências técnicas detalhadas ficam em `.agents/skills/*/references/`. Estado duradouro e decisões ficam em `.agents/project/`.

Prefira o código-fonte à documentação desatualizada quando houver conflito.
