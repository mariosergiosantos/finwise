import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface AdminRecord {
  id: string;
  email: string;
  role: "SUPERADMIN" | "SUPPORT";
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export function useAdmins() {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["admins", admin?.id],
    queryFn: () => api.get<AdminRecord[]>("/admin/admins"),
    enabled: !!admin,
  });
}

export function useCreateAdmin() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: { email: string; password: string; role: "SUPERADMIN" | "SUPPORT" }) =>
      api.post<AdminRecord>("/admin/admins", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admins", admin?.id] }),
  });
}

export function useUpdateAdmin(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: { role?: "SUPERADMIN" | "SUPPORT"; isActive?: boolean }) =>
      api.patch<AdminRecord>(`/admin/admins/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admins", admin?.id] }),
  });
}

export function useResetAdminPassword(id: string) {
  return useMutation({
    mutationFn: (newPassword: string) =>
      api.post(`/admin/admins/${id}/reset-password`, { newPassword }),
  });
}
