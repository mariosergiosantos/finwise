import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { retryUnlessUpgradeRequired } from "@/lib/plan-gate";

export interface Investment {
  id: string;
  userId?: string;
  /** `open_finance`: posição espelhada do banco (só o compartilhamento é editável). */
  source?: "manual" | "open_finance";
  sharedWithFamily?: boolean;
  /** Campo de escrita da API (leitura vem em `sharedWithFamily`). */
  shared_with_family?: boolean;
  description?: string | null;
  name: string;
  type: string;
  institution?: string;
  /** Instituição cadastrada (core-finance); `institution` é a cópia do nome. */
  institution_id?: string | null;
  /** Conta de investimentos (core-finance) a que o investimento está atrelado. */
  account_id?: string | null;
  amount: number;
  currentValue?: number;
  startDate: string;
  endDate?: string;
  rate?: number;
  rateType?: string;
  status: string;
}

export interface InvestmentFilters {
  /** Trecho do nome do investimento. */
  search?: string;
  /** Trecho do nome da instituição. */
  institution?: string;
  /** Tipo de alocação (ex.: fixed_income). Vazio = todos. */
  type?: string;
  /** Resgatados ficam de fora por padrão; true os traz de volta. */
  includeRedeemed?: boolean;
}

function investmentsPath(page: number, limit: number, filters: InvestmentFilters): string {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  const search = filters.search?.trim();
  const institution = filters.institution?.trim();
  if (search) params.set("search", search);
  if (institution) params.set("institution", institution);
  if (filters.type) params.set("type", filters.type);
  if (filters.includeRedeemed) params.set("includeRedeemed", "true");
  return `/investments?${params.toString()}`;
}

export function useInvestments(page: number = 1, limit: number = 20, filters: InvestmentFilters = {}) {
  const { user } = useAuth();
  const { scope } = useDataScope();
  const { search, institution, type, includeRedeemed } = filters;

  return useQuery({
    queryKey: ["investments", user?.id, scope, page, limit, search, institution, type, includeRedeemed],
    queryFn: async () => {
      const response = await api.get<{ data: Investment[], meta: { page: number, limit: number, total: number } }>(
        withScope(investmentsPath(page, limit, { search, institution, type, includeRedeemed }), scope),
      );
      return response;
    },
    enabled: !!user,
    // Patrimônio é do plano pago: o 402 é permanente até o upgrade (ver plan-gate.ts).
    retry: retryUnlessUpgradeRequired,
  });
}

export function useCreateInvestment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (investment: Omit<Investment, 'id'>) => {
      return api.post("/investments", investment);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["investments-summary"] });
    },
  });
}

export function useUpdateInvestment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Investment> & { id: string }) => {
      return api.put(`/investments/${id}`, updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["investments-summary"] });
    },
  });
}

export function useDeleteInvestment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return api.delete(`/investments/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["investments-summary"] });
    },
  });
}

export interface InvestmentSummary {
  totalInvested: number;
  totalCurrentValue: number;
  totalReturns: number;
  returnPercentage: number;
  byType: Record<string, { invested: number; current: number }>;
  byInstitution: Record<string, { invested: number; current: number }>;
  /** Investido por conta de investimentos (id da conta); posições sem conta ficam de fora. */
  byAccount?: Record<string, { invested: number; current: number }>;
  count: number;
}

export type InvestmentSummaryFilters = Pick<InvestmentFilters, "search" | "institution" | "type">;

function summaryPath(filters: InvestmentSummaryFilters): string {
  const params = new URLSearchParams();
  const search = filters.search?.trim();
  const institution = filters.institution?.trim();
  if (search) params.set("search", search);
  if (institution) params.set("institution", institution);
  if (filters.type) params.set("type", filters.type);
  const query = params.toString();
  return query ? `/investments/summary?${query}` : "/investments/summary";
}

/** Sem filtros devolve a carteira inteira; com filtros, o total só do que bate com a busca. */
export function useInvestmentsSummary(options: { enabled?: boolean; filters?: InvestmentSummaryFilters } = {}) {
  const { user } = useAuth();
  const { scope } = useDataScope();
  const { search, institution, type } = options.filters ?? {};

  return useQuery({
    queryKey: ["investments-summary", user?.id, scope, search, institution, type],
    queryFn: async () => {
      return api.get<InvestmentSummary>(withScope(summaryPath({ search, institution, type }), scope));
    },
    enabled: !!user && (options.enabled ?? true),
    retry: retryUnlessUpgradeRequired,
  });
}
