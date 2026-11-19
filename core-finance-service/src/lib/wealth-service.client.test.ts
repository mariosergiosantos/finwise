import { WealthServiceClient } from './wealth-service.client';
import type { PluggyInvestment, PluggyLoan } from './pluggy.client';

const investment: PluggyInvestment = {
  id: 'inv-1',
  name: 'CDB Banco X',
  type: 'FIXED_INCOME',
  subtype: 'CDB',
  status: 'ACTIVE',
  balance: 2000,
  amount: 2500,
  amountOriginal: 1000,
  quantity: 1,
  value: 2000,
  issuer: 'Banco X',
  issueDate: '2025-01-10T00:00:00.000Z',
  dueDate: '2030-07-19T00:00:00.000Z',
  rate: 110,
  rateType: 'CDI',
};

const loan: PluggyLoan = {
  id: 'loan-1',
  productName: 'Financiamento Veiculo',
  kind: 'FINANCING',
  type: 'FINANCIAMENTO_AQUISICAO_BENS_VEICULOS_AUTOMOTORES',
  contractAmount: 50000,
  contractDate: '2024-01-15T00:00:00.000Z',
  dueDate: '2028-01-15T00:00:00.000Z',
  CET: 0.29,
  installments: { totalNumberOfInstallments: 48, paidInstallments: 20, dueInstallments: 28 },
  payments: {
    contractOutstandingBalance: 25000,
    releases: [
      { paidAmount: 900, paidDate: '2026-09-15T00:00:00.000Z' },
      { paidAmount: 910, paidDate: '2026-10-15T00:00:00.000Z' },
    ],
  },
};

describe('WealthServiceClient', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('envia o snapshot normalizado com token interno', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const client = new WealthServiceClient('http://wealth:3005');

    await client.syncPositions('user-1', 'conn-1', 'Nubank', [investment], [loan]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://wealth:3005/internal/open-finance/positions');
    expect(init.headers['x-service-token']).toEqual(expect.any(String));
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ userId: 'user-1', connectionId: 'conn-1', institution: 'Nubank' });
    expect(body.investments[0].externalId).toBe('inv-1');
    expect(body.financings[0].externalId).toBe('loan-1');
  });

  it('envia o id da instituição junto das posições quando informado', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    await new WealthServiceClient('http://wealth:3005').syncPositions('user-1', 'conn-1', 'Nubank', [], [], 'inst-1');

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ institution: 'Nubank', institutionId: 'inst-1' });
  });

  it('avisa o wealth do novo nome da instituição', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    await new WealthServiceClient('http://wealth:3005').renameInstitution('user-1', 'inst-1', 'Itaú');

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://wealth:3005/internal/institutions/inst-1');
    expect(init.method).toBe('PATCH');
    expect(init.headers['x-service-token']).toEqual(expect.any(String));
    expect(JSON.parse(init.body)).toEqual({ userId: 'user-1', name: 'Itaú' });
  });

  it('propaga falha do rename para quem chamou decidir', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response(null, { status: 403 })) as unknown as typeof fetch;

    await expect(new WealthServiceClient('http://wealth:3005').renameInstitution('u', 'i', 'X')).rejects.toThrow(
      'PATCH /internal/institutions/i respondeu 403',
    );
  });

  it('envia a conta de investimentos junto das posições quando informada', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    await new WealthServiceClient('http://wealth:3005').syncPositions('user-1', 'conn-1', 'Nubank', [], [], 'inst-1', 'acc-1');

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ institutionId: 'inst-1', accountId: 'acc-1' });
  });

  it('conta as posições atreladas a uma conta de investimentos', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(JSON.stringify({ count: 3 }), { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(new WealthServiceClient('http://wealth:3005').countPositionsByAccount('user-1', 'acc-1')).resolves.toBe(3);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://wealth:3005/internal/investments/count?userId=user-1&accountId=acc-1');
    expect(init.method).toBe('GET');
    expect(init.headers['x-service-token']).toEqual(expect.any(String));
  });

  it('recusa resposta sem a contagem e propaga falha HTTP', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 })) as unknown as typeof fetch;
    const client = new WealthServiceClient('http://wealth:3005');
    await expect(client.countPositionsByAccount('u', 'a')).rejects.toThrow('sem a contagem');

    global.fetch = jest.fn().mockResolvedValue(new Response(null, { status: 403 })) as unknown as typeof fetch;
    await expect(client.countPositionsByAccount('u', 'a')).rejects.toThrow('GET /internal/investments/count respondeu 403');
  });

  it('propaga falha para o evento ser reprocessado', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response(null, { status: 500 })) as unknown as typeof fetch;
    const client = new WealthServiceClient('http://wealth:3005');

    await expect(client.syncPositions('u', 'c', 'X', [], [])).rejects.toThrow('500');
  });

  it('remove as posicoes da conexao', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const client = new WealthServiceClient('http://wealth:3005');

    await client.deletePositions('user-1', 'conn-1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://wealth:3005/internal/open-finance/positions?userId=user-1&connectionId=conn-1');
    expect(init.method).toBe('DELETE');
  });

  it('desvincula as posicoes mantidas como historico', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const client = new WealthServiceClient('http://wealth:3005');

    await client.detachPositions('user-1', 'conn-1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://wealth:3005/internal/open-finance/positions/detach');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ userId: 'user-1', connectionId: 'conn-1' });
  });

  it('propaga falha ao remover', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response(null, { status: 503 })) as unknown as typeof fetch;
    const client = new WealthServiceClient('http://wealth:3005');

    await expect(client.deletePositions('u', 'c')).rejects.toThrow('503');
  });
});
