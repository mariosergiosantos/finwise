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

/** O que o admin-service devolve: o admin vem aninhado. */
interface AuditEntryRaw extends Omit<AuditEntry, "adminEmail"> {
  admin?: { id: string; email: string; role: string } | null;
}

/** A tela escolhe so o dia; o servico exige data-hora ISO, entao o dia vira [00:00:00, 23:59:59.999] local. */
function dayBoundary(day: string, end: boolean): string {
  const [year, month, date] = day.split("-").map(Number);
  return (end ? new Date(year, month - 1, date, 23, 59, 59, 999) : new Date(year, month - 1, date)).toISOString();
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
  const { from, to, ...rest } = params;
  const qs = new URLSearchParams(
    Object.fromEntries(
      Object.entries({
        page: "1",
        limit: "50",
        ...rest,
        ...(from ? { from: dayBoundary(from, false) } : {}),
        ...(to ? { to: dayBoundary(to, true) } : {}),
      })
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => [k, String(v)])
    )
  ).toString();

  return useQuery({
    queryKey: ["audit-log", admin?.id, params],
    queryFn: () => api.get<{ logs: AuditEntryRaw[]; total: number; page: number; limit: number }>(`/admin/audit-log?${qs}`),
    select: (raw) => ({
      data: raw.logs.map(({ admin, ...entry }): AuditEntry => ({ ...entry, adminEmail: admin?.email })),
      total: raw.total,
      page: raw.page,
      totalPages: Math.ceil(raw.total / raw.limit),
    }),
    enabled: !!admin,
  });
}
