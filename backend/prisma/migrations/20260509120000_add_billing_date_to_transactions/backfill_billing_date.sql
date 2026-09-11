-- Backfill billing_date nas transações importadas via fatura
-- billing_date = primeiro dia do mês de referência do arquivo importado
-- Afeta apenas transações com imported_file_id vinculado e que
-- ainda não possuem billing_date definido.

UPDATE transactions t
SET billing_date = MAKE_DATE(f.reference_year, f.reference_month, 1)
FROM imported_files f
WHERE t.imported_file_id = f.id
  AND f.reference_year  IS NOT NULL
  AND f.reference_month IS NOT NULL
  AND t.billing_date    IS NULL;
