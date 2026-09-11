import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export interface NotificationPreferences {
  phoneNumber: string | null;
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
  updatedAt: string | null;
}

export interface UpdateNotificationPreferencesInput {
  phoneNumber?: string | null;
  emailEnabled?: boolean;
  smsEnabled?: boolean;
  whatsappEnabled?: boolean;
}

export function useNotificationPreferences() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["notification-preferences", user?.id],
    queryFn: () => api.get<NotificationPreferences>("/auth/me/notification-preferences"),
    enabled: !!user,
  });
}

export function useUpdateNotificationPreferences() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateNotificationPreferencesInput) =>
      api.put<NotificationPreferences>("/auth/me/notification-preferences", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notification-preferences", user?.id] });
      toast.success("Preferências de notificação atualizadas.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao atualizar preferências de notificação.");
    },
  });
}
