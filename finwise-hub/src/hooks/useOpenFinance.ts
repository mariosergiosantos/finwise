import { useCallback, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

const NOT_FOUND = 404;
const FORBIDDEN = 403;
const CONFLICT = 409;
const TOO_MANY_REQUESTS = 429;
const CONSENT_REQUIRED_CODE = "OPEN_FINANCE_CONSENT_REQUIRED";
const SYNC_COOLDOWN_CODE = "OPEN_FINANCE_SYNC_COOLDOWN";
const SYNC_POLL_MS = 10_000;

/** Famílias de query alimentadas pelos dados que chegam do banco. */
const BANK_DATA_FAMILIES = [
  "open-finance",
  "accounts",
  "accounts-summary",
  "transactions",
  "transactions-summary",
  "investments",
  "investments-summary",
  "financings",
  "financings-summary",
  "dashboard",
  "monthly-stats",
  "analytics-overview",
  "financial-rule",
  "budget-variance",
  "budget-spending",
  // A deteccao de transferencias roda depois do sync e pode criar sugestoes novas.
  "transfer-suggestions",
];

export type ConnectionStatus = "connecting" | "active" | "needs_reconnect" | "error" | "paused";

export interface OpenFinanceConnection {
  id: string;
  connectorName: string;
  status: ConnectionStatus;
  lastErrorCode: string | null;
  lastSyncedAt: string | null;
  consentExpiresAt: string | null;
  pausedAt: string | null;
  accountsCount: number;
  /** Atualização pedida pela pessoa e ainda não concluída. */
  syncing: boolean;
}

export interface SyncBankResponse {
  /** `unavailable`: o banco não aceitou nova coleta agora; relemos o que a Pluggy já tinha. */
  bankRefresh: "requested" | "unavailable";
}

export type SyncBankError =
  | { kind: "cooldown"; retryAfterMinutes: number }
  | { kind: "reconnect" }
  | { kind: "other" };

export interface ConnectTokenResponse {
  connectToken: string;
  connectorIds: number[];
  /** Presente ao reconectar: o widget atualiza este item em vez de criar outro. */
  itemId?: string;
}

export interface CardBill {
  id: string;
  dueDate: string;
  totalAmount: number;
  minimumPayment: number | null;
}

export interface Commitments {
  total: number;
  months: Array<{ month: string; amount: number }>;
}

const queryKeys = {
  connections: (userId?: string) => ["open-finance", "connections", userId] as const,
  bills: (userId?: string, accountId?: string | null) => ["open-finance", "bills", userId, accountId] as const,
  commitments: (userId?: string) => ["open-finance", "commitments", userId] as const,
};

function isDisabledError(error: unknown): boolean {
  return error instanceof ApiError && error.status === NOT_FOUND;
}

export function isConsentRequiredError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === FORBIDDEN &&
    (error.body as { code?: string } | null)?.code === CONSENT_REQUIRED_CODE
  );
}

/**
 * Conexões do usuário. Com OPEN_FINANCE_ENABLED=false as rotas não existem no backend: o
 * 404 significa que a funcionalidade está desligada, e a tela simplesmente não a mostra.
 */
export function useOpenFinanceConnections() {
  const { user } = useAuth();

  const query = useQuery({
    queryKey: queryKeys.connections(user?.id),
    queryFn: () => api.get<OpenFinanceConnection[]>("/open-finance/connections"),
    enabled: !!user,
    retry: (failureCount, error) => !isDisabledError(error) && failureCount < 3,
    // Só consulta de novo enquanto houver atualização em andamento.
    refetchInterval: (current) => (current.state.data?.some((connection) => connection.syncing) ? SYNC_POLL_MS : false),
  });

  return {
    ...query,
    enabled: query.isSuccess,
    connections: query.data ?? [],
  };
}

export function useConnectToken() {
  return useMutation({
    mutationFn: (connectionId?: string) =>
      api.post<ConnectTokenResponse>("/open-finance/connect-token", connectionId ? { connectionId } : {}),
  });
}

function useInvalidateBankData() {
  const queryClient = useQueryClient();

  return useCallback(() => {
    for (const family of BANK_DATA_FAMILIES) {
      queryClient.invalidateQueries({ queryKey: [family] });
    }
  }, [queryClient]);
}

/** Dispara a atualização no backend; a conclusão chega pela listagem de conexões (`syncing`). */
export function useSyncBank() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (connectionId: string) =>
      api.post<SyncBankResponse>(`/open-finance/connections/${connectionId}/sync`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.connections(user?.id) }),
  });
}

export function describeSyncError(error: unknown): SyncBankError {
  if (!(error instanceof ApiError)) return { kind: "other" };

  const body = error.body as { code?: string; retryAfterSeconds?: number } | null;

  if (error.status === TOO_MANY_REQUESTS && body?.code === SYNC_COOLDOWN_CODE) {
    return { kind: "cooldown", retryAfterMinutes: Math.max(1, Math.ceil((body.retryAfterSeconds ?? 60) / 60)) };
  }

  if (error.status === CONFLICT) return { kind: "reconnect" };

  return { kind: "other" };
}

/** Quando uma atualização em andamento termina, recarrega o que veio do banco. */
export function useRefreshWhenSyncEnds(connections: OpenFinanceConnection[]) {
  const invalidate = useInvalidateBankData();
  const syncingIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    const current = new Set(connections.filter((connection) => connection.syncing).map((connection) => connection.id));
    const finished = [...syncingIds.current].some((id) => !current.has(id));

    syncingIds.current = current;
    if (finished) invalidate();
  }, [connections, invalidate]);
}

export function useConfirmConnection() {
  const invalidate = useInvalidateBankData();

  return useMutation({
    mutationFn: (itemId: string) => api.post<{ id: string }>("/open-finance/connections", { itemId }),
    onSuccess: invalidate,
  });
}

export function useDisconnectBank() {
  const invalidate = useInvalidateBankData();

  return useMutation({
    mutationFn: ({ id, keepData }: { id: string; keepData: boolean }) =>
      api.delete(`/open-finance/connections/${id}?keepData=${keepData}`),
    onSuccess: invalidate,
  });
}

export function useCardBills(accountId: string | null) {
  const { user } = useAuth();

  return useQuery({
    queryKey: queryKeys.bills(user?.id, accountId),
    queryFn: () => api.get<CardBill[]>(`/open-finance/accounts/${accountId}/bills`),
    enabled: !!user && !!accountId,
  });
}

export function useCommitments(enabled: boolean) {
  const { user } = useAuth();

  return useQuery({
    queryKey: queryKeys.commitments(user?.id),
    queryFn: () => api.get<Commitments>("/open-finance/commitments"),
    enabled: !!user && enabled,
  });
}
