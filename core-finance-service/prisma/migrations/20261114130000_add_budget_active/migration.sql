-- Orcamento como versao: `active = false` marca "excluido a partir deste mes", preservando os
-- meses anteriores. Coluna nova com default: migration aditiva, a versao anterior do servico
-- continua lendo a tabela sem saber dela.
ALTER TABLE "budgets" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
