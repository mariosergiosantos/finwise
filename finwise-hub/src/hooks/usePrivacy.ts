import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { useAuth } from "@/hooks/useAuth";

export interface ConsentRecord {
  cookiesFunctional: boolean;
  cookiesAnalytics: boolean;
  marketingEmails: boolean;
  aiProcessing: boolean;
  openFinance?: boolean;
  updatedAt?: string;
}

export interface ExportRequest {
  id: string;
  status: "pending" | "processing" | "ready" | "failed";
  createdAt: string;
  completedAt?: string;
  downloadUrl?: string;
  expiresAt?: string;
}

export const privacyKeys = {
  all: ["privacy"] as const,
  consents: (userId?: string) => [...privacyKeys.all, "consents", userId] as const,
  exportRequests: (userId?: string) => [...privacyKeys.all, "exportRequests", userId] as const,
};

export function useConsents() {
  const { user } = useAuth();
  return useQuery({
    queryKey: privacyKeys.consents(user?.id),
    queryFn: () => api.get<ConsentRecord>("/me/consents"),
    enabled: !!user,
  });
}

export function useUpdateConsents() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<ConsentRecord>) => api.post<ConsentRecord>("/me/consents", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: privacyKeys.consents(user?.id) });
      toast.success("Preferências de consentimento atualizadas.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao atualizar consentimentos.");
    },
  });
}

export const EXPORT_POLL_INTERVAL_MS = 4000;

/** Atualiza a lista sozinha enquanto houver pedido na fila ou em processamento (AUTH-07). */
export function exportRefetchInterval(requests: ExportRequest[] | undefined): number | false {
  const inProgress = requests?.some((req) => req.status === "pending" || req.status === "processing");
  return inProgress ? EXPORT_POLL_INTERVAL_MS : false;
}

export function useExportRequests() {
  const { user } = useAuth();
  return useQuery({
    queryKey: privacyKeys.exportRequests(user?.id),
    queryFn: () => api.get<ExportRequest[]>("/me/export/requests"),
    enabled: !!user,
    refetchInterval: (query) => exportRefetchInterval(query.state.data),
  });
}

const DEFAULT_EXPORT_FILENAME = "finwise-meus-dados.gz";

/**
 * Baixa o pacote de dados pronto. O link devolvido pelo backend é um caminho da API que exige o
 * token (só em memória), então um <a href> não funciona: passa por `api.download`, que injeta o
 * token e o prefixo da API, e entrega o arquivo pelo navegador.
 */
export function useDownloadExport() {
  return useMutation({
    mutationFn: async (downloadUrl: string) => {
      const file = await api.download(downloadUrl);
      saveBlob(file.blob, file.filename ?? DEFAULT_EXPORT_FILENAME);
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao baixar a exportação.");
    },
  });
}

export function useRequestExport() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ExportRequest>("/me/export", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: privacyKeys.exportRequests(user?.id) });
      toast.success("Solicitação de exportação registrada. Acompanhe na lista: o download aparece ali quando o arquivo estiver pronto.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao solicitar exportação.");
    },
  });
}

export function useDeleteAccount() {
  const { signOut } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<void>("/me"),
    onSuccess: async () => {
      queryClient.clear();
      await signOut();
      toast.success("Sua conta foi excluída. Sentiremos sua falta.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao excluir conta.");
    },
  });
}
