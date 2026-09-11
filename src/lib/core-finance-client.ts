import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

async function call<T>(method: string, path: string, body?: unknown, actingAdminId?: string, actingAdminRole?: string): Promise<T> {
  const headers: Record<string, string> = {
    'x-service-token': signInternalToken('core-finance-service'),
    'x-correlation-id': getLogContext().correlationId,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (actingAdminId) headers['X-Acting-Admin-Id'] = actingAdminId;
  if (actingAdminRole) headers['X-Acting-Admin-Role'] = actingAdminRole;

  const res = await fetch(`${env.CORE_FINANCE_SERVICE_URL}/internal/admin/categories${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return {} as T;

  const data = await res.json() as T;
  if (!res.ok) {
    const msg = (data as { message?: string }).message ?? 'Erro no core-finance-service';
    throw Object.assign(new Error(msg), { statusCode: res.status });
  }
  return data;
}

export interface SystemCategory {
  id: string; name: string; parentId: string | null;
  ruleType: string | null; transactionType: string | null;
  icon: string | null; color: string | null;
  isSystem: boolean; createdAt: string; updatedAt: string;
  children?: SystemCategory[];
}

export const coreFinanceClient = {
  listSystemCategories: (admin?: { id: string; role: string }) =>
    call<SystemCategory[]>('GET', '/', undefined, admin?.id, admin?.role),
  getSystemCategory: (id: string, admin?: { id: string; role: string }) =>
    call<SystemCategory>('GET', `/${id}`, undefined, admin?.id, admin?.role),
  createSystemCategory: (body: unknown, admin: { id: string; role: string }) =>
    call<SystemCategory>('POST', '/', body, admin.id, admin.role),
  updateSystemCategory: (id: string, body: unknown, admin: { id: string; role: string }) =>
    call<SystemCategory>('PATCH', `/${id}`, body, admin.id, admin.role),
  deleteSystemCategory: (id: string, admin: { id: string; role: string }) =>
    call<void>('DELETE', `/${id}`, undefined, admin.id, admin.role),
};
