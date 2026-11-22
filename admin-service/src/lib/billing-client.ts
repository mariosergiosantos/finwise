import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

class ServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function call<T>(method: string, path: string, body?: unknown, actingAdminId?: string, actingAdminRole?: string): Promise<T> {
  const headers: Record<string, string> = {
    'x-service-token': signInternalToken('billing-service'),
    'x-correlation-id': getLogContext().correlationId,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (actingAdminId) headers['X-Acting-Admin-Id'] = actingAdminId;
  if (actingAdminRole) headers['X-Acting-Admin-Role'] = actingAdminRole;

  const res = await fetch(`${env.BILLING_SERVICE_URL}/internal/admin${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return {} as T;

  const data = await res.json() as { message?: string } & T;
  if (!res.ok) throw new ServiceError((data as { message?: string }).message ?? 'Erro no billing-service', res.status);
  return data as T;
}

export type FeatureType = 'BOOLEAN' | 'LIMIT';
export interface Feature {
  id: string; key: string; label: string; description: string | null;
  type: FeatureType; unit: string | null; sortOrder: number;
  createdAt: string; updatedAt: string;
}
export interface PlanFeature {
  featureId: string; key: string; label: string;
  type: FeatureType; unit: string | null; limit: number | null;
}
export interface MarketingFeature { text: string; included: boolean }
export interface Plan {
  id: string; name: string; type: string; price: number;
  description: string | null; isActive: boolean; features: PlanFeature[];
  summary?: string | null; period?: string; ctaLabel?: string | null;
  popular?: boolean; highlights?: string[]; marketingFeatures?: MarketingFeature[];
  createdAt: string; updatedAt: string;
}
export interface Promotion {
  id: string; name: string; description: string | null;
  discountType: string; discountValue: number;
  applicablePlanId: string | null; maxRedemptions: number | null;
  currentRedemptions: number; status: string; isPublic: boolean;
  createdByAdminId: string; startsAt: string; expiresAt: string | null;
  createdAt: string; updatedAt: string;
}
export interface Coupon {
  id: string; promotionId: string; code: string;
  maxUses: number | null; currentUses: number;
  restrictedToUserId: string | null; isRevoked: boolean;
  expiresAt: string | null; createdAt: string;
}
export interface UserSubscription {
  id: string; userId: string; planId: string; planName: string; planType: string; status: string;
  trialEndsAt: string | null; hadTrial: boolean; currentPeriodEnd: string | null;
  features: Array<{ featureKey: string; limit: number | null }>;
  createdAt: string; updatedAt: string;
}
export interface SubscriberBreakdown { total: number; pro: number; family: number }
export interface ChurnMetrics {
  periodDays: number; canceledCount: number; scheduledCancellations: number; ratePercent: number | null;
}
export interface DashboardSnapshot {
  mrr: number; activeSubscribers: SubscriberBreakdown; trialSubscribers: SubscriberBreakdown;
  churn: ChurnMetrics; arpu: number | null; ltv: number | null;
}
export interface RevenueMonth { month: string; totalPaid: number; invoiceCount: number }
export interface BillingMetrics {
  snapshot: DashboardSnapshot; revenueByMonth: RevenueMonth[]; generatedAt: string;
}

export const billingClient = {
  // Plans
  listPlans: (admin?: { id: string; role: string }) =>
    call<Plan[]>('GET', '/plans', undefined, admin?.id, admin?.role),
  getPlan: (id: string, admin?: { id: string; role: string }) =>
    call<Plan>('GET', `/plans/${id}`, undefined, admin?.id, admin?.role),
  createPlan: (body: unknown, admin: { id: string; role: string }) =>
    call<Plan>('POST', '/plans', body, admin.id, admin.role),
  updatePlan: (id: string, body: unknown, admin: { id: string; role: string }) =>
    call<Plan>('PUT', `/plans/${id}`, body, admin.id, admin.role),
  updatePlanStatus: (id: string, body: unknown, admin: { id: string; role: string }) =>
    call<Plan>('PATCH', `/plans/${id}/status`, body, admin.id, admin.role),
  replacePlanFeatures: (id: string, body: unknown, admin: { id: string; role: string }) =>
    call<Plan>('PUT', `/plans/${id}/features`, body, admin.id, admin.role),

  // Feature catalog
  listFeatures: (admin?: { id: string; role: string }) =>
    call<Feature[]>('GET', '/features', undefined, admin?.id, admin?.role),
  createFeature: (body: unknown, admin: { id: string; role: string }) =>
    call<Feature>('POST', '/features', body, admin.id, admin.role),
  updateFeature: (id: string, body: unknown, admin: { id: string; role: string }) =>
    call<Feature>('PUT', `/features/${id}`, body, admin.id, admin.role),
  deleteFeature: (id: string, admin: { id: string; role: string }) =>
    call<void>('DELETE', `/features/${id}`, undefined, admin.id, admin.role),

  // Promotions
  listPromotions: (query: Record<string, unknown>, admin?: { id: string; role: string }) => {
    const qs = new URLSearchParams(Object.fromEntries(
      Object.entries(query).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]),
    )).toString();
    return call<{ promotions: Promotion[]; total: number; page: number; limit: number }>(
      'GET', `/promotions${qs ? `?${qs}` : ''}`, undefined, admin?.id, admin?.role,
    );
  },
  getPromotion: (id: string, admin?: { id: string; role: string }) =>
    call<Promotion & { coupons: Coupon[] }>('GET', `/promotions/${id}`, undefined, admin?.id, admin?.role),
  createPromotion: (body: unknown, admin: { id: string; role: string }) =>
    call<Promotion>('POST', '/promotions', body, admin.id, admin.role),
  updatePromotion: (id: string, body: unknown, admin: { id: string; role: string }) =>
    call<Promotion>('PUT', `/promotions/${id}`, body, admin.id, admin.role),
  updatePromotionStatus: (id: string, body: unknown, admin: { id: string; role: string }) =>
    call<Promotion>('PATCH', `/promotions/${id}/status`, body, admin.id, admin.role),
  deletePromotion: (id: string, admin: { id: string; role: string }) =>
    call<Promotion>('DELETE', `/promotions/${id}`, undefined, admin.id, admin.role),

  // Coupons
  listCoupons: (query: { promotionId?: string }, admin?: { id: string; role: string }) => {
    const qs = query.promotionId ? `?promotionId=${query.promotionId}` : '';
    return call<Coupon[]>('GET', `/coupons${qs}`, undefined, admin?.id, admin?.role);
  },
  createCoupon: (body: unknown, admin: { id: string; role: string }) =>
    call<Coupon>('POST', '/coupons', body, admin.id, admin.role),
  revokeCoupon: (id: string, admin: { id: string; role: string }) =>
    call<Coupon>('PATCH', `/coupons/${id}/revoke`, undefined, admin.id, admin.role),
  getCouponUsage: (code: string, admin?: { id: string; role: string }) =>
    call<Coupon & { redemptions: unknown[] }>('GET', `/coupons/${code}/usage`, undefined, admin?.id, admin?.role),

  // User subscriptions
  getUserSubscription: (userId: string, admin?: { id: string; role: string }) =>
    call<UserSubscription>('GET', `/users/${userId}/subscription`, undefined, admin?.id, admin?.role),
  overrideSubscription: (userId: string, body: unknown, admin: { id: string; role: string }) =>
    call<UserSubscription>('POST', `/users/${userId}/subscription/override`, body, admin.id, admin.role),
  applyCouponToUser: (userId: string, body: unknown, admin: { id: string; role: string }) =>
    call<unknown>('POST', `/users/${userId}/subscription/coupon`, body, admin.id, admin.role),

  // Dashboard de métricas de negócio
  getBillingMetrics: (params: { months?: number }, admin?: { id: string; role: string }) => {
    const qs = params.months !== undefined ? `?months=${params.months}` : '';
    return call<BillingMetrics>('GET', `/metrics${qs}`, undefined, admin?.id, admin?.role);
  },
};
