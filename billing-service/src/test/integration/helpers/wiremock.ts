export type AuthUserSnapshot = {
  id: string;
  email: string;
  deletedAt: string | null;
  purgeScheduledAt: string | null;
  createdAt: string;
  updatedAt: string;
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
  // Limpa também o diário de requisições — sem isso, `findWiremockRequests` acumula
  // chamadas de testes anteriores e um `toHaveLength(0)` num teste posterior falha.
  await fetch(`${baseUrl}/__admin/requests`, { method: 'DELETE' });
}

/**
 * Stub do auth-service: GET /internal/users/by-email?email=<email>.
 * billing-service consome esse endpoint via getInternalUserByEmail (convite familiar).
 * Registra um snapshot que responde quando o query param `email` casar.
 */
export async function stubAuthUserByEmail(
  baseUrl: string,
  snapshot: AuthUserSnapshot,
): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      priority: 1,
      request: {
        method: 'GET',
        urlPath: '/internal/users/by-email',
        queryParameters: {
          email: { equalTo: snapshot.email },
        },
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: snapshot,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}

/**
 * Stub catch-all que devolve 404 para qualquer lookup por e-mail não registrado.
 * Replica o comportamento do auth-service (404 → usuário inexistente).
 */
export async function stubAuthUserNotFound(baseUrl: string): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      priority: 10,
      request: {
        method: 'GET',
        urlPath: '/internal/users/by-email',
      },
      response: {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { message: 'User not found' },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}

/**
 * Stub do auth-service: GET /internal/users/:id.
 * billing-service consome esse endpoint via getInternalUserById (e-mails de trial/troca de plano).
 */
export async function stubAuthUserById(baseUrl: string, snapshot: AuthUserSnapshot): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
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
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}

/**
 * Stub do auth-service: GET /internal/users/:id/notification-preferences.
 * billing-service consome esse endpoint via getInternalNotificationPreferences (notifyUser
 * decide os canais habilitados a partir da resposta).
 */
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
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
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
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}

/**
 * Stub do auth-service: POST /internal/users/batch.
 * billing-service consome esse endpoint via getInternalUsersByIds (rotulos de membros da familia).
 */
export async function stubAuthUsersBatch(
  baseUrl: string,
  users: Array<{ id: string; email: string; displayName: string | null }>,
): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      priority: 1,
      request: {
        method: 'POST',
        urlPath: '/internal/users/batch',
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { users },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}

/**
 * Stub do notification-service: POST /internal/notifications sempre aceita (202).
 */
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

/**
 * Stub do gateway de pagamento (formato Stripe): POST /v1/checkout/sessions sempre aceita
 * e devolve uma sessão de checkout fixa — suficiente para testar o fluxo de criação de
 * checkout do billing-service sem depender de uma conta Stripe real.
 */
export async function stubPaymentCheckoutSession(
  baseUrl: string,
  session: { id: string; url: string },
): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: {
        method: 'POST',
        urlPath: '/v1/checkout/sessions',
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: session,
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
    .map((r) => {
      // Nem todo corpo capturado é JSON (ex.: o gateway de pagamento usa
      // application/x-www-form-urlencoded) — nesse caso `bodyAsJson` fica undefined e o
      // chamador usa `request.body` como string crua.
      let bodyAsJson: Record<string, unknown> | undefined;
      if (r.request.body) {
        try {
          bodyAsJson = JSON.parse(r.request.body);
        } catch {
          bodyAsJson = undefined;
        }
      }

      return { ...r, request: { ...r.request, bodyAsJson } };
    });
}
