import { PluggyApiError, PluggyClient } from './pluggy.client';

const BASE_URL = 'https://pluggy.test';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function buildClient(responses: Array<Response | Error>, now: () => number = () => 0) {
  const queue = [...responses];
  const fetchImpl = jest.fn(async () => {
    const next = queue.shift();
    if (!next) throw new Error('fetch inesperado');
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = jest.fn(async () => undefined);
  const client = new PluggyClient({
    baseUrl: BASE_URL,
    clientId: 'client-id',
    clientSecret: 'client-secret',
    fetchImpl: fetchImpl as unknown as typeof fetch,
    sleep,
    now,
  });
  return { client, fetchImpl, sleep };
}

const urlOf = (fetchImpl: jest.Mock, call: number) => String(fetchImpl.mock.calls[call][0]);
const initOf = (fetchImpl: jest.Mock, call: number) => fetchImpl.mock.calls[call][1] as RequestInit;

describe('PluggyClient', () => {
  describe('autenticacao', () => {
    it('troca as credenciais por api key e a envia em X-API-KEY', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'key-1' }), json({ id: 'item-1' })]);

      await client.getItem('item-1');

      expect(urlOf(fetchImpl, 0)).toBe(`${BASE_URL}/auth`);
      expect(JSON.parse(String(initOf(fetchImpl, 0).body))).toEqual({
        clientId: 'client-id',
        clientSecret: 'client-secret',
      });
      expect((initOf(fetchImpl, 1).headers as Record<string, string>)['X-API-KEY']).toBe('key-1');
    });

    it('reutiliza a api key dentro da validade', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'key-1' }), json({ id: 'a' }), json({ id: 'b' })]);

      await client.getItem('a');
      await client.getItem('b');

      expect(fetchImpl).toHaveBeenCalledTimes(3);
    });

    it('renova a api key antes das 2 horas de validade', async () => {
      let time = 0;
      const { client, fetchImpl } = buildClient(
        [json({ apiKey: 'key-1' }), json({ id: 'a' }), json({ apiKey: 'key-2' }), json({ id: 'b' })],
        () => time,
      );

      await client.getItem('a');
      time = 115 * 60 * 1000;
      await client.getItem('b');

      expect((initOf(fetchImpl, 3).headers as Record<string, string>)['X-API-KEY']).toBe('key-2');
    });

    it('renova a api key uma vez quando a Pluggy recusa com 403', async () => {
      const { client, fetchImpl } = buildClient([
        json({ apiKey: 'key-1' }),
        json({ code: 403 }, 403),
        json({ apiKey: 'key-2' }),
        json({ id: 'a' }),
      ]);

      await expect(client.getItem('a')).resolves.toEqual({ id: 'a' });
      expect((initOf(fetchImpl, 3).headers as Record<string, string>)['X-API-KEY']).toBe('key-2');
    });

    it('nao repete indefinidamente quando o 403 persiste', async () => {
      const { client } = buildClient([
        json({ apiKey: 'key-1' }),
        json({ code: 403 }, 403),
        json({ apiKey: 'key-2' }),
        json({ code: 403 }, 403),
      ]);

      await expect(client.getItem('a')).rejects.toMatchObject({ status: 403 });
    });

    it('falha sem expor o segredo quando a autenticacao e recusada', async () => {
      const { client } = buildClient([json({ message: 'invalid' }, 401)]);

      const error = await client.getItem('a').catch((err) => err);

      expect(error).toBeInstanceOf(PluggyApiError);
      expect(error.status).toBe(401);
      expect(String(error.message)).not.toContain('client-secret');
    });
  });

  describe('limite de taxa', () => {
    it('espera RateLimit-Reset e repete apos 429', async () => {
      const { client, sleep } = buildClient([
        json({ apiKey: 'key-1' }),
        json({ code: 429 }, 429, { 'RateLimit-Reset': '7', 'Retry-After': '60' }),
        json({ id: 'a' }),
      ]);

      await expect(client.getItem('a')).resolves.toEqual({ id: 'a' });
      expect(sleep).toHaveBeenCalledWith(7000);
    });

    it('usa 60 segundos quando o header nao vem', async () => {
      const { client, sleep } = buildClient([json({ apiKey: 'key-1' }), json({}, 429), json({ id: 'a' })]);

      await client.getItem('a');

      expect(sleep).toHaveBeenCalledWith(60000);
    });

    it('desiste apos o segundo 429 para o worker reagendar', async () => {
      const { client } = buildClient([json({ apiKey: 'key-1' }), json({}, 429), json({}, 429)]);

      await expect(client.getItem('a')).rejects.toMatchObject({ status: 429 });
    });
  });

  describe('conexao', () => {
    it('cria connect token com clientUserId dentro de options', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'k' }), json({ accessToken: 'token-1' })]);

      await expect(client.createConnectToken({ clientUserId: 'user-1' })).resolves.toBe('token-1');

      expect(urlOf(fetchImpl, 1)).toBe(`${BASE_URL}/connect_token`);
      expect(JSON.parse(String(initOf(fetchImpl, 1).body))).toEqual({ options: { clientUserId: 'user-1' } });
    });

    it('envia itemId para reconectar o mesmo item', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'k' }), json({ accessToken: 't' })]);

      await client.createConnectToken({ clientUserId: 'user-1', itemId: 'item-1' });

      expect(JSON.parse(String(initOf(fetchImpl, 1).body))).toEqual({
        itemId: 'item-1',
        options: { clientUserId: 'user-1' },
      });
    });

    it('exclui o item', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'k' }), new Response(null, { status: 204 })]);

      await client.deleteItem('item-1');

      expect(urlOf(fetchImpl, 1)).toBe(`${BASE_URL}/items/item-1`);
      expect(initOf(fetchImpl, 1).method).toBe('DELETE');
    });

    it('trata item ja excluido como sucesso', async () => {
      const { client } = buildClient([json({ apiKey: 'k' }), json({ code: 404 }, 404)]);

      await expect(client.deleteItem('item-1')).resolves.toBeUndefined();
    });

    it('desliga o auto-sync do item', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'k' }), json({ id: 'item-1' })]);

      await client.disableAutoSync('item-1');

      expect(urlOf(fetchImpl, 1)).toBe(`${BASE_URL}/items/item-1/disable-auto-sync`);
      expect(initOf(fetchImpl, 1).method).toBe('PATCH');
    });

    it('pede nova coleta do item sem alterar credenciais', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'k' }), json({ id: 'item-1', status: 'UPDATING' })]);

      await expect(client.updateItem('item-1')).resolves.toMatchObject({ status: 'UPDATING' });
      expect(urlOf(fetchImpl, 1)).toBe(`${BASE_URL}/items/item-1`);
      expect(initOf(fetchImpl, 1)).toMatchObject({ method: 'PATCH', body: '{}' });
    });

    it('lista apenas conectores de Open Finance', async () => {
      const { client, fetchImpl } = buildClient([
        json({ apiKey: 'k' }),
        json({ results: [{ id: 601, name: 'Itau' }, { id: 612, name: 'Nubank' }] }),
      ]);

      await expect(client.listOpenFinanceConnectorIds()).resolves.toEqual([601, 612]);
      expect(urlOf(fetchImpl, 1)).toBe(`${BASE_URL}/connectors?isOpenFinance=true`);
    });
  });

  describe('produtos paginados', () => {
    it('percorre todas as paginas de contas', async () => {
      const { client, fetchImpl } = buildClient([
        json({ apiKey: 'k' }),
        json({ page: 1, totalPages: 2, results: [{ id: 'a1' }] }),
        json({ page: 2, totalPages: 2, results: [{ id: 'a2' }] }),
      ]);

      await expect(client.listAccounts('item-1')).resolves.toEqual([{ id: 'a1' }, { id: 'a2' }]);
      expect(urlOf(fetchImpl, 1)).toBe(`${BASE_URL}/accounts?itemId=item-1&pageSize=500&page=1`);
      expect(urlOf(fetchImpl, 2)).toBe(`${BASE_URL}/accounts?itemId=item-1&pageSize=500&page=2`);
    });

    it('lista faturas por conta', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'k' }), json({ totalPages: 1, results: [{ id: 'b1' }] })]);

      await expect(client.listBills('acc-1')).resolves.toEqual([{ id: 'b1' }]);
      expect(urlOf(fetchImpl, 1)).toContain('/bills?accountId=acc-1');
    });

    it('lista investimentos por item', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'k' }), json({ totalPages: 1, results: [{ id: 'i1' }] })]);

      await expect(client.listInvestments('item-1')).resolves.toEqual([{ id: 'i1' }]);
      expect(urlOf(fetchImpl, 1)).toContain('/investments?itemId=item-1');
    });

    it('lista emprestimos por item sem parametros de pagina', async () => {
      const { client, fetchImpl } = buildClient([json({ apiKey: 'k' }), json({ results: [{ id: 'l1' }] })]);

      await expect(client.listLoans('item-1')).resolves.toEqual([{ id: 'l1' }]);
      expect(urlOf(fetchImpl, 1)).toBe(`${BASE_URL}/loans?itemId=item-1`);
    });
  });

  describe('transacoes (cursor v2)', () => {
    it('segue o cursor next ate null', async () => {
      const { client, fetchImpl } = buildClient([
        json({ apiKey: 'k' }),
        json({ results: [{ id: 't1' }], next: '?accountId=acc-1&after=abc' }),
        json({ results: [{ id: 't2' }], next: null }),
      ]);

      await expect(client.listTransactions('acc-1', { createdAtFrom: '2026-11-01T00:00:00.000Z' })).resolves.toEqual([
        { id: 't1' },
        { id: 't2' },
      ]);

      expect(urlOf(fetchImpl, 1)).toBe(
        `${BASE_URL}/v2/transactions?accountId=acc-1&createdAtFrom=2026-11-01T00%3A00%3A00.000Z`,
      );
      expect(urlOf(fetchImpl, 2)).toBe(`${BASE_URL}/v2/transactions?accountId=acc-1&after=abc`);
    });

    it('divide ids em lotes de 500', async () => {
      const ids = Array.from({ length: 501 }, (_, i) => `id-${i}`);
      const { client, fetchImpl } = buildClient([
        json({ apiKey: 'k' }),
        json({ results: [{ id: 'a' }], next: null }),
        json({ results: [{ id: 'b' }], next: null }),
      ]);

      await expect(client.listTransactionsByIds('acc-1', ids)).resolves.toEqual([{ id: 'a' }, { id: 'b' }]);

      expect(new URL(urlOf(fetchImpl, 1)).searchParams.get('ids')?.split(',')).toHaveLength(500);
      expect(new URL(urlOf(fetchImpl, 2)).searchParams.get('ids')).toBe('id-500');
    });

    it('nao chama a API com lista vazia', async () => {
      const { client, fetchImpl } = buildClient([]);

      await expect(client.listTransactionsByIds('acc-1', [])).resolves.toEqual([]);
      expect(fetchImpl).not.toHaveBeenCalled();
    });
  });

  it('propaga erro HTTP com status, sem incluir o corpo na mensagem', async () => {
    const { client } = buildClient([json({ apiKey: 'k' }), json({ message: 'dado sensivel' }, 500)]);

    const error = await client.getItem('a').catch((err) => err);

    expect(error).toBeInstanceOf(PluggyApiError);
    expect(error.status).toBe(500);
    expect(String(error.message)).not.toContain('dado sensivel');
  });
});
