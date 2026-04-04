-- Adiciona coluna sub_category à tabela transactions
ALTER TABLE public.transactions ADD COLUMN sub_category TEXT;

-- Adiciona índice para melhorar a performance de filtros por subcategoria
CREATE INDEX idx_transactions_sub_category ON public.transactions (user_id, sub_category);
