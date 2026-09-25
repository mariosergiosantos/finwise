import type { SubscriptionStatus } from '../../../lib/billing-service.client';

/**
 * Helpers para programar o WireMock que faz o papel dos tres vizinhos HTTP do
 * core-finance-service (billing, auth e ai). Todos apontam para a mesma base URL.
 */

export type SubscriptionFeatureInfo = {
  featureKey: string;
  limit: number | null;
};

export type SubscriptionSnapshot = {
  userId: string;
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: SubscriptionStatus;
  features: SubscriptionFeatureInfo[];
  generatedAt: string;
};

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

async function postMapping(baseUrl: string, mapping: unknown): Promise<void> {
  await waitForWiremock(baseUrl);
  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(mapping),
  });
  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}

// ───────────────────────── billing-service ─────────────────────────
// GET /internal/subscriptions/:userId/features -> SubscriptionSnapshot

/**
 * Programa o snapshot de assinatura para um usuario especifico.
 * `features` controla os feature-gates (presenca = acesso) e os limites
 * (transactions_per_month / budgets_active).
 */
export async function stubBillingFeatures(
  baseUrl: string,
  userId: string,
  features: SubscriptionFeatureInfo[],
  planType: 'FREE' | 'PRO' | 'FAMILY' = 'PRO',
): Promise<void> {
  const snapshot: SubscriptionSnapshot = {
    userId,
    planType,
    effectivePlanType: planType,
    status: 'ACTIVE',
    features,
    generatedAt: new Date().toISOString(),
  };

  await postMapping(baseUrl, {
    priority: 1,
    request: {
      method: 'GET',
      urlPath: `/internal/subscriptions/${userId}/features`,
    },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: snapshot,
    },
  });
}

// GET /internal/subscriptions/:userId/family -> integrantes ativos do grupo familiar

/**
 * Programa o grupo familiar ativo visto por cada integrante (o billing responde o
 * mesmo `memberIds` para todos os membros do grupo).
 */
export async function stubBillingFamily(baseUrl: string, memberIds: string[]): Promise<void> {
  for (const userId of memberIds) {
    await postMapping(baseUrl, {
      priority: 1,
      request: {
        method: 'GET',
        urlPath: `/internal/subscriptions/${userId}/family`,
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { userId, familyGroupId: memberIds.length > 1 ? 'family-group-1' : null, memberIds },
      },
    });
  }
}

/**
 * Conjunto de features de um plano PRO (todos os gates liberados, sem limites).
 */
export function proFeatures(): SubscriptionFeatureInfo[] {
  return [
    { featureKey: 'transactions_per_month', limit: null },
    { featureKey: 'budgets_active', limit: null },
    { featureKey: 'ai_categorization', limit: null },
    { featureKey: 'invoice_parsing', limit: null },
    { featureKey: 'advanced_analytics', limit: null },
    { featureKey: 'accounts_active', limit: null },
    { featureKey: 'goals_active', limit: null },
  ];
}

/**
 * Conjunto de features de um plano FREE: gates pagos ausentes, limites baixos.
 */
export function freeFeatures(
  overrides: Partial<{ transactions: number; budgets: number; accounts: number; goals: number }> = {},
): SubscriptionFeatureInfo[] {
  return [
    { featureKey: 'transactions_per_month', limit: overrides.transactions ?? 50 },
    { featureKey: 'budgets_active', limit: overrides.budgets ?? 3 },
    { featureKey: 'accounts_active', limit: overrides.accounts ?? 2 },
    { featureKey: 'goals_active', limit: overrides.goals ?? 2 },
  ];
}

// ───────────────────────── auth-service ─────────────────────────
// GET /internal/users/:userId/consent -> { userId, consents }

export async function stubAuthConsent(
  baseUrl: string,
  userId: string,
  aiProcessing: boolean,
): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: {
      method: 'GET',
      urlPath: `/internal/users/${userId}/consent`,
    },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: {
        userId,
        consents: {
          cookiesFunctional: true,
          cookiesAnalytics: true,
          marketingEmails: false,
          aiProcessing,
          updatedAt: new Date().toISOString(),
        },
      },
    },
  });
}

export async function stubAuthConsentNotFound(baseUrl: string, userId: string): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: {
      method: 'GET',
      urlPath: `/internal/users/${userId}/consent`,
    },
    response: {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { message: 'Consent not found' },
    },
  });
}

// ───────────────────────── ai-service ─────────────────────────
// POST /internal/categorize -> { results: AiCategorizedResult[] }
// POST /internal/extract    -> { transactions: AiExtractedTransaction[] }

/**
 * Programa o /internal/categorize devolvendo `results` exatamente.
 */
export async function stubAiCategorize(
  baseUrl: string,
  results: Array<Record<string, unknown>>,
): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: {
      method: 'POST',
      urlPath: '/internal/categorize',
    },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { results },
    },
  });
}

export async function stubAiExtract(
  baseUrl: string,
  transactions: Array<Record<string, unknown>>,
): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: {
      method: 'POST',
      urlPath: '/internal/extract',
    },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { transactions },
    },
  });
}

// ───────────────────────── auth-service (usuario por id) ─────────────────────────
// GET /internal/users/:id -> InternalUserSnapshot
// notification-service consome via getInternalUserById (e-mail de orcamento estourado)

export type AuthUserSnapshot = {
  id: string;
  email: string;
  deletedAt: string | null;
  purgeScheduledAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export async function stubAuthUserById(baseUrl: string, snapshot: AuthUserSnapshot): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: {
      method: 'GET',
      urlPath: `/internal/users/${snapshot.id}`,
    },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: snapshot,
    },
  });
}

// ───────────────────────── auth-service (preferencias de notificacao) ─────────────────────────
// GET /internal/users/:id/notification-preferences -> { userId, notificationPreferences }
// core-finance-service consome via getInternalNotificationPreferences (notifyUser decide os canais)

export type NotificationPreferencesSnapshot = {
  phoneNumber: string | null;
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
};

export async function stubAuthNotificationPreferences(
  baseUrl: string,
  userId: string,
  preferences: NotificationPreferencesSnapshot,
): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: {
      method: 'GET',
      urlPath: `/internal/users/${userId}/notification-preferences`,
    },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { userId, notificationPreferences: preferences },
    },
  });
}

// ───────────────────────── notification-service ─────────────────────────
// POST /internal/notifications -> sempre aceita (202)

export async function stubNotificationServiceAccept(baseUrl: string): Promise<void> {
  await postMapping(baseUrl, {
    request: {
      method: 'POST',
      urlPath: '/internal/notifications',
    },
    response: {
      status: 202,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { notificationId: 'stub-notification-id', status: 'QUEUED' },
    },
  });
}

export type WiremockRequest = {
  request: {
    url: string;
    body?: string;
    bodyAsJson?: Record<string, unknown>;
  };
};

export async function findWiremockRequests(baseUrl: string, urlPath: string): Promise<WiremockRequest[]> {
  const res = await fetch(`${baseUrl}/__admin/requests`);
  const { requests } = (await res.json()) as { requests: WiremockRequest[] };

  return requests
    .filter((r) => r.request.url === urlPath)
    .map((r) => ({
      ...r,
      request: {
        ...r.request,
        bodyAsJson: r.request.body ? JSON.parse(r.request.body) : undefined,
      },
    }));
}
