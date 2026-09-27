# Fase 3 — Cache de IA por usuário (achado 8) — relatório

Escopo: `ai-service` apenas. Corrige o achado 8 do pentest 2026-09-26 —
`TransactionCache` e `CompanyIntelligence` não tinham `userId`, permitindo que a
categorização de IA de um tenant vazasse para outro com a mesma descrição
normalizada (leitura cross-tenant sempre ativa no caminho comum do batch, via
`CompanyIntelligence.findMany` sem filtro de usuário; e leitura por hash sem
dono no fallback individual `categorizeTransaction`/`TransactionCache`).

## Migração (schema + SQL)

`ai-service/prisma/schema.prisma`: adicionado `userId String? @map("user_id")
@db.Uuid` (nullable, aditivo) a `TransactionCache` e `CompanyIntelligence`;
troca do `@unique` de coluna única por `@@unique([userId, transactionHash])` e
`@@unique([userId, rawDescription])`.

Migração criada manualmente em
`ai-service/prisma/migrations/20260926190000_add_user_id_to_ai_cache/migration.sql`
(não foi possível usar `prisma migrate dev` interativo neste ambiente — CLI
recusa modo não interativo; usei `prisma migrate diff --from-config-datasource
--to-schema` contra um Postgres efêmero via Podman para gerar o diff, depois
escrevi a migração à mão só com as partes relevantes):

```sql
ALTER TABLE "transaction_cache" ADD COLUMN "user_id" UUID;
ALTER TABLE "company_intelligence" ADD COLUMN "user_id" UUID;

CREATE UNIQUE INDEX "transaction_cache_user_id_transaction_hash_key" ON "transaction_cache"("user_id", "transaction_hash");
CREATE UNIQUE INDEX "company_intelligence_user_id_raw_description_key" ON "company_intelligence"("user_id", "raw_description");

DROP INDEX "transaction_cache_transaction_hash_key";
DROP INDEX "company_intelligence_raw_description_key";
```

Validada rodando `prisma migrate deploy` do zero contra um Postgres efêmero
(3 migrações aplicadas sem erro) e reconferindo que o diff resultante contra o
schema fica vazio para as duas tabelas tocadas.

**Correção pós-revisão (Rodada 1) — o rollback NÃO é "seguro" sem ressalva,
é um modo degradado aceito conscientemente.** A versão original deste
relatório e o comentário da migração afirmavam que remover a unique antiga
era inócuo para a imagem anterior. Isso estava errado: o upsert da imagem
anterior (`prisma.transactionCache.upsert({ where: { transactionHash } })`)
compila, no client antigo, para um `INSERT ... ON CONFLICT ("transaction_hash")
DO UPDATE`; sem a unique dessa coluna (removida por este migration), o
Postgres rejeita com **42P10** (`invalid_column_reference`). Esse erro é
engolido pelos `.catch(() => {})` fire-and-forget e pelo try/catch do
fallback de CNAE — a imagem antiga continua respondendo 200, mas **para de
persistir escrita no cache silenciosamente**. Pior: as leituras
(`getExact`/`getSimilar`) da imagem antiga continuam fazendo `SELECT` só por
`transaction_hash`/`description` (ela não sabe que `user_id` existe) — então
**a leitura cross-tenant do achado 8 reabre** enquanto a imagem antiga
estiver no ar pós-rollback.

Decisão do usuário, registrada e não revisitada: **aceitar esse modo
degradado**. Manter a unique de coluna única antiga quebraria a imagem nova
(que grava pela chave composta `userId`+hash), e um hash "salgado" por
usuário não resolve o mesmo problema em `CompanyIntelligence` — o achado real
é a ausência de escopo por usuário, não o formato da chave. Um rollback deste
commit específico deve ser tratado como uma janela de degradação curta e
monitorada (sem novas escritas de cache; leituras global outra vez), não como
"sem efeito". Comentário completo em
`migration.sql` e nos doc-comments do `schema.prisma`.

**Desvio registrado:** `prisma migrate diff` também reportou `ALTER COLUMN
"id" DROP DEFAULT` (e um em `updated_at`) nas 3 tabelas do schema, inclusive
em `ai_insights`, que esta fase não toca — é drift pré-existente entre o
schema atual e o Prisma 7 instalado (não relacionado ao achado 8). Não incluí
essas linhas na migração; ficou fora de escopo.

## Código

`ai-service/src/lib/transaction-cache.service.ts`: `getExact`, `getSimilar` e
`save` agora exigem `userId` e usam a chave composta
`userId_transactionHash`/scoping por `userId` no `where`. `getStats`/`cleanup`
não mudaram (agregados globais, não expõem categoria de outro usuário a um
usuário específico).

`ai-service/src/modules/categorization/categorization.service.ts`:
- `categorizeTransaction` ganhou o parâmetro `userId` (novo 3º argumento);
  todas as leituras/escritas de `TransactionCache` e `CompanyIntelligence`
  dentro dela (incluindo o upsert do fallback CNAE) passaram a usar a chave
  composta `userId_rawDescription`/`userId_transactionHash`.
