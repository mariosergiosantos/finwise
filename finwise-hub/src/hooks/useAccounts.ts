import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export type AccountType = "checking" | "savings" | "investment" | "credit_card" | "cash" | "other";

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  investment: "Investimento",
  credit_card: "Cartão de crédito",
  cash: "Dinheiro",
  other: "Outro",
};

/**
 * Rótulo de conta para seletores, filtros e listas: "Banco Bradesco | Poupança". Um banco pode ter
 * conta corrente e poupança com o mesmo nome, então só o nome não diz qual é qual.
 */
export function accountOptionLabel(account: { name?: string | null; type?: string | null }): string {
  if (!account.name) return "";
  const typeLabel = account.type ? ACCOUNT_TYPE_LABELS[account.type as AccountType] : undefined;
  return typeLabel ? `${account.name} | ${typeLabel}` : account.name;
}

export interface AccountInstitution {
  id: string;
  name: string;
  sigla: string;
  color: string;
}

export interface Account {
  id: string;
  userId: string;
  name: string;
  type: AccountType;
  institutionId?: string | null;
  institution?: AccountInstitution | null;
  /** Derivado da instituição (ou do texto legado); prefira `institution`. */
  institutionName?: string | null;
  color?: string | null;
  initialBalance: number;
  sharedWithFamily?: boolean;
  archivedAt?: string | null;
  /** `open_finance`: espelho do banco; tipo e saldo não são editáveis. */
  source?: "manual" | "open_finance";
  providerBalanceAt?: string | null;
  creditLimit?: number | null;
  availableCreditLimit?: number | null;
  /** Ciclo do cartão manual: dia do mês (1-31) em que a fatura fecha e vence. */
  closingDay?: number | null;
  dueDay?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccountWithBalance extends Account {
  balance: number;
}

/** Visão do cartão de crédito (core-finance `credit-card-overview.ts`). */
export interface CreditCardOverview {
  accountId: string;
  connected: boolean;
  creditLimit: number | null;
  availableCreditLimit: number | null;
  /** creditLimit − disponível; sem limite do banco, é o total em aberto. */
  usedLimit: number;
  /** Total em aberto no cartão (dívida), sempre >= 0. */
  outstanding: number;
  lastClosedBill: { dueDate: string; totalAmount: number } | null;
  /** Estimativa: o Open Finance só informa a fatura quando ela fecha. */
  openBill: { month: string; estimatedAmount: number; partial: true } | null;
}

export interface AccountsSummary {
  /** Dinheiro em conta: não inclui cartão de crédito. */
  totalBalance: number;
  /** Total em aberto nos cartões; entra como dívida no patrimônio. */
  creditCardDebt: number;
  creditCards: CreditCardOverview[];
  accounts: AccountWithBalance[];
}

export interface CreateAccountInput {
  name: string;
  type?: AccountType;
  /** Obrigatória: toda conta pertence a uma instituição. */
  institutionId: string;
  color?: string | null;
  sharedWithFamily?: boolean;
  /**
   * Saldo atual da conta, opcional. Não é "saldo inicial": o servidor o lança como um ajuste
   * (fora dos totais), então o saldo continua vindo das transações. Cartão não aceita.
   */
  openingBalance?: number;
  /** Cartão manual: fechamento e vencimento vão juntos. */
  closingDay?: number;
  dueDay?: number;
  creditLimit?: number;
}

export type UpdateAccountInput = Partial<Omit<CreateAccountInput, "openingBalance" | "closingDay" | "dueDay" | "creditLimit">> & {
  id: string;
  /** `null` limpa o ciclo / o limite. */
  closingDay?: number | null;
  dueDay?: number | null;
  creditLimit?: number | null;
};

export interface AdjustBalanceInput {
  id: string;
  /** O saldo real da conta hoje; pode ser negativo. */
  balance: number;
  /** AAAA-MM-DD; sem ele o servidor usa hoje. */
  date?: string;
}

export interface AdjustBalanceResult {
  adjusted: boolean;
  balance: number;
  transactionId: string | null;
}

export function useAccounts(includeArchived: boolean = false) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["accounts", user?.id, scope, includeArchived],
    queryFn: () => api.get<Account[]>(withScope(`/accounts?includeArchived=${includeArchived}`, scope)),
    enabled: !!user,
  });
}

/**
 * Contas do próprio usuário, sempre na visão individual. Use em seletores de conta de
 * formulários (lançar transação, importar, vincular meta): contas compartilhadas por
 * outros membros aparecem na visão familiar, mas são somente leitura.
 */
export function useOwnAccounts() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["accounts", user?.id, "self", false],
    queryFn: () => api.get<Account[]>("/accounts?includeArchived=false"),
    enabled: !!user,
  });
}

export function useAccountsSummary() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["accounts-summary", user?.id, scope],
    queryFn: () => api.get<AccountsSummary>(withScope("/accounts/summary", scope)),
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
      // Com saldo informado, a criação também lança o ajuste na lista de transações.
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
    },
  });
}

/** Acerta o saldo de uma conta manual: o servidor lança só a diferença como ajuste. */
export function useAdjustAccountBalance() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...body }: AdjustBalanceInput) =>
      api.post<AdjustBalanceResult>(`/accounts/${id}/adjust-balance`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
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
