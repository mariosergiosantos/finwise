import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

const NOT_FOUND = 404;
const FORBIDDEN = 403;
const CONSENT_REQUIRED_CODE = "OPEN_FINANCE_CONSENT_REQUIRED";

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
}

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

  return () => {
    for (const family of ["open-finance", "accounts", "transactions", "investments", "financings"]) {
      queryClient.invalidateQueries({ queryKey: [family] });
    }
  };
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
