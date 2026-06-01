import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

interface UpdateProfileInput {
  displayName?: string;
}

interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export function useUpdateProfile() {
  const { refreshUser } = useAuth();
  return useMutation({
    mutationFn: (data: UpdateProfileInput) =>
      api.put<void>("/auth/me", data),
    onSuccess: () => {
      refreshUser?.();
      toast.success("Perfil atualizado com sucesso.");
    },
    onError: () => {
      toast.error("Erro ao atualizar perfil.");
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (data: ChangePasswordInput) =>
      api.put<void>("/auth/password", data),
    onSuccess: () => {
      toast.success("Senha alterada com sucesso.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao alterar senha.");
    },
  });
}

export function useUploadAvatar() {
  const { refreshUser } = useAuth();
  return useMutation({
    mutationFn: (file: File) =>
      api.upload<{ avatarUrl: string }>("/auth/avatar", file),
    onSuccess: () => {
      refreshUser?.();
      toast.success("Foto atualizada com sucesso.");
    },
    onError: () => {
      toast.error("Erro ao atualizar foto.");
    },
  });
}

