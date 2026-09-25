/**
 * Helpers para programar o WireMock que faz o papel do billing-service nos testes de
 * integracao do wealth-service. Espelha `core-finance-service/src/test/integration/helpers/wiremock.ts`.
 */

export type SubscriptionFeatureInfo = {
  featureKey: string;
  limit: number | null;
};

type PlanType = 'FREE' | 'PRO' | 'FAMILY';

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

/** Limpa os stubs e o historico de requisicoes (usado nas contagens). */
export async function resetWiremock(baseUrl: string): Promise<void> {
  await waitForWiremock(baseUrl);
  await fetch(`${baseUrl}/__admin/mappings`, { method: 'DELETE' });
  await fetch(`${baseUrl}/__admin/requests`, { method: 'DELETE' });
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

// GET /internal/subscriptions/:userId/features -> SubscriptionSnapshot

/**
 * Programa o snapshot de assinatura de um usuario. A presenca de `wealth_management`
 * em `features` libera investimentos, financiamentos e instituicoes. Stubs de mesma
 * prioridade: o mais recente vence (usado para simular upgrade no meio do teste).
 */
export async function stubBillingFeatures(
  baseUrl: string,
  userId: string,
  features: SubscriptionFeatureInfo[],
  planType: PlanType = 'PRO',
): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: { method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: {
        userId,
        planType,
        effectivePlanType: planType,
        status: 'ACTIVE',
        features,
        generatedAt: new Date().toISOString(),
      },
    },
  });
}

/** Billing respondendo erro na consulta de features de um usuario. */
export async function stubBillingFeaturesFailure(
  baseUrl: string,
  userId: string,
  status = 500,
): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: { method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` },
    response: {
      status,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { message: 'Billing indisponivel' },
    },
  });
}

/** Quantas vezes o wealth consultou as features do usuario no billing. */
export async function countBillingFeatureRequests(baseUrl: string, userId: string): Promise<number> {
  const response = await fetch(`${baseUrl}/__admin/requests/count`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` }),
  });
  const { count } = (await response.json()) as { count: number };
  return count;
}

/** Features de um plano PRO, como o billing devolve depois da migration do bug 6. */
export function proFeatures(): SubscriptionFeatureInfo[] {
  return [
    { featureKey: 'transactions_per_month', limit: null },
    { featureKey: 'budgets_active', limit: null },
    { featureKey: 'ai_categorization', limit: null },
    { featureKey: 'invoice_parsing', limit: null },
    { featureKey: 'advanced_analytics', limit: null },
    { featureKey: 'accounts_active', limit: null },
    { featureKey: 'goals_active', limit: null },
    { featureKey: 'wealth_management', limit: null },
  ];
}

/** Features de um plano FREE: sem `wealth_management`. */
export function freeFeatures(): SubscriptionFeatureInfo[] {
  return [
    { featureKey: 'transactions_per_month', limit: 50 },
    { featureKey: 'budgets_active', limit: 3 },
    { featureKey: 'accounts_active', limit: 2 },
    { featureKey: 'goals_active', limit: 2 },
  ];
}
