import { adminPrisma } from './admin-prisma';

/**
 * Persiste uma ação administrativa no audit log.
 * Toda mutação feita por um admin deve chamar esta função.
 */
export async function logAdminAction(params: {
  adminId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  payload?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await adminPrisma.adminAuditLog.create({
      data: {
        adminId: params.adminId,
        action: params.action,
        targetType: params.targetType ?? null,
        targetId: params.targetId ?? null,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        payload: params.payload ? (params.payload as any) : undefined,
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    // Log de auditoria nunca deve quebrar a operação principal,
    // mas o erro deve ser registrado para investigação.
    console.error('[Audit] Falha ao persistir audit log:', err);
  }
}
