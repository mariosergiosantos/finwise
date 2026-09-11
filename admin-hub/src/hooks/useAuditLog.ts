import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface AuditEntry {
  id: string;
  adminId: string;
  adminEmail?: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  payload: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface AuditLogParams {
  page?: number;
  limit?: number;
  adminId?: string;
  action?: string;
  targetType?: string;
  from?: string;
  to?: string;
}

export function useAuditLog(params: AuditLogParams = {}) {
  const { admin } = useAdminAuth();
  const qs = new URLSearchParams(
    Object.fromEntries(
      Object.entries({ page: "1", limit: "50", ...params })
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => [k, String(v)])
    )
  ).toString();

  return useQuery({
    queryKey: ["audit-log", admin?.id, params],
    queryFn: () => api.get<{ logs: AuditEntry[]; total: number; page: number; limit: number }>(`/admin/audit-log?${qs}`),
    select: (raw) => ({
      data: raw.logs,
      total: raw.total,
      page: raw.page,
      totalPages: Math.ceil(raw.total / raw.limit),
    }),
    enabled: !!admin,
  });
}
