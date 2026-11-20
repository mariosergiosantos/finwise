-- Insights com mais valor: "O que fazer", prioridade e o sinal de origem de cada insight.
-- Migracao aditiva: so adiciona colunas anulaveis, sem default obrigatorio. A imagem anterior
-- (que nao as conhece) continua lendo e gravando a tabela, entao o rollback do CD segue valido.
-- As linhas antigas ficam com os campos novos nulos.

-- AlterTable
ALTER TABLE "financial_insights" ADD COLUMN "action" VARCHAR(200);
ALTER TABLE "financial_insights" ADD COLUMN "priority" INTEGER;
ALTER TABLE "financial_insights" ADD COLUMN "signal_kind" VARCHAR(40);
ALTER TABLE "financial_insights" ADD COLUMN "target" VARCHAR(30);