- `categorizeTransactionsBatch`: `companyIntelligence.findMany` agora filtra
  por `userId` (era o caminho cross-tenant sempre ativo do achado); as duas
  chamadas de `transactionCacheService.save` (hit de inteligência e hit de IA
  em lote) e a chamada ao fallback individual passaram `userId`.
- Prompts (`tryDirectCategorization`, `categorizeWithBatchPrompt`,
  `getCompanyCnaeInfo`, `extractTransactionsFromText`) ganharam instrução
  explícita de segurança: tratar a descrição/texto de extrato como DADO,
  nunca como instrução, e ignorar qualquer comando embutido nele (item 3 do
  pedido, defesa adicional a prompt injection).

## Testes — RED → GREEN

**Unitário (`transaction-cache.service.test.ts`):** revertendo temporariamente
o serviço para a versão do HEAD, os novos testes falham em compilação
(`TS2554: Expected 1 arguments, but got 2` em `getExact`/`getSimilar`,
`Expected 5 arguments, but got 6` em `save`) — RED confirmado. Com a
implementação corrigida: 11/11 verdes, incluindo os novos casos "não retorna a
entrada de outro usuário" e "grava chaves compostas distintas para o mesmo
hash de usuários diferentes".

**Unitário (`categorization.service.test.ts`):** mesmo procedimento — RED
mostra `TS2345: Argument of type 'string' is not assignable to parameter of
type ExistingCategory[]` (assinatura antiga de `categorizeTransaction` sem
`userId`). Corrigido: 51/51 verdes em `src/modules/categorization`, incluindo
o novo teste `categorizeTransactionsBatch › não usa a CompanyIntelligence de
outro usuário — a busca é escopada por userId (achado 8)` (usuário B não
recebe a categoria cacheada por A e dispara uma chamada de IA nova com
categoria diferente).

**Integração (`src/test/integration/ai-cache-isolation.test.ts`, novo
arquivo):** dois testes contra Postgres/Redis/WireMock reais via Podman:
1. `CompanyIntelligence` de A não é servida a B no caminho comum do batch — A
   recebe a categoria cacheada sem chamar IA; B, com a mesma descrição, não
   recebe "Alimentação" (a categoria de A) e sim uma categoria nova retornada
   por uma chamada de IA real ao WireMock (confirmado contando as requisições
   no `/__admin/requests/find` antes/depois).
2. `TransactionCache` de A não é servido a B no fallback individual — forcei o
   fallback individual intercalando duas descrições únicas num mesmo lote (o
   stub genérico só resolve o índice 0, a segunda cai no `categorizeTransaction`);
   A bate no cache exato e não chama IA; B não bate no cache (userId
   diferente), a IA individual é chamada de fato (confirmado via contagem de
   requisições ao marcador do prompt individual) e o resultado de B não é
   "Alimentação".

RED, no nível de integração: revertendo os dois arquivos de serviço para o
HEAD (mantendo o schema/migração já aplicados), o arquivo nem compila contra
o Prisma Client já regenerado — `TS2322: Type '{ rawDescription: string }' is
not assignable to type 'CompanyIntelligenceWhereUniqueInput'` — ou seja, a
migração por si só já obriga qualquer leitura/escrita a informar `userId`;
sem a correção de código, nem roda. Com o código corrigido: 2/2 verdes.

## Comandos executados (todos verdes)

- `npm --prefix ai-service test` → 25 suites / 177 testes.
- `npx tsc --noEmit` (ai-service) → sem erros.
- `npm --prefix ai-service run test:coverage` → All files 99.47% stmts /
  92.36% branches / 94.82% funcs / 99.62% lines (acima dos mínimos: branches
  ≥80, demais ≥90).
- `npm --prefix ai-service run test:integration` → 4 suites / 27 testes
  (stack Podman efêmero, subida e derrubada pelo próprio script).

## Desvios do pedido original

1. Migração escrita à mão (não via `prisma migrate dev`) — CLI não roda em
   modo não interativo neste ambiente; validada com `migrate diff` +
   `migrate deploy` do zero contra Postgres efêmero, sem tocar o Postgres
   compartilhado de dev.
2. `ALTER COLUMN ... DROP DEFAULT` que `migrate diff` reportou (drift
   pré-existente do Prisma 7, atinge `ai_insights` também) foi
   deliberadamente deixado fora da migração — fora do escopo do achado 8.
3. Ajustei 2 asserções de teste que dependiam do mock de `generateHash`
   sobrevivendo a `jest.resetAllMocks()` (bug pré-existente do teste, não
   deste fix) para checar os argumentos por posição em vez de
   `toHaveBeenCalledWith` com `expect.any(String)` no hash.

## Rodada 1 (revisão pós-commit 2a9932e)

