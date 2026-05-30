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
