import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:3333';

async function fetchAnalytics(path: string, params: Record<string, string> = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Não autenticado");

  const url = new URL(`${BACKEND_URL}${path}`);
  Object.keys(params).forEach(key => url.searchParams.append(key, params[key]));

  const response = await fetch(url.toString(), {
    headers: {
      'Authorization': `Bearer ${session.access_token}`,
      'Content-Type': 'application/json'
    }
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || `Erro ${response.status} ao buscar dados.`);
  }

  return response.json();
}

export function useFinancialRule(month: number, year: number) {
  return useQuery({
    queryKey: ['analytics', 'financial-rule', month, year],
    queryFn: () => fetchAnalytics('/analytics/financial-rule', { 
      month: month.toString(), 
      year: year.toString() 
    }),
  });
}

export function useSaaSHunter() {
  return useQuery({
    queryKey: ['analytics', 'subscriptions'],
    queryFn: () => fetchAnalytics('/analytics/subscriptions'),
  });
}

export function useBudgetVariance(month: number, year: number) {
  return useQuery({
    queryKey: ['analytics', 'budget-variance', month, year],
    queryFn: () => fetchAnalytics('/analytics/budget-variance', {
      month: month.toString(),
      year: year.toString()
    }),
  });
}
