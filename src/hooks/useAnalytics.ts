import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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

async function postAnalytics(path: string, body: any = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Não autenticado");

  const response = await fetch(`${BACKEND_URL}${path}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${session.access_token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || `Erro ${response.status} ao processar dados.`);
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

export function useAIInsights() {
  return useQuery({
    queryKey: ['analytics', 'ai-insights'],
    queryFn: () => fetchAnalytics('/analytics/ai-insights'),
  });
}

export function useGenerateAIInsights() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postAnalytics('/analytics/ai-insights/generate'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['analytics', 'ai-insights'] });
    },
  });
}

