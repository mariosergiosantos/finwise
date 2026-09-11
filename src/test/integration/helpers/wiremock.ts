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
 * Stub da Twilio: POST /2010-04-01/Accounts/:sid/Messages.json sempre aceita (201)
 * e devolve um payload de mensagem fixo (sid/status configuráveis).
 */
export async function stubTwilioMessageAccept(
  baseUrl: string,
  { sid, status }: { sid: string; status: string },
): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: {
        method: 'POST',
        urlPathPattern: '/2010-04-01/Accounts/.*/Messages\\.json',
      },
      response: {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { sid, status },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}

/**
 * Stub da Twilio que sempre devolve um erro (status configurável), com um corpo de erro
 * no formato usado pela API real (`{ message, code }`) — para testar o mapeamento de
 * erro do twilio-api.client e o fluxo de FAILED do worker de entrega.
 */
export async function stubTwilioMessageFailure(baseUrl: string, statusCode: number): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: {
        method: 'POST',
        urlPathPattern: '/2010-04-01/Accounts/.*/Messages\\.json',
      },
      response: {
        status: statusCode,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { message: 'Twilio simulated failure', code: 21211 },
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

/**
 * Inspeciona as requisições capturadas pelo WireMock para o path da API de mensagens da
 * Twilio. O corpo é form-urlencoded (`To`/`From`/`Body`), não JSON — devolve os campos
 * já decodificados via `URLSearchParams` para facilitar as asserções do teste.
 */
export async function findTwilioMessageRequests(
  baseUrl: string,
): Promise<Array<{ to: string; from: string; body: string }>> {
  const res = await fetch(`${baseUrl}/__admin/requests`);
  const { requests } = (await res.json()) as { requests: WiremockRequest[] };

  return requests
    .filter((r) => /\/2010-04-01\/Accounts\/.*\/Messages\.json/.test(r.request.url))
    .map((r) => {
      const params = new URLSearchParams(r.request.body ?? '');
      return {
        to: params.get('To') ?? '',
        from: params.get('From') ?? '',
        body: params.get('Body') ?? '',
      };
    });
}
