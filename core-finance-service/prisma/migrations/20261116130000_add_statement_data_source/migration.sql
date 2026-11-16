-- Linhas inseridas pela conciliacao com a fatura do banco (aditivo; em arquivo isolado porque ADD VALUE nao roda junto de outros comandos).
ALTER TYPE "data_source" ADD VALUE IF NOT EXISTS 'statement';
