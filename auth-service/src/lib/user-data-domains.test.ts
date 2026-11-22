const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

import { cancelBillingSubscription, defaultUserDataDomains, exportDomain, leaveBillingFamilyGroup, purgeDomain } from './user-data-domains';

const USER_ID = '11111111-1111-4111-8111-111111111111';

function respond(status: number, body: unknown = {}) {
  fetchMock.mockResolvedValueOnce({ ok: status >= 200 && status < 300, status, json: async () => body });
}

/** O corpo do token (a audiência é o serviço de destino, então não dá para verificar com a chave deste serviço). */
function tokenClaims(token: string) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1) as [URL, RequestInit & { headers: Record<string, string> }];
  return { url: url.toString(), init };
}

beforeEach(() => fetchMock.mockReset());

describe('defaultUserDataDomains', () => {
  it('cobre os quatro serviços que guardam dado pessoal, a partir das URLs configuradas', () => {
    const domains = defaultUserDataDomains();

    expect(domains.map((domain) => domain.name)).toEqual([
      'core-finance-service', 'billing-service', 'ai-service', 'notification-service',
    ]);
    expect(domains.find((d) => d.name === 'notification-service')?.kind).toBe('by-recipient');
    expect(domains.filter((d) => d.kind === 'by-user')).toHaveLength(3);
  });
});

describe('exportDomain', () => {
  const byUser = { name: 'core-finance-service', baseUrl: 'http://core:3002', kind: 'by-user' as const };
  const byRecipient = { name: 'notification-service', baseUrl: 'http://notif:3006', kind: 'by-recipient' as const };

  it('busca por id do usuário com um token interno assinado para o serviço de destino', async () => {
    respond(200, { service: 'core-finance-service', data: { investments: [1] } });

    expect(await exportDomain(byUser, USER_ID, ['a@b.com'])).toEqual({ investments: [1] });

    const { url, init } = lastCall();
    expect(url).toBe(`http://core:3002/internal/users/${USER_ID}/export`);
    expect(init.method).toBe('GET');
    expect(tokenClaims(init.headers['x-service-token'])).toMatchObject({ iss: 'auth-service', aud: 'core-finance-service' });
  });

  it('notificações vão por destinatário, no corpo (e-mail e telefone não ficam na URL)', async () => {
    respond(200, { service: 'notification-service', data: { notifications: [] } });

    await exportDomain(byRecipient, USER_ID, ['a@b.com', '+5511999999999']);

    const { url, init } = lastCall();
    expect(url).toBe('http://notif:3006/internal/subject-data/export');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ recipients: ['a@b.com', '+5511999999999'] });
    expect(url).not.toContain('a@b.com');
  });

  it('qualquer resposta que não seja 2xx vira erro com o nome do serviço', async () => {
    respond(503);
    await expect(exportDomain(byUser, USER_ID, [])).rejects.toThrow('core-finance-service respondeu 503');

    respond(403);
    await expect(exportDomain(byUser, USER_ID, [])).rejects.toThrow('core-finance-service respondeu 403');
  });

  it('falha de rede também sobe', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(exportDomain(byUser, USER_ID, [])).rejects.toThrow('ECONNREFUSED');
  });
});

describe('purgeDomain', () => {
  it('apaga por id do usuário (DELETE) ou por destinatário (POST), devolvendo as contagens', async () => {
    respond(200, { service: 'ai-service', deleted: { aiInsights: 3 } });
    expect(await purgeDomain({ name: 'ai-service', baseUrl: 'http://ai:3004', kind: 'by-user' }, USER_ID, [])).toEqual({ aiInsights: 3 });
    expect(lastCall().init.method).toBe('DELETE');
    expect(lastCall().url).toBe(`http://ai:3004/internal/users/${USER_ID}`);

    respond(200, { service: 'notification-service', deleted: { notifications: 2 } });
    await purgeDomain({ name: 'notification-service', baseUrl: 'http://notif:3006', kind: 'by-recipient' }, USER_ID, ['a@b.com']);
    expect(lastCall().url).toBe('http://notif:3006/internal/subject-data/purge');
    expect(lastCall().init.method).toBe('POST');
  });

  it('falha do serviço sobe, para o job tentar de novo', async () => {
    respond(500);
    await expect(purgeDomain({ name: 'ai-service', baseUrl: 'http://ai:3004', kind: 'by-user' }, USER_ID, [])).rejects.toThrow('ai-service respondeu 500');
  });
});

describe('leaveBillingFamilyGroup', () => {
  it('chama o billing com o token do auth-service e devolve o resultado', async () => {
    respond(200, { service: 'billing-service', leftGroup: true, dissolvedOwnGroup: false });

    expect(await leaveBillingFamilyGroup(USER_ID)).toEqual({ service: 'billing-service', leftGroup: true, dissolvedOwnGroup: false });

    const { url, init } = lastCall();
    expect(url).toContain(`/internal/users/${USER_ID}/leave-family`);
    expect(init.method).toBe('POST');
    expect(tokenClaims(init.headers['x-service-token'])).toMatchObject({ iss: 'auth-service', aud: 'billing-service' });
  });

  it('erro do billing sobe (a exclusão da conta depende disso)', async () => {
    respond(502);
    await expect(leaveBillingFamilyGroup(USER_ID)).rejects.toThrow('billing-service respondeu 502');
  });

  it('404 e billing antigo (rota ainda nao existe): nao falha e sinaliza endpointMissing', async () => {
    respond(404);
    expect(await leaveBillingFamilyGroup(USER_ID)).toEqual({ leftGroup: false, dissolvedOwnGroup: false, endpointMissing: true });
  });

  it('outros erros 4xx continuam subindo', async () => {
    respond(403);
    await expect(leaveBillingFamilyGroup(USER_ID)).rejects.toThrow('billing-service respondeu 403');
  });
});

describe('cancelBillingSubscription', () => {
  it('chama o billing com o token do auth-service e devolve se cancelou', async () => {
    respond(200, { service: 'billing-service', cancelled: true });

    expect(await cancelBillingSubscription(USER_ID)).toEqual({ service: 'billing-service', cancelled: true });

    const { url, init } = lastCall();
    expect(url).toContain(`/internal/users/${USER_ID}/cancel-subscription`);
    expect(init.method).toBe('POST');
    expect(tokenClaims(init.headers['x-service-token'])).toMatchObject({ iss: 'auth-service', aud: 'billing-service' });
  });

  it('erro do billing sobe (a exclusão da conta depende disso)', async () => {
    respond(502);
    await expect(cancelBillingSubscription(USER_ID)).rejects.toThrow('billing-service respondeu 502');
  });
});
