/**
 * Helpers para programar o WireMock que faz o papel dos dois vizinhos HTTP do
 * admin-service:
 *   - billing-service      -> {BILLING_SERVICE_URL}/internal/admin/...
 *   - core-finance-service -> {CORE_FINANCE_SERVICE_URL}/internal/admin/categories/...
 * Ambos apontam para a mesma base URL do WireMock.
 */

async function waitForWiremock(baseUrl: string, attempts = 30): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`${baseUrl}/__admin/mappings`);
      if (res.ok) return;
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`WireMock nao respondeu em ${baseUrl} apos ${attempts} tentativas`);
}

export async function resetWiremock(baseUrl: string): Promise<void> {
  await waitForWiremock(baseUrl);
  await fetch(`${baseUrl}/__admin/mappings`, { method: 'DELETE' });
}

type Mapping = {
  priority?: number;
  request: {
    method: string;
    urlPath?: string;
    urlPathPattern?: string;
    queryParameters?: Record<string, { equalTo: string }>;
  };
  response: {
    status: number;
    jsonBody?: unknown;
  };
};

export async function stubJson(
  baseUrl: string,
  method: string,
  pathOrPattern: { urlPath?: string; urlPathPattern?: string; queryParameters?: Record<string, { equalTo: string }> },
  status: number,
  jsonBody?: unknown,
): Promise<void> {
  await waitForWiremock(baseUrl);
  const mapping: Mapping = {
    priority: 1,
    request: { method, ...pathOrPattern },
    response: {
      status,
      ...(jsonBody !== undefined ? { jsonBody } : {}),
    },
  };

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      priority: mapping.priority,
      request: mapping.request,
      response: {
        status: mapping.response.status,
        headers: { 'Content-Type': 'application/json' },
        ...(jsonBody !== undefined ? { jsonBody } : {}),
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}

// ───────────────────────── billing-service (admin) ─────────────────────────

export function samplePlan(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Pro',
    type: 'PRO',
    price: 29.9,
    description: 'Plano profissional',
    isActive: true,
    features: [{ featureKey: 'transactions_per_month', limit: null }],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function samplePromotion(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Black Friday',
    description: null,
    discountType: 'PERCENTAGE',
    discountValue: 20,
    applicablePlanId: null,
    maxRedemptions: null,
    currentRedemptions: 0,
    status: 'DRAFT',
    isPublic: false,
    createdByAdminId: '33333333-3333-4333-8333-333333333333',
    startsAt: now,
    expiresAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function sampleCoupon(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    id: '44444444-4444-4444-8444-444444444444',
    promotionId: '22222222-2222-4222-8222-222222222222',
    code: 'WELCOME10',
    maxUses: null,
    currentUses: 0,
    restrictedToUserId: null,
    isRevoked: false,
    expiresAt: null,
    createdAt: now,
    ...overrides,
  };
}

export function sampleSubscription(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    id: '55555555-5555-4555-8555-555555555555',
    userId: '66666666-6666-4666-8666-666666666666',
    planId: '11111111-1111-4111-8111-111111111111',
    status: 'ACTIVE',
    trialEndsAt: null,
    hadTrial: false,
    createdAt: now,
    updatedAt: now,
    plan: samplePlan(),
    ...overrides,
  };
}

export function sampleFeature(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    id: '88888888-8888-4888-8888-888888888888',
    key: 'ai_categorization',
    label: 'Categorização por IA',
    description: null,
    type: 'BOOLEAN',
    unit: null,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function sampleBillingMetrics(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    snapshot: {
      mrr: 4348.1,
      activeSubscribers: { total: 142, pro: 120, family: 22 },
      trialSubscribers: { total: 18, pro: 15, family: 3 },
      churn: { periodDays: 30, canceledCount: 6, scheduledCancellations: 4, ratePercent: 4.23 },
      arpu: 30.62,
      ltv: 724.11,
    },
    revenueByMonth: [
      { month: '2026-08', totalPaid: 4290.4, invoiceCount: 135 },
      { month: '2026-09', totalPaid: 4348.1, invoiceCount: 138 },
    ],
    generatedAt: new Date().toISOString(),
    ...overrides,
  };
}

// ───────────────────────── core-finance-service (categories) ─────────────────────────

export function sampleSystemCategory(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    id: '77777777-7777-4777-8777-777777777777',
    name: 'Alimentação',
    parentId: null,
    ruleType: 'ESSENTIAL',
    transactionType: 'expense',
    icon: '🍔',
    color: '#FF0000',
    isSystem: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}
