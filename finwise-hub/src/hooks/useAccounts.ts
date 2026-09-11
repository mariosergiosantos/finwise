import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export type AccountType = "checking" | "savings" | "credit_card" | "cash" | "other";

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  credit_card: "Cartão de crédito",
  cash: "Dinheiro",
  other: "Outro",
};

export interface Account {
  id: string;
  userId: string;
  name: string;
  type: AccountType;
  institutionName?: string | null;
  color?: string | null;
  initialBalance: number;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccountWithBalance extends Account {
  balance: number;
}

export interface AccountsSummary {
  totalBalance: number;
  accounts: AccountWithBalance[];
}

export interface CreateAccountInput {
  name: string;
  type?: AccountType;
  institutionName?: string | null;
  color?: string | null;
  initialBalance?: number;
}

export type UpdateAccountInput = Partial<CreateAccountInput> & { id: string };

export function useAccounts(includeArchived: boolean = false) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["accounts", user?.id, includeArchived],
    queryFn: () => api.get<Account[]>(`/accounts?includeArchived=${includeArchived}`),
    enabled: !!user,
  });
}

export function useAccountsSummary() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["accounts-summary", user?.id],
    queryFn: () => api.get<AccountsSummary>("/accounts/summary"),
    enabled: !!user,
  });
}

export function useCreateAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateAccountInput) => api.post<Account>("/accounts", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...data }: UpdateAccountInput) => api.put<Account>(`/accounts/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

export function useArchiveAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.post<Account>(`/accounts/${id}/archive`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

export function useUnarchiveAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.post<Account>(`/accounts/${id}/unarchive`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/accounts/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}
