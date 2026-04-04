-- ==================== INVESTMENTS ====================
CREATE TYPE public.investment_type AS ENUM ('fixed_income', 'variable_income', 'funds', 'savings', 'crypto', 'others');
CREATE TYPE public.investment_status AS ENUM ('active', 'redeemed', 'matured');
CREATE TYPE public.rate_type AS ENUM ('prefixado', 'posfixado', 'hibrido');

CREATE TABLE public.investments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type public.investment_type NOT NULL DEFAULT 'fixed_income',
  institution TEXT,
  amount NUMERIC(14,2) NOT NULL,
  current_value NUMERIC(14,2),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  rate NUMERIC(8,4),
  rate_type public.rate_type,
  status public.investment_status NOT NULL DEFAULT 'active',
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own investments" ON public.investments FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own investments" ON public.investments FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own investments" ON public.investments FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own investments" ON public.investments FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX idx_investments_user_date ON public.investments (user_id, start_date DESC);
CREATE INDEX idx_investments_status ON public.investments (user_id, status);

CREATE TRIGGER update_investments_updated_at BEFORE UPDATE ON public.investments
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ==================== FINANCINGS ====================
CREATE TYPE public.financing_type AS ENUM ('real_estate', 'vehicle', 'personal', 'education', 'other');
CREATE TYPE public.financing_status AS ENUM ('active', 'paid_off', 'cancelled');

CREATE TABLE public.financings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type public.financing_type NOT NULL DEFAULT 'personal',
  institution TEXT,
  total_amount NUMERIC(14,2) NOT NULL,
  outstanding_amount NUMERIC(14,2) NOT NULL,
  monthly_payment NUMERIC(14,2) NOT NULL,
  interest_rate NUMERIC(8,4),
  installments_total INTEGER NOT NULL,
  installments_paid INTEGER NOT NULL DEFAULT 0,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  status public.financing_status NOT NULL DEFAULT 'active',
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.financings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own financings" ON public.financings FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own financings" ON public.financings FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own financings" ON public.financings FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own financings" ON public.financings FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX idx_financings_user_date ON public.financings (user_id, start_date DESC);
CREATE INDEX idx_financings_status ON public.financings (user_id, status);

CREATE TRIGGER update_financings_updated_at BEFORE UPDATE ON public.financings
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
