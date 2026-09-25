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

export async function stubNotificationServiceAccept(baseUrl: string): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: {
        method: 'POST',
        urlPath: '/internal/notifications',
      },
      response: {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { notificationId: 'stub-notification-id', status: 'QUEUED' },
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
