-- Achado 8 (pentest 2026-09-26): TransactionCache e CompanyIntelligence nao tinham
-- isolamento por usuario, permitindo que a categorizacao de IA de um tenant
-- vazasse para outro com a mesma descricao normalizada.
--
-- Migracao aditiva: a coluna user_id e NULLABLE. O rollback do CD reverte a
-- IMAGEM, nunca o banco, entao a coluna nao pode virar NOT NULL nesta fase
-- (a imagem antiga nao a preenche).
--
-- MODO DE ROLLBACK DEGRADADO (aceito conscientemente, nao "seguro" sem ressalva):
-- as DROP INDEX abaixo removem a unique de coluna unica antiga
-- (transaction_hash / raw_description). Se a imagem ANTERIOR a este commit for
-- reativada por rollback contra um banco ja migrado:
--   - Escrita: o upsert dela (`prisma.transactionCache.upsert({ where: {
--     transactionHash } }, ...)`) vira, no client antigo, um
--     `INSERT ... ON CONFLICT ("transaction_hash") DO UPDATE`. Sem a unique
--     dessa coluna, o Postgres rejeita com 42P10 (invalid_column_reference).
--     Esse erro e engolido pelos `.catch(() => {})` (fire-and-forget) e pelo
--     try/catch do fallback de CNAE em categorization.service.ts — a imagem
--     antiga continua respondendo 200, mas PARA DE PERSISTIR escrita no cache,
--     silenciosamente.
--   - Leitura: `getExact`/`getSimilar` da imagem antiga continuam fazendo
--     SELECT so por transaction_hash/description (ela nao sabe que user_id
--     existe), entao voltam a poder casar com a linha de QUALQUER usuario que
--     tenha esse hash — ou seja, a leitura cross-tenant do achado 8 REABRE
--     durante o tempo em que a imagem antiga estiver no ar pos-rollback.
-- Decisao registrada: aceitar esse modo degradado. Manter a unique de coluna
-- unica antiga quebraria a imagem NOVA (que grava pela chave composta
-- userId+hash), e um hash "salgado" por usuario nao resolve o mesmo problema
-- em CompanyIntelligence (o achado real e a ausencia de escopo por usuario,
-- nao o formato da chave). Rollback deste commit especifico deve ser tratado
-- como uma janela de degradacao curta e monitorada, nao como "sem efeito".
--
-- Pendente (contract futuro, fora desta migracao): apos confirmar que nenhuma
-- imagem antiga esta mais em producao, uma migracao de contrato deve rodar
-- `DELETE FROM transaction_cache WHERE user_id IS NULL` e o mesmo para
-- company_intelligence, seguido de `ALTER COLUMN user_id SET NOT NULL` nas
-- duas tabelas. Nao ha job/worker que expire essas linhas legadas hoje —
-- `TransactionCacheService.cleanup()` existe mas nao tem scheduler/worker que
-- o invoque, e mesmo se tivesse, cobre so transaction_cache (nao
-- company_intelligence). Ate essa migracao de contrato rodar, linhas com
-- user_id NULL apenas ficam invisiveis as buscas escopadas (nunca mais
-- combinam com um userId real), sem serem removidas.

-- AlterTable: adiciona a coluna de isolamento por usuario (aditivo, nullable)
ALTER TABLE "transaction_cache" ADD COLUMN "user_id" UUID;
ALTER TABLE "company_intelligence" ADD COLUMN "user_id" UUID;

-- CreateIndex: novas chaves de unicidade compostas (usuario + hash/descricao)
CREATE UNIQUE INDEX "transaction_cache_user_id_transaction_hash_key" ON "transaction_cache"("user_id", "transaction_hash");
CREATE UNIQUE INDEX "company_intelligence_user_id_raw_description_key" ON "company_intelligence"("user_id", "raw_description");

-- DropIndex: remove as uniques de coluna unica antigas, agora substituidas pelas compostas acima
DROP INDEX "transaction_cache_transaction_hash_key";
DROP INDEX "company_intelligence_raw_description_key";
