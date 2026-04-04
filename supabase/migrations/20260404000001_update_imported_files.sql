-- Adiciona colunas para melhor histórico de importações
ALTER TABLE public.imported_files ADD COLUMN bank TEXT;
ALTER TABLE public.imported_files ADD COLUMN total_amount DECIMAL(12,2) DEFAULT 0;

-- Atualiza a política de RLS para permitir inserção de todos os campos
-- (Assumindo que o usuário autenticado pode inserir na sua própria conta)
DROP POLICY IF EXISTS "Users can insert their own imported files" ON public.imported_files;
CREATE POLICY "Users can insert their own imported files"
    ON public.imported_files FOR INSERT
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view their own imported files" ON public.imported_files;
CREATE POLICY "Users can view their own imported files"
    ON public.imported_files FOR SELECT
    USING (auth.uid() = user_id);
