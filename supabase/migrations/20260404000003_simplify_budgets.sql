-- Alter budgets table to support general category budgets (not month-specific)
ALTER TABLE public.budgets ALTER COLUMN month DROP NOT NULL;
ALTER TABLE public.budgets ALTER COLUMN year DROP NOT NULL;

-- Remove the old unique constraint (requires knowing its name or use current columns)
-- Supabase migrations usually name it based on columns, let's find it or use a safer approach.
-- Based on the previous migration: UNIQUE(user_id, category, month, year)
-- It's often named 'budgets_user_id_category_month_year_key'

DO $$ 
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'budgets_user_id_category_month_year_key') THEN
        ALTER TABLE public.budgets DROP CONSTRAINT budgets_user_id_category_month_year_key;
    END IF;
END $$;

-- Add new unique constraint for only (user_id, category)
ALTER TABLE public.budgets ADD CONSTRAINT budgets_user_id_category_unique UNIQUE (user_id, category);

-- (Optional) Clear existing duplicate budgets for the same category but different months
-- This keeps only the most recent budget per category as the new "general" budget.
DELETE FROM public.budgets a USING public.budgets b
WHERE a.id < b.id 
  AND a.user_id = b.user_id 
  AND a.category = b.category;
