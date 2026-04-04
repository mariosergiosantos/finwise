-- Adiciona colunas para melhor organização de períodos
ALTER TABLE public.imported_files ADD COLUMN reference_month INTEGER;
ALTER TABLE public.imported_files ADD COLUMN reference_year INTEGER;

-- Comentário para documentar as colunas
COMMENT ON COLUMN public.imported_files.reference_month IS 'Mês de referência do documento (1-12)';
COMMENT ON COLUMN public.imported_files.reference_year IS 'Ano de referência do documento';

-- Adiciona índice para facilitar consultas por período
CREATE INDEX idx_imported_files_period ON public.imported_files (user_id, reference_year, reference_month);
