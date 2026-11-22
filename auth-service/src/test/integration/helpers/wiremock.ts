import type { SubscriptionStatus } from '../../../modules/auth/plan.types';

export type BillingSnapshotStub = {
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: SubscriptionStatus;
  features: Array<{ featureKey: string; limit: number | null }>;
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
  throw new Error(`WireMock não respondeu em ${baseUrl} após ${attempts} tentativas`);
}

export async function resetWiremock(baseUrl: string): Promise<void> {
  await waitForWiremock(baseUrl);
  await fetch(`${baseUrl}/__admin/mappings`, { method: 'DELETE' });
}

export async function registerBillingSnapshotStub(
  baseUrl: string,
  snapshot: BillingSnapshotStub,
): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: {
        method: 'GET',
        urlPathPattern: '/internal/subscriptions/[^/]+/features',
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: {
          userId: 'integration-user',
          ...snapshot,
          generatedAt: new Date().toISOString(),
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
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

/**
 * Rotas internas de dados do usuario no billing-service (exportar, cancelar a cobranca, apagar).
 * Cada uma responde 200 por padrao; passe um status para simular o servico fora do ar.
 */
export async function stubBillingUserData(
  baseUrl: string,
  statuses: Partial<{ export: number; cancel: number; leaveFamily: number; purge: number }> = {},
): Promise<void> {
  await waitForWiremock(baseUrl);

  const mappings = [
    { method: 'GET', urlPathPattern: '/internal/users/[^/]+/export', status: statuses.export ?? 200, body: { service: 'billing-service', data: { subscription: { plan: 'PRO' } } } },
    { method: 'POST', urlPathPattern: '/internal/users/[^/]+/cancel-subscription', status: statuses.cancel ?? 200, body: { service: 'billing-service', cancelled: true } },
    { method: 'POST', urlPathPattern: '/internal/users/[^/]+/leave-family', status: statuses.leaveFamily ?? 200, body: { service: 'billing-service', leftGroup: false, dissolvedOwnGroup: false } },
    { method: 'DELETE', urlPathPattern: '/internal/users/[^/]+', status: statuses.purge ?? 200, body: { service: 'billing-service', deleted: { subscriptions: 1 } } },
  ];

  for (const mapping of mappings) {
    const response = await fetch(`${baseUrl}/__admin/mappings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        priority: 1,
        request: { method: mapping.method, urlPathPattern: mapping.urlPathPattern },
        response: { status: mapping.status, headers: { 'Content-Type': 'application/json' }, jsonBody: mapping.body },
      }),
    });
    if (!response.ok) throw new Error(`Falha ao registrar stub do billing: ${response.status}`);
  }
}

/** Quantas chamadas o WireMock recebeu em um caminho (para conferir, por exemplo, o cancelamento). */
export async function countWiremockRequests(baseUrl: string, method: string, urlPathPattern: string): Promise<number> {
  const response = await fetch(`${baseUrl}/__admin/requests/count`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, urlPathPattern }),
  });
  return ((await response.json()) as { count: number }).count;
}

/** Zera so o historico de requisicoes recebidas (os stubs, inclusive o do snapshot de plano, ficam). */
export async function clearWiremockRequests(baseUrl: string): Promise<void> {
  await fetch(`${baseUrl}/__admin/requests`, { method: 'DELETE' });
}