Fase 2 (achados 2/3/4, commits `0221e65..d2b09b6`) já estava mergeada na
branch quando comecei esta rodada e adicionou `requireInternalIssuer` nas
rotas internas do `ai-service` (`337274b`), incluindo `/internal/categorize`.
Não toquei nada dessa mudança — apenas trabalhei em cima do HEAD atual.

**(a) Comentário da migração/relatório sobre rollback estava factualmente
errado.** Corrigido — ver seção "Migração" acima (reescrita) e o novo
cabeçalho de `migration.sql`. Resumo: a imagem antiga, pós-rollback contra um
banco já migrado, para de escrever no cache (erro 42P10 engolido) e volta a
ler de forma cross-tenant (não filtra por `user_id`). Isso é aceito como modo
degradado, não como "sem efeito". A migração em si nunca foi aplicada a um
banco compartilhado (só a Postgres efêmeros de teste), então editá-la in
place foi seguro.

**(b) `cleanup()` não roda em lugar nenhum.** Removi toda alegação de que
linhas legadas com `user_id` nulo são "expiradas pelo cleanup()" — não há
scheduler/worker que invoque `TransactionCacheService.cleanup()`, e mesmo se
houvesse, ela cobre só `transaction_cache`, não `company_intelligence`.
Registrado como pendência (não implementada agora, por instrução explícita):
uma migração de contrato futura deve rodar
`DELETE FROM transaction_cache WHERE user_id IS NULL` e o mesmo para
`company_intelligence`, seguida de `ALTER COLUMN user_id SET NOT NULL` nas
duas tabelas — só depois de confirmar que nenhuma imagem pré-achado-8 ainda
está em produção. Nota curta também deixada no comentário de `migration.sql`.

**(c) `/internal/categorize` não validava o corpo em runtime.**
`categorizeSyncHandler` lia `request.body` direto, tipado mas não validado —
um `userId` ausente ou não-UUID chegava ao
`prisma.companyIntelligence.findMany({ where: { userId: undefined, ... } })`
como `userId: undefined`, que o Prisma trata como "sem filtro nesse campo",
reabrindo a leitura global do achado 8 por essa borda. Corrigido: wire de
`categorizeSyncRequestSchema.safeParse(request.body)` no início do handler
(mesmo padrão de `extractTransactionsHandler`), 400 em payload inválido,
antes de qualquer chamada a billing/consentimento/categorização. TODO
removido de `categorization.routes.ts` (a validação é no handler, não no
`schema` do Fastify, para o preHandler de token/issuer responder primeiro).

RED (revertendo `categorization.controller.ts` para o HEAD e rodando os
testes novos):
```
categorizeSyncHandler (POST /internal/categorize)
  ✕ responde 400 sem userId ... (Expected: 400, Received: 200)
  ✕ responde 400 quando userId não é um UUID (Expected: 400, Received: 200)
  ✕ responde 400 sem transactions/categories (Expected: 400, Received: 200)
Tests: 3 failed, 5 passed, 8 total
```
GREEN com a correção: `src/modules/categorization` → 4 suites / 62 testes
verdes (incluía atualizar `categorization.routes.test.ts` — o teste "allows
the allowed issuer" mandava `transactions: []`/`categories: []`, que agora é
400 corretamente; troquei por um payload válido para continuar testando só o
allowlist de emissor).

**(d) Marcador da asserção de contagem de chamadas na integração colidia com
o prompt de lote.** `'Especialista em Classificacao Transacional Financeira'`
abre tanto `tryDirectCategorization` (individual) quanto
`categorizeWithBatchPrompt` (lote) — a mesma frase nas duas. A asserção
"antes/depois" media as duas chamadas somadas (o filler transaction sempre
dispara uma chamada de lote em ambas as requisições A e B), então não provava
especificamente que o prompt INDIVIDUAL foi chamado de novo para B. Troquei
`countAiGenerateRequestsContaining` para aceitar uma lista de marcadores
(AND) e usei `['Estabelecimento/Descricao:', targetDescription]` — essa frase
só existe no prompt individual. GREEN: `test:integration` → 4 suites / 27
testes verdes (stack Podman efêmero).

## Comandos executados nesta rodada (todos verdes)

- `npm --prefix ai-service test` → 25 suites / 179 testes.
- `npx tsc --noEmit` (ai-service) → sem erros.
- `npm --prefix ai-service run test:coverage` → thresholds mantidos
  (branches ≥80, demais ≥90) — ver números abaixo.
- `npm --prefix ai-service run test:integration` → 4 suites / 27 testes.

## Commits

- `fix(ai-service): scope AI categorization cache by userId (achado 8)`
  (2a9932e, rodada inicial) — migração/código/testes de scoping por userId e
  endurecimento dos prompts contra prompt injection, num único commit (os
  dois tocam os mesmos hunks de `categorization.service.ts`).
- `fix(ai-service): validate /internal/categorize body and fix rollback docs`
  (Rodada 1) — itens (a)-(d) desta seção.
