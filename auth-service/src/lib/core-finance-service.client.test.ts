import { revokeOpenFinanceConnections } from './core-finance-service.client';

const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('revokeOpenFinanceConnections', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('chama a rota interna do core com token de servico', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(JSON.stringify({ revoked: 1 }), { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    await revokeOpenFinanceConnections(USER_ID);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain(`/internal/open-finance/users/${USER_ID}`);
    expect(init.method).toBe('DELETE');
    expect(init.headers['x-service-token']).toEqual(expect.any(String));
  });

  it('aceita 404: com a flag desligada a rota nao existe e nao ha o que revogar', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response(null, { status: 404 })) as unknown as typeof fetch;

    await revokeOpenFinanceConnections(USER_ID);

    expect(console.error).not.toHaveBeenCalled();
  });

  it('registra falha sem impedir a exclusao da conta', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response(null, { status: 500 })) as unknown as typeof fetch;

    await expect(revokeOpenFinanceConnections(USER_ID)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('registra erro de rede sem impedir a exclusao da conta', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('rede')) as unknown as typeof fetch;

    await expect(revokeOpenFinanceConnections(USER_ID)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});
