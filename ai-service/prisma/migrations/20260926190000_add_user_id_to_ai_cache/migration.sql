-- Achado 8 (pentest 2026-09-26): TransactionCache e CompanyIntelligence nao tinham
-- isolamento por usuario, permitindo que a categorizacao de IA de um tenant
-- vazasse para outro com a mesma descricao normalizada.
--
-- Migracao aditiva (expand/contract): a coluna user_id e NULLABLE de proposito.
-- O rollback do CD reverte a IMAGEM, nunca o banco — a imagem anterior continua
-- lendo/escrevendo essas tabelas sem conhecer user_id, então a coluna nao pode
-- ser NOT NULL nesta fase. Linhas legadas (user_id NULL) simplesmente deixam de
-- casar nas buscas agora escopadas por usuario e sao expiradas pelo cleanup()
-- ja existente (TransactionCacheService.cleanup).
--
-- Nota sobre as DROP INDEX abaixo: remover a constraint de unicidade da coluna
-- antiga NAO impede a imagem anterior (pre-migracao) de continuar lendo e
-- escrevendo essas tabelas — ela nunca dependeu da unicidade em si, apenas das
-- colunas transaction_hash/raw_description, que continuam presentes e com os
-- mesmos nomes. Um upsert feito pela imagem antiga passaria a poder criar mais
-- de uma linha para o mesmo hash/descricao (uma por user_id distinto), o que é
-- um efeito colateral aceitavel (apenas cache redundante), nunca um erro de
-- leitura/escrita — por isso a mudanca e segura em expand/contract.

-- AlterTable: adiciona a coluna de isolamento por usuario (aditivo, nullable)
ALTER TABLE "transaction_cache" ADD COLUMN "user_id" UUID;
ALTER TABLE "company_intelligence" ADD COLUMN "user_id" UUID;

-- CreateIndex: novas chaves de unicidade compostas (usuario + hash/descricao)
CREATE UNIQUE INDEX "transaction_cache_user_id_transaction_hash_key" ON "transaction_cache"("user_id", "transaction_hash");
CREATE UNIQUE INDEX "company_intelligence_user_id_raw_description_key" ON "company_intelligence"("user_id", "raw_description");

-- DropIndex: remove as uniques de coluna unica antigas, agora substituidas pelas compostas acima
DROP INDEX "transaction_cache_transaction_hash_key";
DROP INDEX "company_intelligence_raw_description_key";
