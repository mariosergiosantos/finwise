-- Pagamento da fatura debitado da conta do banco chegava no cartao como credito "OUTROS" e entrava nos
-- totais como receita. Passa a ser excluido na importacao; isto corrige os lancamentos ja importados.
-- So liga a exclusao (aditivo): nada e apagado nem desligado.
UPDATE "transactions"
SET "excluded_from_totals" = true
WHERE "source" = 'open_finance'
  AND "type" = 'income'
  AND "excluded_from_totals" = false
  AND "description" ILIKE 'PAGAMENTO COM SALDO%';
