# CLAUDE.md

Orientacoes para o Claude Code ao trabalhar neste microservico de billing e planos.

Mantenha este arquivo pequeno. A camada procedural canonica fica em `.claude/`; a memoria duravel do projeto fica em `.agents/project/`.

## Visao Geral do Projeto

Microservico de billing e planos do FinWise Hub. Gerencia planos (FREE/PRO/FAMILY), assinaturas, trial de 7 dias, grupos familiares, promocoes e cupons. Publica eventos `billing.plan_updated` no Redis Stream quando o plano de um usuario muda. API REST Fastify 5 com TypeScript, PostgreSQL via Prisma, validacao Zod, testes Jest.

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros, registro de rotas.
- `src/server.ts` - Bootstrap HTTP.
- `src/modules/billing/` - CRUD de planos, ativar trial, upgrade de plano, aplicar cupom.
- `src/modules/internal/` - Feature gates, consulta de assinatura por outros servicos.
- `src/modules/internal-admin/` - Endpoints para admin-service gerenciar planos e promocoes.
- `src/lib/events.ts` - Publicacao de eventos no Redis Stream.
- `src/lib/feature-keys.ts` - Enum de features por plano.
- `src/lib/auth-service.client.ts` - Cliente HTTP para auth-service.
- `src/config/env.ts` - Validacao de variaveis de ambiente na inicializacao.
- `prisma/schema.prisma` - Schema do banco de dados.

## Comandos

```bash
npm run dev              # Inicia o servidor de desenvolvimento com tsx watch
npm run build            # Compila TypeScript para ./build
npm start                # Executa o build de producao

npm test                 # Executa testes unitarios
npm run test:watch       # Modo watch
npm run test:coverage    # Relatorio de cobertura; use ao fechar nova funcionalidade

npx prisma migrate dev   # Aplica migracoes de desenvolvimento
npx prisma generate      # Regenera o cliente Prisma apos mudancas no schema
npx prisma studio        # Abre o Prisma Studio
```

Os thresholds de cobertura estao definidos em `jest.config.js`. Nao os duplique aqui.

## Padrao de Engenharia

Todo novo desenvolvimento deve seguir Clean Code e SOLID de forma pragmatica.

Regra operacional:

- Controllers ficam finos e focados em preocupacoes HTTP.
- Services concentram regra de negocio coesa e com responsabilidade clara.
- Dependencias e efeitos externos devem ser explicitos.
- Abstracoes novas so entram quando removem repeticao real ou isolam complexidade real.
- Nomes devem ser claros; funcoes e blocos devem permanecer pequenos; codigo morto ou especulativo deve ser removido.

## Roteamento de Skills

Antes de editar, carregue a skill de menor escopo relevante em `.claude/skills/`:

- Modulos, rotas, controllers, schemas, services e comportamento de endpoints:
  leia `.claude/skills/service-module.md`.
- Schema Prisma, migracoes, relacoes, indices e seguranca de queries Prisma:
  leia `.claude/skills/prisma-safe-change.md`.
- Autenticacao, autorizacao, variaveis de ambiente, secrets e rate limits:
  leia `.claude/skills/security-review.md`.
- Estrategia Jest, mocks, testes e gaps de cobertura:
  leia `.claude/skills/testing-workflow.md`.
- CI/CD, Docker, scripts npm, health checks e prontidao operacional:
  leia `.claude/skills/operations-quality.md`.
- Memoria do projeto, decisoes, roadmap, AGENTS.md, CLAUDE.md e governanca:
  leia `.claude/skills/project-governance.md`.

## Sub-agentes Especialistas

Os agentes em `.claude/agents/` sao descobertos e acionados automaticamente pelo Claude Code conforme o contexto da tarefa:

| Agente | Quando acionar |
|---|---|
| `service-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services em `src/modules` ou `src/lib` |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest, cobertura |
| `security-reviewer` | Mudancas em auth, rate limits, logs e variaveis de ambiente |
| `data-prisma-reviewer` | Schema Prisma, migracoes, queries, relacoes, indices |
| `ops-reviewer` | CI/CD, Docker, health checks, metricas, dependencias |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, principios de arquitetura, decisoes e governanca |

## Slash Commands

| Comando | Quando usar |
|---|---|
| `/pre-implementation` | Antes de desenhar ou iniciar a implementacao |
| `/pre-commit` | Antes de finalizar ou commitar mudancas |
| `/api-endpoint-review` | Ao adicionar ou alterar um endpoint |
| `/operational-change-review` | Ao alterar CI, Docker, scripts ou dependencias |
| `/context-governance-review` | Ao alterar agentes, commands, skills ou documentacao |

## Regras de Arquitetura

Os modulos ficam em `src/modules/<domain>/` e geralmente seguem:

```text
<domain>.routes.ts
<domain>.controller.ts
<domain>.schema.ts
<domain>.service.ts
<domain>.controller.test.ts
<domain>.service.test.ts
```

Convencoes locais:

- Rotas declaram hooks Fastify, schemas Zod, metadados OpenAPI e handlers de controller.
- Controllers tratam preocupacoes HTTP: parse do input, obtem `request.user.sub`, chamam service ou Prisma e enviam resposta.
- Services contem logica de negocio reutilizavel ou complexa.
- Schemas compartilhados pertencem a `src/lib/schemas.ts`.
- Todo acesso ao Prisma usa o singleton de `src/lib/prisma.ts`.
- Dados do usuario devem ser escopados por `userId` em leituras, atualizacoes e exclusoes.
- Rotas protegidas por JWT usam `verifyJWT`; endpoints internos usam `verifyServiceToken`.
- Ao alterar plano de usuario, sempre publicar evento `billing.plan_updated` via `src/lib/events.ts`.

## Regras de Testes

- Testes unitarios usam Jest e mocks compartilhados.
- Testes de integracao usam `app.inject()` do Fastify.
- Nova funcionalidade so e considerada concluida quando `npm run test:coverage` confirma 90%.
- Adicione testes para caminhos de negacao ao alterar auth, ownership, validacao e rate limits.

## Regras de Seguranca

- Nao registre em log senhas, JWTs, chaves de criptografia ou identificadores sensiveis.
- Valide input de requisicoes com Zod na fronteira da rota.
- Valide variaveis de ambiente em `src/config/env.ts` e mantenha `.env.example` alinhado.
- JWT_SECRET deve ter no minimo 32 caracteres.
- Autenticacao entre microservicos usa JWT interno de curta duracao, assinado com a chave privada
  Ed25519 propria deste servico (`INTERNAL_JWT_PRIVATE_KEY`) e verificado contra o mapa de chaves
  publicas confiadas (`INTERNAL_JWT_PUBLIC_KEYS`) com claims `iss`/`aud`/`exp`, via `verifyServiceToken`
  — nao mais um HMAC com segredo compartilhado pelos 7 servicos (achado I5, pentest 2026-09-26). Rotas
  administrativas sensiveis (`internal-admin-*`) exigem tambem
  `requireInternalIssuer(['admin-service'])`.
- Retorne erros concisos para o cliente; mantenha diagnosticos detalhados nos logs fora de producao.

## Politica de Contexto

Os pontos de entrada sao `CLAUDE.md` e `AGENTS.md`.

Distribuicao de contexto:

- `.claude/skills/` - orientacoes procedurais e workflows por tarefa.
- `.claude/commands/` - revisoes repetiveis e checklists operacionais.
- `.claude/agents/` - papeis especialistas para execucao ou revisao focada.
- `.agents/project/` - memoria duravel, principios, decisoes, estado atual e roadmap.

Prefira o codigo-fonte a documentacao desatualizada quando houver conflito.
