# CLAUDE.md

Orientações para o Claude Code ao trabalhar neste repositório de backend.

Mantenha este arquivo pequeno. Carregue contexto específico da tarefa em `.agents/skills/` apenas quando necessário.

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

## BLOQUEIO OBRIGATÓRIO — Antes de qualquer edição de código

**BLOCKING REQUIREMENT:** Nenhum arquivo pode ser editado sem antes executar estas duas etapas, nesta ordem:

1. **Leia o SKILL.md relevante** em `.agents/skills/` (escolha abaixo o de menor escopo).
2. **Execute o checklist** `.agents/checklists/pre-implementation.md`.

Não prossiga sem confirmar ambas as etapas. Isso não é opcional.

## Roteamento de Skills

| Área | SKILL.md a ler |
|---|---|
| Módulos, rotas, controllers, schemas, services, endpoints | `.agents/skills/backend-module/SKILL.md` |
| Prompts de IA, AIAdapter, parsing de JSON, categorização, insights | `.agents/skills/ai-json-workflow/SKILL.md` |
| Schema Prisma, migrações, relações, índices, queries | `.agents/skills/prisma-safe-change/SKILL.md` |
| Auth, autorização, secrets, uploads, logs, rate limits | `.agents/skills/security-review/SKILL.md` |
| Jest, mocks, testes de integração, cobertura | `.agents/skills/testing-workflow/SKILL.md` |
| Uploads, parsing de NF, CSV/PDF, importação de transações | `.agents/skills/file-import-workflow/SKILL.md` |
| Cálculos financeiros, analytics, orçamentos, investimentos | `.agents/skills/financial-domain-rules/SKILL.md` |
| CI/CD, Docker, npm, health checks, métricas | `.agents/skills/operations-quality/SKILL.md` |
| ADR/RFC, roadmap, CLAUDE.md, governança de `.agents` | `.agents/skills/project-governance/SKILL.md` |

Use referências dentro de cada skill apenas quando necessário. Não carregue todas por padrão.

## Checklists

| Momento | Checklist |
|---|---|
| Antes de qualquer edição de código | `.agents/checklists/pre-implementation.md` ← **OBRIGATÓRIO** |
| Antes de finalizar / commitar | `.agents/checklists/pre-commit.md` |
| Revisão de endpoint | `.agents/checklists/api-endpoint-review.md` |
| Revisão de feature de IA | `.agents/checklists/ai-feature-review.md` |
| Revisão de importação de arquivos | `.agents/checklists/file-import-review.md` |
| Revisão de domínio financeiro | `.agents/checklists/finance-domain-review.md` |
| Revisão de mudança operacional | `.agents/checklists/operational-change-review.md` |
| Atualização de contexto de agente | `.agents/checklists/context-governance-review.md` |

## Perfis de Agentes Especialistas

Ao delegar ou simular uma revisão focada, use:

- `.agents/agents/backend-implementer.md`
- `.agents/agents/test-engineer.md`
- `.agents/agents/security-reviewer.md`
- `.agents/agents/data-prisma-reviewer.md`
- `.agents/agents/ai-workflow-reviewer.md`
- `.agents/agents/import-workflow-reviewer.md`
- `.agents/agents/finance-domain-reviewer.md`
- `.agents/agents/ops-reviewer.md`
- `.agents/agents/architecture-governance-reviewer.md`

Mantenha os agentes focados na responsabilidade de seu arquivo. Evite revisões amplas quando uma skill ou checklist direcionado for suficiente.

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
- Rotas públicas, de upload, de auth e de custo de IA precisam de controles explícitos contra abuso.
- Retorne erros concisos para o cliente; mantenha diagnósticos detalhados nos logs fora de produção.

## Política de Contexto

A memória primária do projeto fica em `.agents/project/`.

Orientações procedurais pertencem a `.agents/skills/`, revisões repetíveis a `.agents/checklists/`, prompts de especialistas a `.agents/agents/`, e estado duradouro do projeto ou decisões a `.agents/project/`.

Prefira o código-fonte à documentação desatualizada quando houver conflito. Se documentação e código divergirem, mencione o conflito e use o código como fonte operacional de verdade, a menos que o usuário peça para atualizar a documentação.
